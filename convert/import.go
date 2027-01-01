package convert

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"netscenery.com/markx/core"
)

const (
	FormatMD = "md"
	FormatMX = "mx"

	DiagFootnotes          = "footnotes"
	DiagTrackChanges       = "track_changes"
	DiagNestedTable        = "nested_table"
	DiagMissingMedia       = "missing_media"
	DiagUnsupportedShape   = "unsupported_shape"
	DiagUnsupportedElement = "unsupported_element"
	DiagImportSummary      = "import_summary"
	DiagPandocWarning      = "pandoc_warning"
	DiagComments           = "comments"
	DiagEquation           = "equation"
)

// ImportSummary counts the structured elements recovered from a .docx file.
type ImportSummary struct {
	Headings int `json:"headings"`
	Tables   int `json:"tables"`
	Images   int `json:"images"`
}

// ImportOptions controls one .docx import.
type ImportOptions struct {
	// SourcePath is the original .docx path.
	SourcePath string
	// Source is the document bytes. When empty, SourcePath is read from disk.
	Source []byte
	// Format is "md" or "mx". Empty infers from OutPath, then defaults to md.
	Format string
	// Backend is builtin, pandoc, or auto. Empty means builtin.
	Backend string
	// OutPath is the destination Markdown or .mx file. When empty, a sibling
	// of SourcePath is used.
	OutPath string
}

// ImportResult describes a completed import.
type ImportResult struct {
	Path        string        `json:"path"`
	Format      string        `json:"format"`
	Backend     string        `json:"backend"`
	Markdown    string        `json:"markdown"`
	AssetsDir   string        `json:"assets_dir,omitempty"`
	Summary     ImportSummary `json:"summary"`
	Diagnostics []Diagnostic  `json:"diagnostics"`
}

// Import converts a .docx document into clean Markdown or .mx.
func Import(opts ImportOptions) (*ImportResult, error) {
	source, sourcePath, err := loadImportSource(opts)
	if err != nil {
		return nil, err
	}
	backend, err := resolveBackend(opts.Backend)
	if err != nil {
		if strings.Contains(err.Error(), "pandoc was requested") {
			return nil, fmt.Errorf("pandoc was requested but was not found on PATH; install Pandoc or use --backend builtin")
		}
		return nil, err
	}
	format, err := normalizeImportFormat(opts.Format, opts.OutPath)
	if err != nil {
		return nil, err
	}
	outPath := opts.OutPath
	if outPath == "" {
		if sourcePath == "" || sourcePath == "untitled.docx" {
			return nil, fmt.Errorf("output path is required")
		}
		outPath = strings.TrimSuffix(sourcePath, filepath.Ext(sourcePath)) + "." + format
	}
	assetsDir := siblingAssetsDir(outPath)

	var markdown string
	var diags []Diagnostic
	var summary ImportSummary
	switch backend {
	case BackendPandoc:
		markdown, summary, diags, err = importPandoc(source, sourcePath, assetsDir)
	default:
		markdown, summary, diags, err = importDOCXBuiltin(source, assetsDir, outPath)
	}
	if err != nil {
		return nil, err
	}

	output := []byte(markdown)
	if format == FormatMX {
		mirror, parseErr := core.Parse(output, outPath)
		if parseErr != nil {
			return nil, fmt.Errorf("parsing imported markdown: %w", parseErr)
		}
		output = core.WriteMX(output, mirror)
	}

	if err := os.MkdirAll(filepath.Dir(outPath), 0755); err != nil && filepath.Dir(outPath) != "." {
		return nil, fmt.Errorf("creating output directory: %w", err)
	}
	if err := os.WriteFile(outPath, output, 0644); err != nil {
		return nil, fmt.Errorf("writing %s: %w", outPath, err)
	}

	diags = append(diags, info(DiagImportSummary, summaryMessage(summary), outPath))
	if diags == nil {
		diags = []Diagnostic{}
	}
	assets := ""
	if summary.Images > 0 {
		if _, statErr := os.Stat(assetsDir); statErr == nil {
			assets = assetsDir
		}
	}
	return &ImportResult{
		Path:        outPath,
		Format:      format,
		Backend:     backend,
		Markdown:    string(output),
		AssetsDir:   assets,
		Summary:     summary,
		Diagnostics: diags,
	}, nil
}

func loadImportSource(opts ImportOptions) ([]byte, string, error) {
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
		path = "untitled.docx"
	}
	if !looksLikeDOCX(source) {
		return nil, "", fmt.Errorf("%s is not a valid .docx archive", path)
	}
	return source, path, nil
}

func looksLikeDOCX(source []byte) bool {
	return len(source) >= 4 && source[0] == 'P' && source[1] == 'K'
}

func normalizeImportFormat(format, outPath string) (string, error) {
	format = strings.ToLower(strings.TrimPrefix(strings.TrimSpace(format), "."))
	if format == "" && outPath != "" {
		format = strings.ToLower(strings.TrimPrefix(filepath.Ext(outPath), "."))
	}
	switch format {
	case "", FormatMD, "markdown":
		return FormatMD, nil
	case FormatMX:
		return FormatMX, nil
	default:
		return "", fmt.Errorf("unsupported import format %q (use md or mx)", format)
	}
}

func siblingAssetsDir(outPath string) string {
	base := strings.TrimSuffix(filepath.Base(outPath), filepath.Ext(outPath))
	if base == "" {
		base = "document"
	}
	return filepath.Join(filepath.Dir(outPath), base+"-assets")
}

func summaryMessage(summary ImportSummary) string {
	return fmt.Sprintf("imported %d headings, %d tables, %d images", summary.Headings, summary.Tables, summary.Images)
}

func info(code, message, path string) Diagnostic {
	return Diagnostic{Severity: "info", Code: code, Message: message, Path: path}
}

func countMarkdownSummary(markdown string) ImportSummary {
	var summary ImportSummary
	for _, line := range strings.Split(markdown, "\n") {
		trim := strings.TrimSpace(line)
		if strings.HasPrefix(trim, "#") {
			summary.Headings++
		}
		if strings.HasPrefix(trim, "|") && strings.Contains(trim, "|") {
			// Count header separator rows as tables.
			if strings.Contains(trim, "---") {
				summary.Tables++
			}
		}
		if strings.Contains(trim, "![") {
			summary.Images += strings.Count(trim, "![")
		}
	}
	return summary
}
