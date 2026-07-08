package main

import (
	"context"
	"os"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"netscenery.com/markx/core"
)

type App struct {
	ctx context.Context
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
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
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		return nil, err
	}
	return &SaveResult{Path: path}, nil
}
