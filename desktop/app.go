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
