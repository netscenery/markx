package main

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"netscenery.com/markx/convert"
	"netscenery.com/markx/core"
)

const recentFileLimit = 10

type App struct {
	ctx     context.Context
	recent  []string
	watcher *diskWatcher
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.ensureWatcher()
}

func (a *App) shutdown(context.Context) {
	a.StopWatch()
}

func (a *App) ensureWatcher() {
	if a.watcher == nil {
		a.watcher = newDiskWatcher(watchInterval, watchDebounce, a.emitFileEvent)
	}
}

func (a *App) emitFileEvent(event, path string) {
	if a.ctx == nil {
		return
	}
	runtime.EventsEmit(a.ctx, event, path)
}

func (a *App) WatchFile(path string) error {
	a.ensureWatcher()
	return a.watcher.Watch(path)
}

func (a *App) StopWatch() {
	if a.watcher != nil {
		a.watcher.Stop()
	}
}

func (a *App) SetRecentFiles(paths []string) {
	cleaned := make([]string, 0, len(paths))
	seen := map[string]bool{}
	for _, path := range paths {
		if path == "" || seen[path] || (!strings.Contains(path, "/") && !strings.Contains(path, "\\")) {
			continue
		}
		seen[path] = true
		cleaned = append(cleaned, path)
		if len(cleaned) == recentFileLimit {
			break
		}
	}
	a.recent = cleaned
	if a.ctx != nil {
		runtime.MenuSetApplicationMenu(a.ctx, appMenu(a))
	}
}

func recentLabel(path string, all []string) string {
	base := filepath.Base(path)
	duplicates := 0
	for _, other := range all {
		if filepath.Base(other) == base {
			duplicates++
		}
	}
	if duplicates < 2 {
		return base
	}
	return filepath.Join(filepath.Base(filepath.Dir(path)), base)
}

type ParseResult struct {
	Mirror   *core.MirrorJSON `json:"mirror"`
	Markdown string           `json:"markdown"`
}

type EditResult struct {
	Mirror   *core.MirrorJSON `json:"mirror"`
	Markdown string           `json:"markdown"`
	Diff     *core.DiffResult `json:"diff"`
}

type SaveResult struct {
	Path string `json:"path"`
}

type ExportRequest struct {
	Path     string `json:"path"`
	Content  string `json:"content"`
	Filename string `json:"filename"`
	Format   string `json:"format"`
	Backend  string `json:"backend"`
	Numbered bool   `json:"numbered"`
	OutPath  string `json:"out_path"`
}

type ExportResult struct {
	Path        string               `json:"path"`
	Format      string               `json:"format"`
	Backend     string               `json:"backend"`
	Diagnostics []convert.Diagnostic `json:"diagnostics"`
}

type ImportRequest struct {
	Path    string `json:"path"`
	Format  string `json:"format"`
	Backend string `json:"backend"`
	OutPath string `json:"out_path"`
}

type ImportResult struct {
	Path        string                `json:"path"`
	Format      string                `json:"format"`
	Backend     string                `json:"backend"`
	Markdown    string                `json:"markdown"`
	AssetsDir   string                `json:"assets_dir,omitempty"`
	Summary     convert.ImportSummary `json:"summary"`
	Diagnostics []convert.Diagnostic  `json:"diagnostics"`
}

func (a *App) ParseFile(path string) (*ParseResult, error) {
	source, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}

	var mirror *core.MirrorJSON
	viewerMarkdown := source
	if strings.HasSuffix(path, ".mx") || core.IsMXFile(source) {
		mirror, err = core.ParseMX(source, path)
		viewerMarkdown = core.StripMXMarkers(source)
	} else {
		mirror, err = core.Parse(source, path)
	}
	if err != nil {
		return nil, err
	}
	return &ParseResult{Mirror: mirror, Markdown: string(viewerMarkdown)}, nil
}

func (a *App) ParseContent(content, filename string) (*ParseResult, error) {
	source := []byte(content)
	if filename == "" {
		filename = "untitled.md"
	}

	var mirror *core.MirrorJSON
	var err error
	viewerMarkdown := source
	if strings.HasSuffix(filename, ".mx") || core.IsMXFile(source) {
		mirror, err = core.ParseMX(source, filename)
		viewerMarkdown = core.StripMXMarkers(source)
	} else {
		mirror, err = core.Parse(source, filename)
	}
	if err != nil {
		return nil, err
	}
	return &ParseResult{Mirror: mirror, Markdown: string(viewerMarkdown)}, nil
}

func (a *App) ApplyEdits(path, content, filename string, operations []core.EditOperation, write bool) (*EditResult, error) {
	source := []byte(content)
	filePath := filename
	if path != "" {
		filePath = path
		if len(source) == 0 {
			var err error
			source, err = os.ReadFile(path)
			if err != nil {
				return nil, err
			}
		}
	}
	if filePath == "" {
		filePath = "untitled.md"
	}
	if strings.HasSuffix(filePath, ".mx") || core.IsMXFile(source) {
		source = core.StripMXMarkers(source)
	}
	draft, err := core.ApplyEdits(source, filePath, operations)
	if err != nil {
		return nil, err
	}
	if write && path != "" {
		writeSource := draft.Source
		if strings.HasSuffix(path, ".mx") {
			writeSource = core.WriteMX(draft.Source, draft.Mirror)
		}
		if err := os.WriteFile(path, writeSource, 0644); err != nil {
			return nil, err
		}
		if a.watcher != nil {
			a.watcher.NoteWrite(path, writeSource)
		}
	}
	return &EditResult{Mirror: draft.Mirror, Markdown: draft.Markdown, Diff: draft.Diff}, nil
}

func (a *App) OpenFileDialog() (string, error) {
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Open Markdown File",
		Filters: []runtime.FileFilter{
			{DisplayName: "Markdown Files", Pattern: "*.md;*.mx;*.markdown"},
			{DisplayName: "All Files", Pattern: "*"},
		},
	})
	return path, err
}

func (a *App) ImportDocxDialog() (string, error) {
	if a.ctx == nil {
		return "", fmt.Errorf("open dialog is unavailable")
	}
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Import Word Document",
		Filters: []runtime.FileFilter{
			{DisplayName: "Word Documents", Pattern: "*.docx"},
			{DisplayName: "All Files", Pattern: "*"},
		},
	})
}

func (a *App) SaveFileDialog(defaultFilename string) (string, error) {
	if defaultFilename == "" {
		defaultFilename = "Untitled.md"
	}
	return runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "Save Markdown File",
		DefaultFilename: defaultFilename,
		Filters: []runtime.FileFilter{
			{DisplayName: "Markdown Files", Pattern: "*.md;*.mx;*.markdown"},
			{DisplayName: "All Files", Pattern: "*"},
		},
	})
}

func (a *App) SaveMarkdown(path, content string) (*SaveResult, error) {
	if path == "" {
		var err error
		path, err = a.SaveFileDialog("Untitled.md")
		if err != nil || path == "" {
			return nil, err
		}
	}
	result, err := writeExport(path, content)
	if err == nil && a.watcher != nil {
		a.watcher.NoteWrite(path, []byte(content))
	}
	return result, err
}

func (a *App) SaveExport(path, content, defaultFilename string) (*SaveResult, error) {
	if path == "" {
		if defaultFilename == "" {
			defaultFilename = "Untitled.html"
		}
		var err error
		path, err = runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
			Title:           "Export HTML",
			DefaultFilename: defaultFilename,
			Filters: []runtime.FileFilter{
				{DisplayName: "HTML Files", Pattern: "*.html"},
				{DisplayName: "All Files", Pattern: "*"},
			},
		})
		if err != nil || path == "" {
			return nil, err
		}
	}
	return writeExport(path, content)
}

func writeExport(path, content string) (*SaveResult, error) {
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		return nil, err
	}
	return &SaveResult{Path: path}, nil
}

func (a *App) DetectExportBackends() convert.Backends {
	return convert.DetectBackends()
}

func (a *App) DetectImportBackends() convert.Backends {
	return convert.DetectBackends()
}

func (a *App) ImportDocument(req ImportRequest) (*ImportResult, error) {
	if req.Path == "" {
		path, err := a.ImportDocxDialog()
		if err != nil || path == "" {
			return nil, err
		}
		req.Path = path
	}
	format := strings.ToLower(strings.TrimPrefix(req.Format, "."))
	if format == "" {
		format = "md"
	}
	outPath := req.OutPath
	if outPath == "" {
		outPath = strings.TrimSuffix(req.Path, filepath.Ext(req.Path)) + "." + format
	}
	result, err := convert.Import(convert.ImportOptions{
		SourcePath: req.Path,
		Format:     format,
		Backend:    req.Backend,
		OutPath:    outPath,
	})
	if err != nil {
		return nil, err
	}
	return &ImportResult{
		Path:        result.Path,
		Format:      result.Format,
		Backend:     result.Backend,
		Markdown:    result.Markdown,
		AssetsDir:   result.AssetsDir,
		Summary:     result.Summary,
		Diagnostics: result.Diagnostics,
	}, nil
}

func (a *App) ExportDocument(req ExportRequest) (*ExportResult, error) {
	format := strings.ToLower(strings.TrimPrefix(req.Format, "."))
	if format != convert.FormatPDF && format != convert.FormatDOCX {
		return nil, fmt.Errorf("unsupported export format %q (use pdf or docx)", req.Format)
	}
	outPath := req.OutPath
	if outPath == "" {
		defaultName := req.Filename
		if defaultName == "" {
			defaultName = "Untitled.md"
		}
		defaultName = strings.TrimSuffix(defaultName, filepath.Ext(defaultName)) + "." + format
		title := "Export PDF"
		filterName := "PDF Files"
		pattern := "*.pdf"
		if format == convert.FormatDOCX {
			title = "Export Word"
			filterName = "Word Documents"
			pattern = "*.docx"
		}
		if a.ctx == nil {
			return nil, fmt.Errorf("save dialog is unavailable")
		}
		path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
			Title:           title,
			DefaultFilename: defaultName,
			Filters: []runtime.FileFilter{
				{DisplayName: filterName, Pattern: pattern},
				{DisplayName: "All Files", Pattern: "*"},
			},
		})
		if err != nil || path == "" {
			return nil, err
		}
		outPath = path
	}

	sourcePath := req.Path
	if sourcePath == "" {
		sourcePath = req.Filename
	}
	result, err := convert.Export(convert.Options{
		SourcePath: sourcePath,
		Source:     []byte(req.Content),
		Format:     format,
		Backend:    req.Backend,
		Numbered:   req.Numbered,
		OutPath:    outPath,
	})
	if err != nil {
		return nil, err
	}
	return &ExportResult{
		Path:        result.Path,
		Format:      result.Format,
		Backend:     result.Backend,
		Diagnostics: result.Diagnostics,
	}, nil
}
