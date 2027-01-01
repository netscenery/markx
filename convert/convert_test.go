package convert

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"netscenery.com/markx/core"
)

const sampleMarkdown = `# Export Title

A paragraph with **bold**, *italic*, and ` + "`code`" + `.

## Details

- alpha
- beta

1. first
2. second

| Name | Value |
| --- | --- |
| Width | 12 |

` + "```go\nfmt.Println(\"hi\")\n```" + `

![Dot](dot.png)

Missing ![Gone](missing.png)
`

func TestBuiltinDOCXContainsStructureAndImage(t *testing.T) {
	dir := t.TempDir()
	writePNG(t, filepath.Join(dir, "dot.png"))
	src := filepath.Join(dir, "doc.md")
	if err := os.WriteFile(src, []byte(sampleMarkdown), 0644); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "doc.docx")

	t.Setenv("PATH", t.TempDir())
	result, err := Export(Options{SourcePath: src, Format: "docx", Backend: "builtin", Numbered: true, OutPath: out})
	if err != nil {
		t.Fatal(err)
	}
	if result.Backend != BackendBuiltin {
		t.Fatalf("backend = %s", result.Backend)
	}
	if !hasDiag(result.Diagnostics, DiagMissingImage) {
		t.Fatalf("expected missing image diagnostic, got %#v", result.Diagnostics)
	}

	data, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatalf("docx is not a zip: %v", err)
	}
	files := map[string]string{}
	var media int
	for _, f := range zr.File {
		if strings.HasPrefix(f.Name, "word/media/") {
			media++
			continue
		}
		rc, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(rc)
		_ = rc.Close()
		files[f.Name] = string(body)
	}
	docXML := files["word/document.xml"]
	if docXML == "" {
		t.Fatal("missing word/document.xml")
	}
	for _, want := range []string{"Export Title", "Heading1", "Heading2", "bold", "italic", "Width", "fmt.Println", "1 Export Title", "1.1 Details"} {
		if !strings.Contains(docXML, want) {
			t.Fatalf("document.xml missing %q\n%s", want, docXML)
		}
	}
	if !strings.Contains(files["word/styles.xml"], `w:styleId="Heading1"`) {
		t.Fatal("styles.xml missing Heading1")
	}
	if media != 1 {
		t.Fatalf("embedded images = %d, want 1", media)
	}
	if !strings.Contains(files["word/_rels/document.xml.rels"], "media/image1.png") {
		t.Fatalf("image relationship missing: %s", files["word/_rels/document.xml.rels"])
	}
}

func TestBuiltinPDFWritesValidFile(t *testing.T) {
	dir := t.TempDir()
	writePNG(t, filepath.Join(dir, "dot.png"))
	src := filepath.Join(dir, "doc.md")
	if err := os.WriteFile(src, []byte(sampleMarkdown), 0644); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "doc.pdf")
	t.Setenv("PATH", t.TempDir())

	result, err := Export(Options{SourcePath: src, Format: "pdf", Backend: "builtin", OutPath: out})
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(data, []byte("%PDF-")) {
		t.Fatalf("output is not a PDF: %q", data[:min(8, len(data))])
	}
	text := string(data)
	for _, want := range []string{"Export Title", "bold", "Width", "Println"} {
		if !strings.Contains(text, want) {
			t.Fatalf("PDF missing %q", want)
		}
	}
	if !hasDiag(result.Diagnostics, DiagMissingImage) {
		t.Fatalf("expected missing image diagnostic, got %#v", result.Diagnostics)
	}
}

func TestBuiltinPDFCJKOrDiagnostic(t *testing.T) {
	dir := t.TempDir()
	src := filepath.Join(dir, "cjk.md")
	if err := os.WriteFile(src, []byte("# 标题\n\n中文段落。\n"), 0644); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "cjk.pdf")
	result, err := Export(Options{SourcePath: src, Format: "pdf", OutPath: out})
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(data, []byte("%PDF-")) {
		t.Fatal("CJK export did not write a PDF")
	}
	if !bytes.Contains(data, []byte("MarkXUnicode")) && !hasDiag(result.Diagnostics, DiagFontDegraded) {
		t.Fatalf("expected embedded Unicode font or a font diagnostic, diags=%#v", result.Diagnostics)
	}
}

func TestMXSourceExports(t *testing.T) {
	dir := t.TempDir()
	md := []byte("# MX Title\n\nBody text.\n")
	mirror, err := core.Parse(md, "doc.md")
	if err != nil {
		t.Fatal(err)
	}
	src := filepath.Join(dir, "doc.mx")
	if err := os.WriteFile(src, core.WriteMX(md, mirror), 0644); err != nil {
		t.Fatal(err)
	}
	pdfOut := filepath.Join(dir, "doc.pdf")
	docxOut := filepath.Join(dir, "doc.docx")
	if _, err := Export(Options{SourcePath: src, Format: "pdf", OutPath: pdfOut}); err != nil {
		t.Fatal(err)
	}
	if _, err := Export(Options{SourcePath: src, Format: "docx", OutPath: docxOut}); err != nil {
		t.Fatal(err)
	}
	pdf, _ := os.ReadFile(pdfOut)
	if !bytes.Contains(pdf, []byte("MX Title")) {
		t.Fatal("pdf missing mx title")
	}
}

func TestPandocDetectionAndMissingError(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	if _, ok := FindPandoc(); ok {
		t.Fatal("pandoc should not be found on an empty PATH")
	}
	args := PandocArgs("/tmp/in.md", "/tmp/out.docx", FormatDOCX)
	joined := strings.Join(args, " ")
	if !strings.Contains(joined, "--from gfm") || !strings.Contains(joined, "--to docx") || !strings.Contains(joined, "/tmp/out.docx") {
		t.Fatalf("unexpected pandoc args: %v", args)
	}
	pdfArgs := PandocArgs("/tmp/in.md", "/tmp/out.pdf", FormatPDF)
	if pdfArgs[3] != "pdf" {
		t.Fatalf("pdf args = %v", pdfArgs)
	}

	dir := t.TempDir()
	src := filepath.Join(dir, "doc.md")
	if err := os.WriteFile(src, []byte("# Title\n"), 0644); err != nil {
		t.Fatal(err)
	}
	_, err := Export(Options{SourcePath: src, Format: "docx", Backend: "pandoc", OutPath: filepath.Join(dir, "doc.docx")})
	if err == nil || !strings.Contains(err.Error(), "pandoc was requested but was not found on PATH") {
		t.Fatalf("missing pandoc error = %v", err)
	}

	result, err := Export(Options{SourcePath: src, Format: "pdf", Backend: "auto", OutPath: filepath.Join(dir, "doc.pdf")})
	if err != nil {
		t.Fatal(err)
	}
	if result.Backend != BackendBuiltin {
		t.Fatalf("auto backend = %s, want builtin when pandoc is absent", result.Backend)
	}
}

func TestDefaultBackendIsBuiltin(t *testing.T) {
	backend, err := resolveBackend("")
	if err != nil {
		t.Fatal(err)
	}
	if backend != BackendBuiltin {
		t.Fatalf("default backend = %s", backend)
	}
}

func hasDiag(diags []Diagnostic, code string) bool {
	for _, d := range diags {
		if d.Code == code {
			return true
		}
	}
	return false
}

func writePNG(t *testing.T, path string) {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.NRGBA{R: 255, A: 255})
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, buf.Bytes(), 0644); err != nil {
		t.Fatal(err)
	}
}

func TestTinyPNGBase64RoundTrip(t *testing.T) {
	// Keep a known-good fixture encoder available if image generation fails.
	raw, err := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
	if err != nil || len(raw) == 0 {
		t.Fatal(err)
	}
}
