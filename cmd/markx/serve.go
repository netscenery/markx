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
	"netscenery.com/markx/core"
)

var (
	servePort    int
	serveNoBuild bool
)

var serveCmd = &cobra.Command{
	Use:   "serve [file]",
	Short: "Start the viewer with an optional pre-loaded file",
	Long:  "Start a local HTTP server serving the MarkX viewer. Optionally specify a .md or .mx file to open immediately.",
	Args:  cobra.MaximumNArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		var initialFile string
		if len(args) > 0 {
			absPath, err := filepath.Abs(args[0])
			if err != nil {
				return fmt.Errorf("resolving path: %w", err)
			}
			if _, err := os.Stat(absPath); err != nil {
				return fmt.Errorf("file not found: %s", absPath)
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

			absPath, err := filepath.Abs(req.Path)
			if err != nil {
				http.Error(w, fmt.Sprintf("invalid path: %v", err), http.StatusBadRequest)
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
			if strings.HasSuffix(absPath, ".mx") || core.IsMXFile(source) {
				mirror, err = core.ParseMX(source, absPath, opts...)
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
				"markdown": string(source),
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
			if req.Content == "" {
				http.Error(w, "content is required", http.StatusBadRequest)
				return
			}
			if req.Filename == "" {
				req.Filename = "untitled.md"
			}

			source := []byte(req.Content)
			var mirror *core.MirrorJSON
			var parseErr error
			if strings.HasSuffix(req.Filename, ".mx") || core.IsMXFile(source) {
				mirror, parseErr = core.ParseMX(source, req.Filename)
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
				"markdown": req.Content,
			})
		})

		mux.HandleFunc("/api/files", func(w http.ResponseWriter, r *http.Request) {
			dir := r.URL.Query().Get("dir")
			if dir == "" {
				dir = "."
			}
			absDir, err := filepath.Abs(dir)
			if err != nil {
				http.Error(w, "invalid directory", http.StatusBadRequest)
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

		listener, err := net.Listen("tcp", fmt.Sprintf(":%d", servePort))
		if err != nil {
			return fmt.Errorf("binding port %d: %w", servePort, err)
		}
		actualPort := listener.Addr().(*net.TCPAddr).Port

		url := fmt.Sprintf("http://localhost:%d", actualPort)
		fmt.Fprintf(os.Stderr, "MarkX Viewer running at %s\n", url)
		if initialFile != "" {
			fmt.Fprintf(os.Stderr, "Opening %s\n", initialFile)
		}

		openBrowser(url)

		return http.Serve(listener, mux)
	},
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
	rootCmd.AddCommand(serveCmd)
}
