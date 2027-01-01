package main

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

func TestExportDocumentWritesPDFAndDOCX(t *testing.T) {
	app := NewApp()
	dir := t.TempDir()
	src := filepath.Join(dir, "notes.md")
	content := "# Desktop Title\n\nBody text.\n"
	if err := os.WriteFile(src, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}

	pdfPath := filepath.Join(dir, "notes.pdf")
	pdf, err := app.ExportDocument(ExportRequest{
		Path:    src,
		Content: content,
		Format:  "pdf",
		Backend: "builtin",
		OutPath: pdfPath,
	})
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(pdf.Path)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(data, []byte("%PDF-")) || !bytes.Contains(data, []byte("Desktop Title")) {
		t.Fatal("desktop pdf export did not write a PDF with the title")
	}

	docxPath := filepath.Join(dir, "notes.docx")
	docx, err := app.ExportDocument(ExportRequest{
		Path:     src,
		Content:  content,
		Format:   "docx",
		Backend:  "builtin",
		Numbered: true,
		OutPath:  docxPath,
	})
	if err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(docx.Path)
	if err != nil {
		t.Fatal(err)
	}
	zr, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, f := range zr.File {
		if f.Name == "word/document.xml" {
			found = true
		}
	}
	if !found {
		t.Fatal("desktop docx export missing word/document.xml")
	}

	backends := app.DetectExportBackends()
	if !backends.Builtin {
		t.Fatal("built-in backend should always be available")
	}
}
