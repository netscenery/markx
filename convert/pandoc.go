package convert

import (
	"bytes"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"netscenery.com/markx/core"
)

// FindPandoc looks up the pandoc binary on PATH.
func FindPandoc() (string, bool) {
	path, err := exec.LookPath("pandoc")
	if err != nil || path == "" {
		return "", false
	}
	return path, true
}

// PandocArgs builds a pandoc argv without invoking a shell.
func PandocArgs(inputPath, outputPath, format string) []string {
	to := "docx"
	if format == FormatPDF {
		to = "pdf"
	}
	return []string{
		"--from", "gfm",
		"--to", to,
		"--output", outputPath,
		inputPath,
	}
}

func exportPandoc(source []byte, sourcePath, format string, numbered bool) ([]byte, []Diagnostic, error) {
	pandocPath, ok := FindPandoc()
	if !ok {
		return nil, nil, fmt.Errorf("pandoc was requested but was not found on PATH; install Pandoc or use --backend builtin")
	}

	clean := source
	if strings.HasSuffix(sourcePath, ".mx") || core.IsMXFile(source) {
		clean = core.StripMXMarkers(source)
	}
	if numbered {
		doc, diags, err := parseDocument(source, sourcePath, true)
		if err != nil {
			return nil, diags, err
		}
		clean = materializeMarkdown(doc)
		_ = diags
	}

	tmpDir, err := os.MkdirTemp("", "markx-pandoc-*")
	if err != nil {
		return nil, nil, err
	}
	defer os.RemoveAll(tmpDir)

	inputPath := filepath.Join(tmpDir, "input.md")
	if err := os.WriteFile(inputPath, clean, 0644); err != nil {
		return nil, nil, err
	}
	outputPath := filepath.Join(tmpDir, "output."+format)

	args := PandocArgs(inputPath, outputPath, format)
	cmd := exec.Command(pandocPath, args...)
	if sourcePath != "" && sourcePath != "untitled.md" {
		cmd.Dir = filepath.Dir(sourcePath)
	}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = err.Error()
		}
		if format == FormatPDF {
			return nil, nil, fmt.Errorf("pandoc PDF export failed: %s (Pandoc PDF output needs a PDF engine such as pdflatex, wkhtmltopdf, or typst)", msg)
		}
		return nil, nil, fmt.Errorf("pandoc export failed: %s", msg)
	}
	data, err := os.ReadFile(outputPath)
	if err != nil {
		return nil, nil, fmt.Errorf("reading pandoc output: %w", err)
	}
	return data, nil, nil
}

func materializeMarkdown(doc *Document) []byte {
	var b strings.Builder
	var writeBlocks func([]Block, int)
	writeBlocks = func(blocks []Block, indent int) {
		pad := strings.Repeat("  ", indent)
		for _, block := range blocks {
			switch block.Kind {
			case "heading":
				level := block.Level
				if level < 1 {
					level = 1
				}
				fmt.Fprintf(&b, "%s %s\n\n", strings.Repeat("#", level), headingLabel(block))
			case "paragraph":
				fmt.Fprintf(&b, "%s%s\n\n", pad, inlinesMarkdown(block.Inlines))
			case "code":
				fmt.Fprintf(&b, "%s```%s\n%s\n%s```\n\n", pad, block.Language, block.Code, pad)
			case "quote":
				for _, child := range block.Children {
					fmt.Fprintf(&b, "> %s\n\n", inlinesMarkdown(child.Inlines))
				}
			case "list":
				for i, item := range block.Items {
					marker := "-"
					if block.Ordered {
						marker = fmt.Sprintf("%d.", block.Start+i)
					}
					fmt.Fprintf(&b, "%s%s %s\n", pad, marker, inlinesMarkdown(item.Inlines))
					writeBlocks(item.Children, indent+1)
				}
				b.WriteByte('\n')
			case "table":
				if len(block.Rows) == 0 {
					continue
				}
				writeMarkdownRow(&b, block.Rows[0])
				b.WriteString("|")
				for range block.Rows[0].Cells {
					b.WriteString(" --- |")
				}
				b.WriteByte('\n')
				for _, row := range block.Rows[1:] {
					writeMarkdownRow(&b, row)
				}
				b.WriteByte('\n')
			case "image":
				if block.Image != nil {
					fmt.Fprintf(&b, "![%s](%s)\n\n", block.Image.Alt, block.Image.Href)
				}
			case "hr":
				b.WriteString("---\n\n")
			}
		}
	}
	writeBlocks(doc.Blocks, 0)
	return []byte(b.String())
}

func writeMarkdownRow(b *strings.Builder, row TableRow) {
	b.WriteByte('|')
	for _, cell := range row.Cells {
		fmt.Fprintf(b, " %s |", inlinesMarkdown(cell))
	}
	b.WriteByte('\n')
}

func inlinesMarkdown(inlines []Inline) string {
	var b strings.Builder
	for _, in := range inlines {
		switch in.Kind {
		case "text":
			b.WriteString(in.Text)
		case "code":
			fmt.Fprintf(&b, "`%s`", in.Text)
		case "bold":
			fmt.Fprintf(&b, "**%s**", inlinesMarkdown(in.Children))
		case "italic":
			fmt.Fprintf(&b, "*%s*", inlinesMarkdown(in.Children))
		case "link":
			label := in.Text
			if label == "" {
				label = inlinesMarkdown(in.Children)
			}
			fmt.Fprintf(&b, "[%s](%s)", label, in.Href)
		case "image":
			if in.Image != nil {
				fmt.Fprintf(&b, "![%s](%s)", in.Image.Alt, in.Image.Href)
			}
		case "break":
			b.WriteString("  \n")
		default:
			b.WriteString(inlinesMarkdown(in.Children))
		}
	}
	return b.String()
}
