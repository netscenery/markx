package core

import (
	"bytes"
	"strings"
	"testing"
)

func TestWriteAndReadMX(t *testing.T) {
	source := []byte("# Title\n\n## Section A\n\nText.\n\n## Section B\n\nMore.\n")

	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}

	mx := WriteMX(source, mirror)

	// Should contain markers
	if !bytes.Contains(mx, []byte(mxMarkerPrefix)) {
		t.Fatal("mx output should contain markers")
	}

	// Count markers — should match section count
	markerCount := bytes.Count(mx, []byte(mxMarkerPrefix))
	if markerCount != len(mirror.Sections) {
		t.Errorf("markers = %d, want %d", markerCount, len(mirror.Sections))
	}

	// Each marker should appear before its heading
	for _, s := range mirror.Sections {
		marker := mxMarkerPrefix + s.ID + mxMarkerSuffix
		idx := bytes.Index(mx, []byte(marker))
		if idx < 0 {
			t.Errorf("marker for section %q not found", s.Title)
			continue
		}
		// Next non-empty line after marker should be the heading
		afterMarker := mx[idx+len(marker)+1:]
		firstLine := bytes.SplitN(afterMarker, []byte("\n"), 2)[0]
		if !bytes.HasPrefix(bytes.TrimSpace(firstLine), []byte("#")) {
			t.Errorf("marker for %q not followed by heading, got: %q", s.Title, firstLine)
		}
	}
}

func TestReadMXStripsMarkers(t *testing.T) {
	mx := []byte("<!-- markx:sec:sec_abc123 -->\n# Title\n\nText.\n\n<!-- markx:sec:sec_def456 -->\n## Section\n\nMore.\n")

	clean, ids := ReadMX(mx)

	if bytes.Contains(clean, []byte("markx:sec:")) {
		t.Error("clean output should not contain markers")
	}

	if len(ids) != 2 {
		t.Fatalf("embedded IDs = %d, want 2", len(ids))
	}

	// Verify the clean markdown is valid
	if !bytes.Contains(clean, []byte("# Title")) {
		t.Error("clean output should contain heading")
	}
}

func TestRoundTripMXIDs(t *testing.T) {
	source := []byte("# Doc\n\n## Alpha\n\nText.\n\n## Beta\n\nMore.\n")

	// Parse to get mirror with derived IDs
	mirror, _ := Parse(source, "test.md")
	originalIDs := make(map[string]string) // title -> ID
	for _, s := range mirror.Sections {
		originalIDs[s.Title] = s.ID
	}

	// Write to .mx
	mx := WriteMX(source, mirror)

	// Parse the .mx — should use embedded IDs
	mxMirror, err := ParseMX(mx, "test.mx")
	if err != nil {
		t.Fatal(err)
	}

	// IDs from .mx parse should match the original derived IDs
	for _, s := range mxMirror.Sections {
		expectedID, ok := originalIDs[s.Title]
		if !ok {
			continue
		}
		if s.ID != expectedID {
			t.Errorf("section %q: ID = %q, want %q", s.Title, s.ID, expectedID)
		}
	}
}

func TestStripMXToCleanMD(t *testing.T) {
	mx := []byte("<!-- markx:sec:sec_abc -->\n# Title\n\nParagraph.\n")
	expected := "# Title\n\nParagraph.\n"

	clean := StripMXMarkers(mx)
	if string(clean) != expected {
		t.Errorf("strip result = %q, want %q", clean, expected)
	}
}

func TestIsMXFile(t *testing.T) {
	mx := []byte("<!-- markx:sec:sec_abc -->\n# Title\n")
	md := []byte("# Title\n\nText.\n")

	if !IsMXFile(mx) {
		t.Error("should detect .mx markers")
	}
	if IsMXFile(md) {
		t.Error("should not detect markers in plain .md")
	}
}

func TestMXFilePath(t *testing.T) {
	if MXFilePath("design.md") != "design.mx" {
		t.Errorf("md->mx: got %q", MXFilePath("design.md"))
	}
	if MXFilePath("design.mx") != "design.md" {
		t.Errorf("mx->md: got %q", MXFilePath("design.mx"))
	}
}

func TestMXPreservesContent(t *testing.T) {
	source := []byte("# Hello\n\nSome **bold** and *italic* text.\n\n## World\n\n- item 1\n- item 2\n")

	mirror, _ := Parse(source, "test.md")
	mx := WriteMX(source, mirror)
	clean := StripMXMarkers(mx)

	if !bytes.Equal(clean, source) {
		t.Errorf("round-trip content mismatch:\ngot:  %q\nwant: %q", clean, source)
	}
}

func TestMXParseIntegration(t *testing.T) {
	// Simulate: parse .md → write .mx → rename heading in .mx → parse .mx
	// The embedded IDs should survive the heading rename
	source := []byte("# Doc\n\n## Original Name\n\nContent.\n")

	mirror, _ := Parse(source, "test.md")
	origID := mirror.Sections[1].ID

	mx := WriteMX(source, mirror)

	// Rename heading in the .mx content
	modified := strings.Replace(string(mx), "## Original Name", "## New Name", 1)

	mxMirror, err := ParseMX([]byte(modified), "test.mx")
	if err != nil {
		t.Fatal(err)
	}

	// The renamed section should still have the original ID from the marker
	if mxMirror.Sections[1].ID != origID {
		t.Errorf("after rename: ID = %q, want %q (embedded ID should be preserved)", mxMirror.Sections[1].ID, origID)
	}
}
