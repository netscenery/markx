package core

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRenameHeadingBreaksIntraFileAnchor(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "design.md")
	source := []byte("# Design\n\n## Architecture\n\nSee [details](#architecture).\n")
	if err := os.WriteFile(path, source, 0o644); err != nil {
		t.Fatal(err)
	}
	original, err := Parse(source, path)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := sectionIDByTitle(t, original, "Architecture")
	draft, err := ApplyEdits(source, path, []EditOperation{
		{Type: EditRenameSection, SectionID: sectionID, Title: "System Architecture"},
	})
	if err != nil {
		t.Fatal(err)
	}

	report, err := CheckPostEditLinks(PostEditLinkInput{
		Path:           path,
		OriginalSource: source,
		EditedSource:   draft.Source,
		OriginalMirror: original,
		EditedMirror:   draft.Mirror,
		WorkspaceRoot:  dir,
	})
	if err != nil {
		t.Fatal(err)
	}
	if report.Introduced == 0 || report.Broken == 0 {
		t.Fatalf("rename should introduce a broken intra-file anchor: %+v", report)
	}
	if !hasFinding(report, DiagBrokenLink, "#architecture") && !hasFindingMessage(report, "#architecture") {
		t.Fatalf("missing broken #architecture finding: %+v", report.Diagnostics)
	}
}

func TestDeleteHeadingBreaksIntraFileAnchor(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "design.md")
	source := []byte("# Design\n\nSee [details](#architecture).\n\n## Architecture\n\nBody.\n")
	if err := os.WriteFile(path, source, 0o644); err != nil {
		t.Fatal(err)
	}
	original, err := Parse(source, path)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := sectionIDByTitle(t, original, "Architecture")
	draft, err := ApplyEdits(source, path, []EditOperation{
		{Type: EditDeleteSection, SectionID: sectionID},
	})
	if err != nil {
		t.Fatal(err)
	}

	report, err := CheckPostEditLinks(PostEditLinkInput{
		Path:           path,
		OriginalSource: source,
		EditedSource:   draft.Source,
		OriginalMirror: original,
		EditedMirror:   draft.Mirror,
		WorkspaceRoot:  dir,
	})
	if err != nil {
		t.Fatal(err)
	}
	if report.Introduced == 0 {
		t.Fatalf("delete should introduce a broken intra-file anchor: %+v", report)
	}
}

func TestRenameHeadingBreaksCrossFileAnchor(t *testing.T) {
	dir := t.TempDir()
	designPath := filepath.Join(dir, "design.md")
	notesPath := filepath.Join(dir, "notes.md")
	design := []byte("# Design\n\n## Architecture\n\nBody.\n")
	notes := []byte("# Notes\n\nSee [arch](design.md#architecture).\n")
	if err := os.WriteFile(designPath, design, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(notesPath, notes, 0o644); err != nil {
		t.Fatal(err)
	}

	original, err := Parse(design, designPath)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := sectionIDByTitle(t, original, "Architecture")
	draft, err := ApplyEdits(design, designPath, []EditOperation{
		{Type: EditRenameSection, SectionID: sectionID, Title: "System Architecture"},
	})
	if err != nil {
		t.Fatal(err)
	}

	report, err := CheckPostEditLinks(PostEditLinkInput{
		Path:           designPath,
		OriginalSource: design,
		EditedSource:   draft.Source,
		OriginalMirror: original,
		EditedMirror:   draft.Mirror,
		WorkspaceRoot:  dir,
	})
	if err != nil {
		t.Fatal(err)
	}
	if report.Introduced == 0 {
		t.Fatalf("rename should break the incoming cross-file anchor: %+v", report)
	}
	found := false
	for _, d := range report.Diagnostics {
		if d.Code == DiagBrokenCrossFileLink && strings.Contains(d.Path, "notes.md") && strings.Contains(d.Href, "design.md#architecture") {
			found = true
		}
	}
	if !found {
		t.Fatalf("missing cross-file finding in notes.md: %+v", report.Diagnostics)
	}
}

func TestDeleteHeadingBreaksCrossFileWikiAnchor(t *testing.T) {
	dir := t.TempDir()
	designPath := filepath.Join(dir, "design.md")
	notesPath := filepath.Join(dir, "notes.md")
	design := []byte("# Design\n\n## Architecture\n\nBody.\n")
	notes := []byte("# Notes\n\nSee [[design#Architecture]].\n")
	if err := os.WriteFile(designPath, design, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(notesPath, notes, 0o644); err != nil {
		t.Fatal(err)
	}

	original, err := Parse(design, designPath)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := sectionIDByTitle(t, original, "Architecture")
	draft, err := ApplyEdits(design, designPath, []EditOperation{
		{Type: EditDeleteSection, SectionID: sectionID},
	})
	if err != nil {
		t.Fatal(err)
	}

	report, err := CheckPostEditLinks(PostEditLinkInput{
		Path:           designPath,
		OriginalSource: design,
		EditedSource:   draft.Source,
		OriginalMirror: original,
		EditedMirror:   draft.Mirror,
		WorkspaceRoot:  dir,
	})
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, d := range report.Diagnostics {
		if d.Code == DiagBrokenCrossFileLink && strings.Contains(d.Href, "[[design#Architecture]]") {
			found = true
		}
	}
	if !found {
		t.Fatalf("missing broken wiki anchor after delete: %+v", report.Diagnostics)
	}
}

func TestUnrelatedFilesAreNotReported(t *testing.T) {
	dir := t.TempDir()
	designPath := filepath.Join(dir, "design.md")
	otherPath := filepath.Join(dir, "other.md")
	design := []byte("# Design\n\n## Architecture\n\nBody.\n")
	other := []byte("# Other\n\nNo links here.\n")
	if err := os.WriteFile(designPath, design, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(otherPath, other, 0o644); err != nil {
		t.Fatal(err)
	}
	original, err := Parse(design, designPath)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := sectionIDByTitle(t, original, "Architecture")
	draft, err := ApplyEdits(design, designPath, []EditOperation{
		{Type: EditRenameSection, SectionID: sectionID, Title: "System Architecture"},
	})
	if err != nil {
		t.Fatal(err)
	}
	report, err := CheckPostEditLinks(PostEditLinkInput{
		Path:           designPath,
		OriginalSource: design,
		EditedSource:   draft.Source,
		OriginalMirror: original,
		EditedMirror:   draft.Mirror,
		WorkspaceRoot:  dir,
	})
	if err != nil {
		t.Fatal(err)
	}
	if report.Broken != 0 {
		t.Fatalf("unrelated files should not produce findings: %+v", report)
	}
}

func hasFinding(report PostEditLinkReport, code, href string) bool {
	for _, d := range report.Diagnostics {
		if d.Code == code && d.Href == href {
			return true
		}
	}
	return false
}

func hasFindingMessage(report PostEditLinkReport, needle string) bool {
	for _, d := range report.Diagnostics {
		if strings.Contains(d.Message, needle) || strings.Contains(d.Href, needle) {
			return true
		}
	}
	return false
}
