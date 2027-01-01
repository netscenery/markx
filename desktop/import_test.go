package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"netscenery.com/markx/convert"
)

func TestImportDocumentWritesMarkdownAndMX(t *testing.T) {
	app := NewApp()
	dir := t.TempDir()
	src := filepath.Join(dir, "notes.md")
	content := "# Desktop Import\n\nBody text.\n"
	if err := os.WriteFile(src, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
	docxPath := filepath.Join(dir, "notes.docx")
	if _, err := convert.Export(convert.Options{SourcePath: src, Source: []byte(content), Format: "docx", OutPath: docxPath}); err != nil {
		t.Fatal(err)
	}

	mdOut := filepath.Join(dir, "imported.md")
	imported, err := app.ImportDocument(ImportRequest{
		Path:    docxPath,
		Format:  "md",
		Backend: "builtin",
		OutPath: mdOut,
	})
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(imported.Path)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(got), "# Desktop Import") {
		t.Fatalf("imported markdown missing title:\n%s", got)
	}
	if imported.Summary.Headings < 1 {
		t.Fatalf("summary = %#v", imported.Summary)
	}

	mxOut := filepath.Join(dir, "imported.mx")
	mx, err := app.ImportDocument(ImportRequest{
		Path:    docxPath,
		Format:  "mx",
		Backend: "builtin",
		OutPath: mxOut,
	})
	if err != nil {
		t.Fatal(err)
	}
	mxBytes, err := os.ReadFile(mx.Path)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(mxBytes), "markx:sec:") {
		t.Fatalf("imported mx missing markers:\n%s", mxBytes)
	}

	backends := app.DetectImportBackends()
	if !backends.Builtin {
		t.Fatal("built-in backend should always be available")
	}
}
