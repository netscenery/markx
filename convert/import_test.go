package convert

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"netscenery.com/markx/core"
)

func TestBuiltinDOCXImportStructureCJKAndImages(t *testing.T) {
	dir := t.TempDir()
	writePNG(t, filepath.Join(dir, "dot.png"))
	src := filepath.Join(dir, "source.md")
	md := `# Import Title

A paragraph with **bold**, *italic*, ` + "`code`" + `, and a [link](https://example.com).

## 中文标题

段落包含中文。

- alpha
  - nested
- beta

1. first
2. second

| Name | Value |
| --- | --- |
| Width | 12 |

> quoted line

` + "```\nfmt.Println(\"hi\")\n```" + `

![Dot](dot.png)
`
	if err := os.WriteFile(src, []byte(md), 0644); err != nil {
		t.Fatal(err)
	}
	docxPath := filepath.Join(dir, "source.docx")
	t.Setenv("PATH", t.TempDir())
	if _, err := Export(Options{SourcePath: src, Format: "docx", Backend: "builtin", OutPath: docxPath}); err != nil {
		t.Fatal(err)
	}

	out := filepath.Join(dir, "imported.md")
	result, err := Import(ImportOptions{SourcePath: docxPath, Format: "md", Backend: "builtin", OutPath: out})
	if err != nil {
		t.Fatal(err)
	}
	if result.Backend != BackendBuiltin {
		t.Fatalf("backend = %s", result.Backend)
	}
	got, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	text := string(got)
	for _, want := range []string{
		"# Import Title",
		"**bold**",
		"*italic*",
		"`code`",
		"[link](https://example.com)",
		"## 中文标题",
		"段落包含中文。",
		"- alpha",
		"- nested",
		"1. first",
		"| **Name** | **Value** |",
		"| Width | 12 |",
		"> quoted line",
		"fmt.Println",
		"![Dot](imported-assets/image1.png)",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("imported markdown missing %q\n%s", want, text)
		}
	}
	if result.Summary.Headings < 2 || result.Summary.Tables != 1 || result.Summary.Images != 1 {
		t.Fatalf("summary = %#v", result.Summary)
	}
	if !hasDiag(result.Diagnostics, DiagImportSummary) {
		t.Fatalf("missing import summary diagnostic: %#v", result.Diagnostics)
	}
	img := filepath.Join(dir, "imported-assets", "image1.png")
	if _, err := os.Stat(img); err != nil {
		t.Fatalf("extracted image missing: %v", err)
	}
}

func TestDOCXImportMXAndRoundTrip(t *testing.T) {
	dir := t.TempDir()
	md := []byte("# Round Trip\n\nBody with **bold**.\n\n## Child\n\n- item\n")
	mirror, err := core.Parse(md, "doc.md")
	if err != nil {
		t.Fatal(err)
	}
	mxPath := filepath.Join(dir, "doc.mx")
	if err := os.WriteFile(mxPath, core.WriteMX(md, mirror), 0644); err != nil {
		t.Fatal(err)
	}
	docxPath := filepath.Join(dir, "doc.docx")
	if _, err := Export(Options{SourcePath: mxPath, Format: "docx", OutPath: docxPath}); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "doc-imported.mx")
	result, err := Import(ImportOptions{SourcePath: docxPath, Format: "mx", Backend: "builtin", OutPath: out})
	if err != nil {
		t.Fatal(err)
	}
	if result.Format != FormatMX {
		t.Fatalf("format = %s", result.Format)
	}
	got, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	if !core.IsMXFile(got) {
		t.Fatalf("expected .mx markers, got:\n%s", got)
	}
	clean := core.StripMXMarkers(got)
	for _, want := range []string{"# Round Trip", "**bold**", "## Child", "- item"} {
		if !strings.Contains(string(clean), want) {
			t.Fatalf("round-trip mx missing %q\n%s", want, clean)
		}
	}
}

func TestBuiltinDOCXImportDegradedDiagnostics(t *testing.T) {
	dir := t.TempDir()
	docxPath := filepath.Join(dir, "degraded.docx")
	if err := os.WriteFile(docxPath, degradedDOCX(t), 0644); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "degraded.md")
	result, err := Import(ImportOptions{SourcePath: docxPath, Backend: "builtin", OutPath: out})
	if err != nil {
		t.Fatal(err)
	}
	for _, code := range []string{DiagFootnotes, DiagTrackChanges, DiagNestedTable, DiagMissingMedia, DiagUnsupportedShape} {
		if !hasDiag(result.Diagnostics, code) {
			t.Fatalf("expected diagnostic %s, got %#v", code, result.Diagnostics)
		}
	}
	got, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	text := string(got)
	if !strings.Contains(text, "Kept insertion") {
		t.Fatalf("accepted insertion missing:\n%s", text)
	}
	if strings.Contains(text, "Deleted text") {
		t.Fatalf("deleted text should be omitted:\n%s", text)
	}
	if !strings.Contains(text, "# Visible Heading") {
		t.Fatalf("heading missing:\n%s", text)
	}
}

func TestImportPandocMissingIsActionable(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	dir := t.TempDir()
	docxPath := filepath.Join(dir, "doc.docx")
	if err := os.WriteFile(docxPath, minimalDOCX("Hello"), 0644); err != nil {
		t.Fatal(err)
	}
	_, err := Import(ImportOptions{SourcePath: docxPath, Backend: "pandoc", OutPath: filepath.Join(dir, "doc.md")})
	if err == nil || !strings.Contains(err.Error(), "pandoc was requested but was not found on PATH") {
		t.Fatalf("missing pandoc error = %v", err)
	}
	result, err := Import(ImportOptions{SourcePath: docxPath, Backend: "auto", OutPath: filepath.Join(dir, "auto.md")})
	if err != nil {
		t.Fatal(err)
	}
	if result.Backend != BackendBuiltin {
		t.Fatalf("auto backend = %s, want builtin", result.Backend)
	}
	args := PandocImportArgs("/tmp/in.docx", "/tmp/out.md", "/tmp/media")
	joined := strings.Join(args, " ")
	if !strings.Contains(joined, "--from docx") || !strings.Contains(joined, "--to gfm") || !strings.Contains(joined, "--extract-media /tmp/media") {
		t.Fatalf("unexpected pandoc import args: %v", args)
	}
}

func TestImportRejectsNonDOCX(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "notes.docx")
	if err := os.WriteFile(path, []byte("# not a docx"), 0644); err != nil {
		t.Fatal(err)
	}
	_, err := Import(ImportOptions{SourcePath: path, OutPath: filepath.Join(dir, "notes.md")})
	if err == nil || !strings.Contains(err.Error(), "not a valid .docx") {
		t.Fatalf("error = %v", err)
	}
}

func degradedDOCX(t *testing.T) []byte {
	t.Helper()
	document := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:body>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Visible Heading</w:t></w:r></w:p>
<w:p>
  <w:ins><w:r><w:t>Kept insertion</w:t></w:r></w:ins>
  <w:del><w:r><w:delText>Deleted text</w:delText></w:r></w:del>
  <w:r><w:footnoteReference w:id="1"/></w:r>
</w:p>
<w:tbl>
  <w:tr><w:tc><w:p><w:r><w:t>Outer</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Inner</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
  </w:tc></w:tr>
</w:tbl>
<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><wp:docPr id="1" name="Missing"/><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId9"/></wp:inline></w:drawing></w:r></w:p>
<w:p><w:r><w:drawing><w:txbxContent xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>shape</w:t></w:r></w:p></w:txbxContent></w:drawing></w:r></w:p>
</w:body></w:document>`
	rels := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/missing.png"/>
</Relationships>`
	footnotes := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:footnote w:id="1"><w:p><w:r><w:t>note</w:t></w:r></w:p></w:footnote></w:footnotes>`
	return zipDOCX(t, map[string]string{
		"word/document.xml":            document,
		"word/_rels/document.xml.rels": rels,
		"word/footnotes.xml":           footnotes,
	})
}

func minimalDOCX(text string) []byte {
	document := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>` + xmlEscape(text) + `</w:t></w:r></w:p></w:body></w:document>`
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	_ = zipWrite(zw, "word/document.xml", []byte(document))
	_ = zw.Close()
	return buf.Bytes()
}

func zipDOCX(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, body := range files {
		if err := zipWrite(zw, name, []byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}
