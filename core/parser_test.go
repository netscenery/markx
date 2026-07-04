package core

import (
	"encoding/json"
	"testing"
)

func TestParseSimple(t *testing.T) {
	source := []byte(`# Hello

Some text.

## World

More text.
`)
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}

	if mirror.SchemaVersion != 1 {
		t.Errorf("schema_version = %d, want 1", mirror.SchemaVersion)
	}
	if mirror.Engine != "markx" {
		t.Errorf("engine = %q, want markx", mirror.Engine)
	}
	if mirror.Document.Title != "Hello" {
		t.Errorf("title = %q, want Hello", mirror.Document.Title)
	}
	if len(mirror.Sections) != 2 {
		t.Fatalf("sections = %d, want 2", len(mirror.Sections))
	}
	if mirror.Sections[0].Title != "Hello" {
		t.Errorf("sections[0].title = %q, want Hello", mirror.Sections[0].Title)
	}
	if mirror.Sections[1].Title != "World" {
		t.Errorf("sections[1].title = %q, want World", mirror.Sections[1].Title)
	}
	if mirror.Sections[1].ParentID != mirror.Sections[0].ID {
		t.Errorf("sections[1].parent_id = %q, want %q", mirror.Sections[1].ParentID, mirror.Sections[0].ID)
	}
	if mirror.Sections[0].Number != "1" {
		t.Errorf("sections[0].number = %q, want 1", mirror.Sections[0].Number)
	}
	if mirror.Sections[1].Number != "1.1" {
		t.Errorf("sections[1].number = %q, want 1.1", mirror.Sections[1].Number)
	}
}

func TestParseSectionTree(t *testing.T) {
	source := []byte(`# Root

## A

### A1

### A2

## B

### B1
`)
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}

	if len(mirror.Sections) != 6 {
		t.Fatalf("sections = %d, want 6", len(mirror.Sections))
	}

	root := mirror.Sections[0]
	a := mirror.Sections[1]
	a1 := mirror.Sections[2]
	a2 := mirror.Sections[3]
	b := mirror.Sections[4]
	b1 := mirror.Sections[5]

	if len(root.ChildIDs) != 2 {
		t.Errorf("root.child_ids = %d, want 2", len(root.ChildIDs))
	}
	if a.ParentID != root.ID {
		t.Errorf("A.parent = %q, want root", a.ParentID)
	}
	if a1.ParentID != a.ID {
		t.Errorf("A1.parent = %q, want A", a1.ParentID)
	}
	if a2.ParentID != a.ID {
		t.Errorf("A2.parent = %q, want A", a2.ParentID)
	}
	if b.ParentID != root.ID {
		t.Errorf("B.parent = %q, want root", b.ParentID)
	}
	if b1.ParentID != b.ID {
		t.Errorf("B1.parent = %q, want B", b1.ParentID)
	}

	if root.Number != "1" || a.Number != "1.1" || a1.Number != "1.1.1" || a2.Number != "1.1.2" || b.Number != "1.2" || b1.Number != "1.2.1" {
		t.Errorf("numbering wrong: %s %s %s %s %s %s", root.Number, a.Number, a1.Number, a2.Number, b.Number, b1.Number)
	}

	// prev/next chain
	if root.PrevID != "" {
		t.Errorf("root.prev should be empty")
	}
	if root.NextID != a.ID {
		t.Errorf("root.next = %q, want A", root.NextID)
	}
	if b1.NextID != "" {
		t.Errorf("b1.next should be empty")
	}
}

func TestDeterminism(t *testing.T) {
	source := []byte(`# Test

## Section A

Paragraph.

## Section B

Another paragraph.
`)
	var first []byte
	for i := 0; i < 50; i++ {
		mirror, err := Parse(source, "test.md")
		if err != nil {
			t.Fatal(err)
		}
		// Zero out the timestamp for comparison
		mirror.Document.IndexedAt = "fixed"
		data, _ := json.Marshal(mirror)
		if i == 0 {
			first = data
		} else if string(data) != string(first) {
			t.Fatalf("non-deterministic output at iteration %d", i)
		}
	}
}

func TestBlocks(t *testing.T) {
	source := []byte(`# Doc

- item 1
  - nested a
  - nested b
- item 2

> blockquote text

` + "```go\nfunc main() {}\n```" + `

---
`)
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}

	types := make(map[string]int)
	countBlockTypes(mirror.Blocks, types)

	if types["list"] != 2 {
		t.Errorf("lists = %d, want 2", types["list"])
	}
	if types["list_item"] != 4 {
		t.Errorf("list_items = %d, want 4", types["list_item"])
	}
	if types["blockquote"] != 1 {
		t.Errorf("blockquotes = %d, want 1", types["blockquote"])
	}
	if types["code_block"] != 1 {
		t.Errorf("code_blocks = %d, want 1", types["code_block"])
	}
	if types["thematic_break"] != 1 {
		t.Errorf("thematic_breaks = %d, want 1", types["thematic_break"])
	}

	// Check nesting: first list should have children
	for _, b := range mirror.Blocks {
		if b.Type == "list" && len(b.Children) > 0 {
			if b.Children[0].Type != "list_item" {
				t.Errorf("list child type = %q, want list_item", b.Children[0].Type)
			}
			return
		}
	}
	t.Error("no list with children found")
}

func TestLinks(t *testing.T) {
	source := []byte(`# Doc

## Target

Link to [target](#target).

Broken [link](#nonexistent).
`)
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}

	if len(mirror.Links) != 2 {
		t.Fatalf("links = %d, want 2", len(mirror.Links))
	}

	resolved := mirror.Links[0]
	if resolved.Target == nil {
		t.Fatal("first link should be resolved")
	}
	if resolved.Target.Kind != TargetKindSection {
		t.Errorf("target kind = %q, want section", resolved.Target.Kind)
	}

	broken := mirror.Links[1]
	if broken.Target != nil {
		t.Error("second link should be broken (nil target)")
	}
}

func TestDiagnostics(t *testing.T) {
	source := []byte(`# Doc

## Same Title

## Same Title

See section 3.2 for details.

A broken [link](#nope).
`)
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}

	codes := make(map[string]int)
	for _, d := range mirror.Diagnostics {
		codes[d.Code]++
	}

	if codes[DiagDuplicateHeading] != 2 {
		t.Errorf("duplicate_heading = %d, want 2", codes[DiagDuplicateHeading])
	}
	if codes[DiagBrokenLink] != 1 {
		t.Errorf("broken_link = %d, want 1", codes[DiagBrokenLink])
	}
	if codes[DiagHardCodedSectionNumber] != 1 {
		t.Errorf("hard_coded_section_number = %d, want 1", codes[DiagHardCodedSectionNumber])
	}
}

func TestSourceRangeAccuracy(t *testing.T) {
	source := []byte(`# Hello World

Some paragraph text here.

## Another Section

More text.
`)
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}

	for _, s := range mirror.Sections {
		if s.HeadingRange.StartByte > s.HeadingRange.EndByte {
			t.Errorf("section %q: heading start %d > end %d", s.Title, s.HeadingRange.StartByte, s.HeadingRange.EndByte)
		}
		heading := string(source[s.HeadingRange.StartByte:s.HeadingRange.EndByte])
		if len(heading) == 0 {
			t.Errorf("section %q: heading range produces empty text", s.Title)
		}
	}

	for _, b := range allBlocks(mirror.Blocks) {
		if b.Range.StartByte > b.Range.EndByte {
			t.Errorf("block %s: start %d > end %d", b.Type, b.Range.StartByte, b.Range.EndByte)
		}
	}
}

func TestNoHeadings(t *testing.T) {
	source := []byte(`Just a paragraph.

Another paragraph.
`)
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}

	if len(mirror.Sections) != 0 {
		t.Errorf("sections = %d, want 0", len(mirror.Sections))
	}
	if len(mirror.Blocks) == 0 {
		t.Error("should have blocks even without headings")
	}
}

func TestFingerprintDeterminism(t *testing.T) {
	fp1 := Fingerprint("Architecture/API", 3, 0)
	fp2 := Fingerprint("Architecture/API", 3, 0)
	if fp1 != fp2 {
		t.Errorf("fingerprints differ: %q vs %q", fp1, fp2)
	}

	fp3 := Fingerprint("Architecture/API", 3, 1)
	if fp1 == fp3 {
		t.Error("different sibling index should produce different fingerprint")
	}
}

func TestSlugify(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{"Hello World", "hello-world"},
		{"API Layer", "api-layer"},
		{"  spaces  ", "spaces"},
		{"a--b", "a-b"},
		{"123 Test", "123-test"},
		{"", ""},
	}
	for _, tt := range tests {
		got := Slugify(tt.input)
		if got != tt.want {
			t.Errorf("Slugify(%q) = %q, want %q", tt.input, got, tt.want)
		}
	}
}

func countBlockTypes(blocks []Block, counts map[string]int) {
	for _, b := range blocks {
		counts[b.Type]++
		countBlockTypes(b.Children, counts)
	}
}
