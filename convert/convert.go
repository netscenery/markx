// Package convert exports Markdown and .mx documents to .pdf and .docx.
//
// The default backend is a built-in, offline, pure-Go writer. Pandoc is an
// optional external backend when it is installed on PATH. Import of .docx is
// intentionally out of scope; the package boundary is the conversion entry
// point so a later importer can share document loading and diagnostics.
package convert

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const (
	FormatPDF  = "pdf"
	FormatDOCX = "docx"

	BackendBuiltin = "builtin"
	BackendPandoc  = "pandoc"
	BackendAuto    = "auto"

	DiagMissingImage     = "missing_image"
	DiagUnsupportedImage = "unsupported_image"
	DiagFontDegraded     = "font_degraded"
	DiagOmittedHTML      = "omitted_html"
	DiagMermaidAsCode    = "mermaid_as_code"
)

// Diagnostic is a deterministic export warning. Export still succeeds when
// diagnostics are present unless the backend itself fails.
type Diagnostic struct {
	Severity string `json:"severity"`
	Code     string `json:"code"`
	Message  string `json:"message"`
	Path     string `json:"path,omitempty"`
}

// Options controls one export.
type Options struct {
	// SourcePath is the original .md or .mx path. Image hrefs resolve against
	// its directory. It may be empty for unsaved buffers.
	SourcePath string
	// Source is the document bytes. When empty, SourcePath is read from disk.
	Source []byte
	// Format is "pdf" or "docx".
	Format string
	// Backend is builtin, pandoc, or auto. Empty means builtin.
	Backend string
	// Numbered prefixes heading numbers from the Mirror model.
	Numbered bool
	// OutPath is the destination file. Required for Export.
	OutPath string
}

// Result describes a completed export.
type Result struct {
	Path        string       `json:"path"`
	Format      string       `json:"format"`
	Backend     string       `json:"backend"`
	Diagnostics []Diagnostic `json:"diagnostics"`
}

// Backends reports which conversion backends are available.
type Backends struct {
	Builtin    bool   `json:"builtin"`
	Pandoc     bool   `json:"pandoc"`
	PandocPath string `json:"pandoc_path,omitempty"`
}

// DetectBackends reports the built-in backend and whether pandoc is on PATH.
func DetectBackends() Backends {
	path, ok := FindPandoc()
	return Backends{Builtin: true, Pandoc: ok, PandocPath: path}
}

// Export writes Format to OutPath using the selected backend.
func Export(opts Options) (*Result, error) {
	format, err := normalizeFormat(opts.Format)
	if err != nil {
		return nil, err
	}
	if opts.OutPath == "" {
		return nil, fmt.Errorf("output path is required")
	}

	source, sourcePath, err := loadSource(opts)
	if err != nil {
		return nil, err
	}

	backend, err := resolveBackend(opts.Backend)
	if err != nil {
		return nil, err
	}

	var data []byte
	var diags []Diagnostic
	switch backend {
	case BackendPandoc:
		data, diags, err = exportPandoc(source, sourcePath, format, opts.Numbered)
	default:
		data, diags, err = exportBuiltin(source, sourcePath, format, opts.Numbered)
	}
	if err != nil {
		return nil, err
	}

	if err := os.MkdirAll(filepath.Dir(opts.OutPath), 0755); err != nil && filepath.Dir(opts.OutPath) != "." {
		return nil, fmt.Errorf("creating output directory: %w", err)
	}
	if err := os.WriteFile(opts.OutPath, data, 0644); err != nil {
		return nil, fmt.Errorf("writing %s: %w", opts.OutPath, err)
	}
	if diags == nil {
		diags = []Diagnostic{}
	}
	return &Result{
		Path:        opts.OutPath,
		Format:      format,
		Backend:     backend,
		Diagnostics: diags,
	}, nil
}

// Render returns the exported bytes without writing a file.
func Render(opts Options) ([]byte, []Diagnostic, string, error) {
	format, err := normalizeFormat(opts.Format)
	if err != nil {
		return nil, nil, "", err
	}
	source, sourcePath, err := loadSource(opts)
	if err != nil {
		return nil, nil, "", err
	}
	backend, err := resolveBackend(opts.Backend)
	if err != nil {
		return nil, nil, "", err
	}
	var data []byte
	var diags []Diagnostic
	switch backend {
	case BackendPandoc:
		data, diags, err = exportPandoc(source, sourcePath, format, opts.Numbered)
	default:
		data, diags, err = exportBuiltin(source, sourcePath, format, opts.Numbered)
	}
	if diags == nil {
		diags = []Diagnostic{}
	}
	return data, diags, backend, err
}

func exportBuiltin(source []byte, sourcePath, format string, numbered bool) ([]byte, []Diagnostic, error) {
	doc, diags, err := parseDocument(source, sourcePath, numbered)
	if err != nil {
		return nil, diags, err
	}
	switch format {
	case FormatDOCX:
		data, extra, err := writeDOCX(doc)
		return data, append(diags, extra...), err
	case FormatPDF:
		data, extra, err := writePDF(doc)
		return data, append(diags, extra...), err
	default:
		return nil, diags, fmt.Errorf("unsupported export format %q", format)
	}
}

func loadSource(opts Options) ([]byte, string, error) {
	source := opts.Source
	path := opts.SourcePath
	if len(source) == 0 {
		if path == "" {
			return nil, "", fmt.Errorf("source content or path is required")
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, "", fmt.Errorf("reading %s: %w", path, err)
		}
		source = data
	}
	if path == "" {
		path = "untitled.md"
	}
	return source, path, nil
}

func normalizeFormat(format string) (string, error) {
	switch strings.ToLower(strings.TrimPrefix(format, ".")) {
	case FormatPDF:
		return FormatPDF, nil
	case FormatDOCX, "word":
		return FormatDOCX, nil
	default:
		return "", fmt.Errorf("unsupported export format %q (use pdf or docx)", format)
	}
}

func resolveBackend(backend string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(backend)) {
	case "", BackendBuiltin:
		return BackendBuiltin, nil
	case BackendPandoc:
		if _, ok := FindPandoc(); !ok {
			return "", fmt.Errorf("pandoc was requested but was not found on PATH; install Pandoc or use --backend builtin")
		}
		return BackendPandoc, nil
	case BackendAuto:
		if _, ok := FindPandoc(); ok {
			return BackendPandoc, nil
		}
		return BackendBuiltin, nil
	default:
		return "", fmt.Errorf("unsupported backend %q (use builtin, pandoc, or auto)", backend)
	}
}

func warn(code, message, path string) Diagnostic {
	return Diagnostic{Severity: "warning", Code: code, Message: message, Path: path}
}
