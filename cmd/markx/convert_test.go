package main

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"netscenery.com/markx/core"
)

func TestConvertMarkdownAndMXToPDFAndDOCX(t *testing.T) {
	dir := t.TempDir()
	mdPath := filepath.Join(dir, "notes.md")
	md := "# CLI Title\n\nHello **world**.\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n"
	if err := os.WriteFile(mdPath, []byte(md), 0644); err != nil {
		t.Fatal(err)
	}

	pdfOut := filepath.Join(dir, "notes.pdf")
	_, stderr, err := runCLI(t, "", "convert", mdPath, "--to", "pdf", "--out", pdfOut, "--backend", "builtin")
	if err != nil {
		t.Fatalf("convert pdf: %v\nstderr: %s", err, stderr)
	}
	pdf, err := os.ReadFile(pdfOut)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(pdf, []byte("%PDF-")) || !bytes.Contains(pdf, []byte("CLI Title")) {
		t.Fatalf("pdf export missing header or title")
	}

	docxOut := filepath.Join(dir, "notes.docx")
	_, stderr, err = runCLI(t, "", "convert", mdPath, "--to", "docx", "--out", docxOut, "--numbered")
	if err != nil {
		t.Fatalf("convert docx: %v\nstderr: %s", err, stderr)
	}
	assertDOCXContains(t, docxOut, "CLI Title", "world", "1 CLI Title")

	mirror, err := core.Parse([]byte(md), mdPath)
	if err != nil {
		t.Fatal(err)
	}
	mxPath := filepath.Join(dir, "notes.mx")
	if err := os.WriteFile(mxPath, core.WriteMX([]byte(md), mirror), 0644); err != nil {
		t.Fatal(err)
	}
	mxPDF := filepath.Join(dir, "from-mx.pdf")
	mxDOCX := filepath.Join(dir, "from-mx.docx")
	if _, stderr, err = runCLI(t, "", "convert", mxPath, "--to", "pdf", "--out", mxPDF); err != nil {
		t.Fatalf("mx pdf: %v\nstderr: %s", err, stderr)
	}
	if _, stderr, err = runCLI(t, "", "convert", mxPath, "--to", "docx", "--out", mxDOCX); err != nil {
		t.Fatalf("mx docx: %v\nstderr: %s", err, stderr)
	}
	mxPDFBytes, _ := os.ReadFile(mxPDF)
	if !bytes.Contains(mxPDFBytes, []byte("CLI Title")) {
		t.Fatal("mx pdf missing title")
	}
	assertDOCXContains(t, mxDOCX, "CLI Title")
}

func TestConvertPandocMissingIsActionable(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	path := writeTempDoc(t, "doc.md", "# Title\n")
	_, stderr, err := runCLI(t, "", "convert", path, "--to", "docx", "--backend", "pandoc", "--out", path+".docx")
	if err == nil {
		t.Fatal("expected pandoc backend to fail when pandoc is missing")
	}
	if !strings.Contains(err.Error()+stderr, "pandoc was requested but was not found on PATH") {
		t.Fatalf("error = %v stderr=%s", err, stderr)
	}
}

func TestConvertHelpListsExportFlags(t *testing.T) {
	out, stderr, err := runCLI(t, "", "convert", "--help")
	if err != nil {
		t.Fatalf("convert --help: %v\nstderr: %s", err, stderr)
	}
	for _, want := range []string{"--to", "--out", "--backend", "--numbered", "pdf", "docx"} {
		if !strings.Contains(out, want) {
			t.Fatalf("convert --help missing %q:\n%s", want, out)
		}
	}
}

func TestConvertAndImportDOCX(t *testing.T) {
	dir := t.TempDir()
	mdPath := filepath.Join(dir, "notes.md")
	md := "# CLI Import\n\nHello **world**.\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n"
	if err := os.WriteFile(mdPath, []byte(md), 0644); err != nil {
		t.Fatal(err)
	}
	docxOut := filepath.Join(dir, "notes.docx")
	if _, stderr, err := runCLI(t, "", "convert", mdPath, "--to", "docx", "--out", docxOut); err != nil {
		t.Fatalf("convert docx: %v\nstderr: %s", err, stderr)
	}

	imported := filepath.Join(dir, "imported.md")
	_, stderr, err := runCLI(t, "", "convert", docxOut, "--to", "md", "--out", imported, "--backend", "builtin")
	if err != nil {
		t.Fatalf("convert import: %v\nstderr: %s", err, stderr)
	}
	got, err := os.ReadFile(imported)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"# CLI Import", "**world**", "|"} {
		if !strings.Contains(string(got), want) {
			t.Fatalf("imported markdown missing %q:\n%s", want, got)
		}
	}
	if !strings.Contains(stderr, "import_summary") {
		t.Fatalf("stderr missing import summary:\n%s", stderr)
	}

	mxOut := filepath.Join(dir, "imported.mx")
	if _, stderr, err = runCLI(t, "", "import", docxOut, "--to", "mx", "--out", mxOut); err != nil {
		t.Fatalf("import mx: %v\nstderr: %s", err, stderr)
	}
	mx, err := os.ReadFile(mxOut)
	if err != nil {
		t.Fatal(err)
	}
	if !core.IsMXFile(mx) {
		t.Fatalf("import --to mx did not write markers:\n%s", mx)
	}
}

func TestImportPandocMissingIsActionable(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	dir := t.TempDir()
	mdPath := filepath.Join(dir, "doc.md")
	if err := os.WriteFile(mdPath, []byte("# Title\n"), 0644); err != nil {
		t.Fatal(err)
	}
	docxOut := filepath.Join(dir, "doc.docx")
	if _, stderr, err := runCLI(t, "", "convert", mdPath, "--to", "docx", "--out", docxOut); err != nil {
		t.Fatalf("convert docx: %v\nstderr: %s", err, stderr)
	}
	_, stderr, err := runCLI(t, "", "import", docxOut, "--backend", "pandoc", "--out", filepath.Join(dir, "doc.md"))
	if err == nil {
		t.Fatal("expected pandoc import to fail when pandoc is missing")
	}
	if !strings.Contains(err.Error()+stderr, "pandoc was requested but was not found on PATH") {
		t.Fatalf("error = %v stderr=%s", err, stderr)
	}
}

func assertDOCXContains(t *testing.T, path string, wants ...string) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	var doc string
	for _, f := range zr.File {
		if f.Name != "word/document.xml" {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		buf := new(bytes.Buffer)
		_, _ = buf.ReadFrom(rc)
		_ = rc.Close()
		doc = buf.String()
	}
	for _, want := range wants {
		if !strings.Contains(doc, want) {
			t.Fatalf("%s missing %q", path, want)
		}
	}
}
