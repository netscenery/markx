package main

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/spf13/cobra"
	"netscenery.com/markx/convert"
	"netscenery.com/markx/core"
)

var (
	servePort    int
	serveNoBuild bool
	serveNoOpen  bool
	serveRoot    string
)

var serveCmd = &cobra.Command{
	Use:   "serve [file]",
	Short: "Start the viewer with an optional pre-loaded file",
	Long:  "Start a local HTTP server serving the MarkX viewer. Optionally specify a .md, .mx, or .docx file to open immediately.",
	Args:  cobra.MaximumNArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		var initialFile string
		allowedRoot, err := filepath.Abs(serveRoot)
		if err != nil {
			return fmt.Errorf("resolving serve root: %w", err)
		}
		allowedRoot, err = filepath.EvalSymlinks(allowedRoot)
		if err != nil {
			return fmt.Errorf("resolving serve root: %w", err)
		}
		if len(args) > 0 {
			absPath, err := filepath.Abs(args[0])
			if err != nil {
				return fmt.Errorf("resolving path: %w", err)
			}
			absPath, err = filepath.EvalSymlinks(absPath)
			if err != nil {
				return fmt.Errorf("resolving path: %w", err)
			}
			if err := ensureWithinRoot(absPath, allowedRoot); err != nil {
				return err
			}
			if _, err := os.Stat(absPath); err != nil {
				return fmt.Errorf("file not found: %s", absPath)
			}
			if strings.EqualFold(filepath.Ext(absPath), ".docx") {
				imported := strings.TrimSuffix(absPath, filepath.Ext(absPath)) + ".md"
				result, err := convert.Import(convert.ImportOptions{
					SourcePath: absPath,
					Format:     "md",
					Backend:    "builtin",
					OutPath:    imported,
				})
				if err != nil {
					return fmt.Errorf("importing %s: %w", absPath, err)
				}
				absPath = result.Path
			}
			initialFile = absPath
		}

		viewerDir, err := findViewerDist()
		if err != nil {
			return err
		}

		mux := http.NewServeMux()

		mux.HandleFunc("/api/info", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			resp := map[string]interface{}{"mode": "server"}
			if initialFile != "" {
				resp["file"] = initialFile
			}
			json.NewEncoder(w).Encode(resp)
		})

		mux.HandleFunc("/api/parse", func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				http.Error(w, "POST required", http.StatusMethodNotAllowed)
				return
			}
			var req struct {
				Path string `json:"path"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "invalid request body", http.StatusBadRequest)
				return
			}

			absPath, err := resolveServePath(req.Path, allowedRoot)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}

			source, err := os.ReadFile(absPath)
			if err != nil {
				http.Error(w, fmt.Sprintf("reading file: %v", err), http.StatusNotFound)
				return
			}

			var opts []core.ParseOption
			prev, _ := core.LoadPrevious(absPath, core.DefaultBaseDir)
			if prev != nil {
				opts = append(opts, core.WithPreviousMirror(prev))
			}

			var mirror *core.MirrorJSON
			viewerMarkdown := source
			if strings.HasSuffix(absPath, ".mx") || core.IsMXFile(source) {
				mirror, err = core.ParseMX(source, absPath, opts...)
				viewerMarkdown = core.StripMXMarkers(source)
			} else {
				mirror, err = core.Parse(source, absPath, opts...)
			}
			if err != nil {
				http.Error(w, fmt.Sprintf("parsing: %v", err), http.StatusInternalServerError)
				return
			}

			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"mirror":   mirror,
				"markdown": string(viewerMarkdown),
			})
		})

		mux.HandleFunc("/api/parse-content", func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				http.Error(w, "POST required", http.StatusMethodNotAllowed)
				return
			}
			var req struct {
				Content  string `json:"content"`
				Filename string `json:"filename"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "invalid request body", http.StatusBadRequest)
				return
			}
			if req.Filename == "" {
				req.Filename = "untitled.md"
			}

			source := []byte(req.Content)
			var mirror *core.MirrorJSON
			var parseErr error
			viewerMarkdown := source
			if strings.HasSuffix(req.Filename, ".mx") || core.IsMXFile(source) {
				mirror, parseErr = core.ParseMX(source, req.Filename)
				viewerMarkdown = core.StripMXMarkers(source)
			} else {
				mirror, parseErr = core.Parse(source, req.Filename)
			}
			if parseErr != nil {
				http.Error(w, fmt.Sprintf("parsing: %v", parseErr), http.StatusInternalServerError)
				return
			}

			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"mirror":   mirror,
				"markdown": string(viewerMarkdown),
			})
		})

		mux.HandleFunc("/api/apply-edits", func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				http.Error(w, "POST required", http.StatusMethodNotAllowed)
				return
			}
			var req struct {
				Path       string               `json:"path"`
				Content    string               `json:"content"`
				Filename   string               `json:"filename"`
				Operations []core.EditOperation `json:"operations"`
				Write      bool                 `json:"write"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "invalid request body", http.StatusBadRequest)
				return
			}
			source := []byte(req.Content)
			filePath := req.Filename
			var absPath string
			if req.Path != "" {
				var err error
				absPath, err = resolveServePath(req.Path, allowedRoot)
				if err != nil {
					http.Error(w, err.Error(), http.StatusBadRequest)
					return
				}
				filePath = absPath
				if len(source) == 0 {
					source, err = os.ReadFile(absPath)
					if err != nil {
						http.Error(w, fmt.Sprintf("reading file: %v", err), http.StatusNotFound)
						return
					}
				}
			}
			if filePath == "" {
				filePath = "untitled.md"
			}
			if strings.HasSuffix(filePath, ".mx") || core.IsMXFile(source) {
				source = core.StripMXMarkers(source)
			}
			draft, err := core.ApplyEdits(source, filePath, req.Operations)
			if err != nil {
				http.Error(w, fmt.Sprintf("applying edits: %v", err), http.StatusInternalServerError)
				return
			}
			if req.Write {
				if absPath == "" {
					http.Error(w, "path is required for write", http.StatusBadRequest)
					return
				}
				writeSource := draft.Source
				if strings.HasSuffix(absPath, ".mx") {
					writeSource = core.WriteMX(draft.Source, draft.Mirror)
				}
				if err := os.WriteFile(absPath, writeSource, 0644); err != nil {
					http.Error(w, fmt.Sprintf("writing file: %v", err), http.StatusInternalServerError)
					return
				}
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"mirror":   draft.Mirror,
				"markdown": draft.Markdown,
				"diff":     draft.Diff,
			})
		})

		mux.HandleFunc("/api/save", func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				http.Error(w, "POST required", http.StatusMethodNotAllowed)
				return
			}
			var req struct {
				Path    string `json:"path"`
				Content string `json:"content"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "invalid request body", http.StatusBadRequest)
				return
			}
			if req.Path == "" {
				http.Error(w, "path is required", http.StatusBadRequest)
				return
			}
			absPath, err := resolveCreatableServePath(req.Path, allowedRoot)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			if err := os.WriteFile(absPath, []byte(req.Content), 0644); err != nil {
				http.Error(w, fmt.Sprintf("writing file: %v", err), http.StatusInternalServerError)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{"path": absPath})
		})

		mux.HandleFunc("/api/export-backends", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(convert.DetectBackends())
		})

		mux.HandleFunc("/api/import", func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				http.Error(w, "POST required", http.StatusMethodNotAllowed)
				return
			}
			var req struct {
				Path    string `json:"path"`
				Format  string `json:"format"`
				Backend string `json:"backend"`
				OutPath string `json:"out_path"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "invalid request body", http.StatusBadRequest)
				return
			}
			if req.Path == "" {
				http.Error(w, "path is required", http.StatusBadRequest)
				return
			}
			absPath, err := resolveServePath(req.Path, allowedRoot)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			outPath := req.OutPath
			if outPath == "" {
				format := req.Format
				if format == "" {
					format = "md"
				}
				outPath = strings.TrimSuffix(absPath, filepath.Ext(absPath)) + "." + format
			}
			absOut, err := resolveCreatableServePath(outPath, allowedRoot)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			result, err := convert.Import(convert.ImportOptions{
				SourcePath: absPath,
				Format:     req.Format,
				Backend:    req.Backend,
				OutPath:    absOut,
			})
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(result)
		})

		mux.HandleFunc("/api/export", func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				http.Error(w, "POST required", http.StatusMethodNotAllowed)
				return
			}
			var req struct {
				Path     string `json:"path"`
				Content  string `json:"content"`
				Filename string `json:"filename"`
				Format   string `json:"format"`
				Backend  string `json:"backend"`
				Numbered bool   `json:"numbered"`
				OutPath  string `json:"out_path"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "invalid request body", http.StatusBadRequest)
				return
			}
			source := []byte(req.Content)
			filePath := req.Filename
			if req.Path != "" {
				absPath, err := resolveServePath(req.Path, allowedRoot)
				if err != nil {
					http.Error(w, err.Error(), http.StatusBadRequest)
					return
				}
				filePath = absPath
				if len(source) == 0 {
					source, err = os.ReadFile(absPath)
					if err != nil {
						http.Error(w, fmt.Sprintf("reading file: %v", err), http.StatusNotFound)
						return
					}
				}
			}
			if filePath == "" {
				filePath = "untitled.md"
			}
			outPath := req.OutPath
			if outPath == "" {
				if req.Path == "" {
					http.Error(w, "out_path or path is required", http.StatusBadRequest)
					return
				}
				outPath = strings.TrimSuffix(req.Path, filepath.Ext(req.Path)) + "." + req.Format
			}
			absOut, err := resolveCreatableServePath(outPath, allowedRoot)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			result, err := convert.Export(convert.Options{
				SourcePath: filePath,
				Source:     source,
				Format:     req.Format,
				Backend:    req.Backend,
				Numbered:   req.Numbered,
				OutPath:    absOut,
			})
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(result)
		})

		mux.HandleFunc("/api/files", func(w http.ResponseWriter, r *http.Request) {
			dir := r.URL.Query().Get("dir")
			if dir == "" {
				dir = "."
			}
			absDir, err := resolveServePath(dir, allowedRoot)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}

			var files []string
			filepath.WalkDir(absDir, func(path string, d fs.DirEntry, err error) error {
				if err != nil {
					return filepath.SkipDir
				}
				if d.IsDir() {
					if d.Name() == "node_modules" || d.Name() == ".git" || d.Name() == ".markx" {
						return filepath.SkipDir
					}
					return nil
				}
				ext := filepath.Ext(path)
				if ext == ".md" || ext == ".mx" || ext == ".markdown" {
					files = append(files, path)
				}
				return nil
			})

			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(files)
		})

		mux.Handle("/", http.FileServer(http.Dir(viewerDir)))

		listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", servePort))
		if err != nil {
			return fmt.Errorf("binding port %d: %w", servePort, err)
		}
		actualPort := listener.Addr().(*net.TCPAddr).Port

		url := fmt.Sprintf("http://localhost:%d", actualPort)
		fmt.Fprintf(os.Stderr, "MarkX Viewer running at %s\n", url)
		fmt.Fprintf(os.Stderr, "Serving files under %s\n", allowedRoot)
		if initialFile != "" {
			fmt.Fprintf(os.Stderr, "Opening %s\n", initialFile)
		}

		if !serveNoOpen {
			openBrowser(url)
		}

		return http.Serve(listener, mux)
	},
}

func resolveServePath(path string, root string) (string, error) {
	if path == "" {
		path = "."
	}
	root, err := filepath.EvalSymlinks(root)
	if err != nil {
		return "", fmt.Errorf("invalid serve root: %w", err)
	}
	absPath, err := filepath.Abs(path)
	if err != nil {
		return "", fmt.Errorf("invalid path: %w", err)
	}
	absPath, err = filepath.EvalSymlinks(absPath)
	if err != nil {
		return "", fmt.Errorf("invalid path: %w", err)
	}
	if err := ensureWithinRoot(absPath, root); err != nil {
		return "", err
	}
	return absPath, nil
}

func resolveCreatableServePath(path string, root string) (string, error) {
	if path == "" {
		return "", fmt.Errorf("path is required")
	}
	root, err := filepath.EvalSymlinks(root)
	if err != nil {
		return "", fmt.Errorf("invalid serve root: %w", err)
	}
	absPath, err := filepath.Abs(path)
	if err != nil {
		return "", fmt.Errorf("invalid path: %w", err)
	}
	parent := filepath.Dir(absPath)
	resolvedParent, err := filepath.EvalSymlinks(parent)
	if err != nil {
		return "", fmt.Errorf("invalid parent directory: %w", err)
	}
	resolvedPath := filepath.Join(resolvedParent, filepath.Base(absPath))
	if err := ensureWithinRoot(resolvedPath, root); err != nil {
		return "", err
	}
	return resolvedPath, nil
}

func ensureWithinRoot(absPath string, root string) error {
	rel, err := filepath.Rel(root, absPath)
	if err != nil {
		return fmt.Errorf("path is outside serve root")
	}
	if rel == ".." || strings.HasPrefix(rel, ".."+string(os.PathSeparator)) || filepath.IsAbs(rel) {
		return fmt.Errorf("path is outside serve root")
	}
	return nil
}

func findViewerDist() (string, error) {
	candidates := []string{
		filepath.Join(getProjectRoot(), "packages", "viewer", "dist"),
	}

	for _, dir := range candidates {
		if info, err := os.Stat(dir); err == nil && info.IsDir() {
			return dir, nil
		}
	}

	if !serveNoBuild {
		viewerDir := filepath.Join(getProjectRoot(), "packages", "viewer")
		if _, err := os.Stat(filepath.Join(viewerDir, "package.json")); err == nil {
			fmt.Fprintf(os.Stderr, "Building viewer...\n")
			cmd := exec.Command("npm", "run", "build")
			cmd.Dir = viewerDir
			cmd.Stdout = os.Stderr
			cmd.Stderr = os.Stderr
			if err := cmd.Run(); err != nil {
				return "", fmt.Errorf("building viewer: %w", err)
			}
			return filepath.Join(viewerDir, "dist"), nil
		}
	}

	return "", fmt.Errorf("viewer dist not found — run 'npm run build' in packages/viewer/ first")
}

func getProjectRoot() string {
	dir, _ := os.Getwd()
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	wd, _ := os.Getwd()
	return wd
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "linux":
		cmd = exec.Command("xdg-open", url)
	case "windows":
		cmd = exec.Command("cmd", "/c", "start", url)
	default:
		return
	}
	cmd.Start()
}

func init() {
	serveCmd.Flags().IntVarP(&servePort, "port", "p", 3000, "port to listen on")
	serveCmd.Flags().BoolVar(&serveNoBuild, "no-build", false, "don't auto-build viewer if dist/ missing")
	serveCmd.Flags().BoolVar(&serveNoOpen, "no-open", false, "don't open a browser automatically")
	serveCmd.Flags().StringVar(&serveRoot, "root", ".", "root directory that the viewer may read")
	rootCmd.AddCommand(serveCmd)
}
