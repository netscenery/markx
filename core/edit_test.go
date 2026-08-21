package core

import (
	"bytes"
	"regexp"
	"strings"
	"testing"
)

func TestEditRenameSectionDraftPromote(t *testing.T) {
	source := []byte("# Doc\n\n## Old Name\n\nKeep this paragraph.\n")
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}

	sectionID := sectionIDByTitle(t, mirror, "Old Name")
	draft, err := ApplyEdits(source, "test.md", []EditOperation{
		{Type: EditRenameSection, SectionID: sectionID, Title: "New Name"},
	})
	if err != nil {
		t.Fatal(err)
	}

	if !bytes.Contains(draft.Source, []byte("## New Name\n")) {
		t.Fatalf("renamed heading missing:\n%s", draft.Source)
	}
	if !bytes.Contains(draft.Source, []byte("Keep this paragraph.")) {
		t.Fatalf("body content was not preserved:\n%s", draft.Source)
	}
	if promoted := PromoteDraft(draft); !bytes.Equal(promoted, draft.Source) {
		t.Fatal("promoted source should equal draft source")
	}
	if draft.Diff.Summary.SectionsChanged == 0 {
		t.Fatal("rename should produce a section diff")
	}
	if got := sectionIDByTitle(t, draft.Mirror, "New Name"); got != sectionID {
		t.Fatalf("renamed section ID = %q, want stable ID %q", got, sectionID)
	}
}

func TestEditInsertAndDeleteSection(t *testing.T) {
	source := []byte("# Doc\n\n## A\n\nA text.\n")
	mirror, _ := Parse(source, "test.md")
	afterID := sectionIDByTitle(t, mirror, "A")

	draft, err := ApplyEdits(source, "test.md", []EditOperation{
		{Type: EditInsertSection, AfterSectionID: afterID, Title: "B", Content: "B text."},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(draft.Markdown, "## B\n\nB text.") {
		t.Fatalf("inserted section missing:\n%s", draft.Markdown)
	}

	deleteID := sectionIDByTitle(t, draft.Mirror, "B")
	deleted, err := ApplyEdits(draft.Source, "test.md", []EditOperation{
		{Type: EditDeleteSection, SectionID: deleteID},
	})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(deleted.Markdown, "## B") {
		t.Fatalf("deleted section still present:\n%s", deleted.Markdown)
	}
	if !strings.Contains(deleted.Markdown, "## A") {
		t.Fatalf("unrelated section was removed:\n%s", deleted.Markdown)
	}
}

func TestEditMoveSectionAdjustsHeadingLevel(t *testing.T) {
	source := []byte("# Doc\n\n## A\n\nA text.\n\n## B\n\n### B1\n\nB1 text.\n")
	mirror, _ := Parse(source, "test.md")
	aID := sectionIDByTitle(t, mirror, "A")
	bID := sectionIDByTitle(t, mirror, "B")
	b1ID := sectionIDByTitle(t, mirror, "B1")

	draft, err := ApplyEdits(source, "test.md", []EditOperation{
		{Type: EditMoveSection, SectionID: bID, ParentID: aID},
	})
	if err != nil {
		t.Fatal(err)
	}

	if !strings.Contains(draft.Markdown, "### B\n\n#### B1") {
		t.Fatalf("moved section did not adjust nested heading levels:\n%s", draft.Markdown)
	}
	if got := sectionIDByTitle(t, draft.Mirror, "B"); got != bID {
		t.Fatalf("moved section ID = %q, want %q", got, bID)
	}
	if got := sectionIDByTitle(t, draft.Mirror, "B1"); got != b1ID {
		t.Fatalf("moved child section ID = %q, want %q", got, b1ID)
	}
}

func TestEditBlockReplaceInsertDelete(t *testing.T) {
	source := []byte("# Doc\n\n## A\n\nFirst paragraph.\n\nSecond paragraph.\n")
	mirror, _ := Parse(source, "test.md")
	sectionID := sectionIDByTitle(t, mirror, "A")
	firstBlock := firstParagraphBlock(t, mirror)

	replaced, err := ApplyEdits(source, "test.md", []EditOperation{
		{Type: EditReplaceBlock, BlockID: firstBlock.ID, Content: "Replacement paragraph."},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(replaced.Markdown, "Replacement paragraph.") {
		t.Fatalf("replacement missing:\n%s", replaced.Markdown)
	}
	if strings.Contains(replaced.Markdown, "First paragraph.") {
		t.Fatalf("old block still present:\n%s", replaced.Markdown)
	}

	inserted, err := ApplyEdits(replaced.Source, "test.md", []EditOperation{
		{Type: EditInsertBlock, SectionID: sectionID, Content: "Inserted paragraph."},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(inserted.Markdown, "Inserted paragraph.") {
		t.Fatalf("inserted block missing:\n%s", inserted.Markdown)
	}

	insertedBlock := blockContaining(t, inserted.Mirror, "Inserted paragraph.", inserted.Source)
	deleted, err := ApplyEdits(inserted.Source, "test.md", []EditOperation{
		{Type: EditDeleteBlock, BlockID: insertedBlock.ID},
	})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(deleted.Markdown, "Inserted paragraph.") {
		t.Fatalf("deleted block still present:\n%s", deleted.Markdown)
	}
}

func TestEditReplaceSectionContentPreservesChildren(t *testing.T) {
	source := []byte("# Doc\n\n## Parent\n\nOld parent body.\n\n### Child\n\nChild body.\n")
	mirror, _ := Parse(source, "test.md")
	parentID := sectionIDByTitle(t, mirror, "Parent")
	childID := sectionIDByTitle(t, mirror, "Child")

	draft, err := ApplyEdits(source, "test.md", []EditOperation{
		{Type: EditReplaceSectionContent, SectionID: parentID, Content: "New parent body."},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(draft.Markdown, "New parent body.") {
		t.Fatalf("new parent body missing:\n%s", draft.Markdown)
	}
	if strings.Contains(draft.Markdown, "Old parent body.") {
		t.Fatalf("old parent body still present:\n%s", draft.Markdown)
	}
	if !strings.Contains(draft.Markdown, "### Child\n\nChild body.") {
		t.Fatalf("child section was not preserved:\n%s", draft.Markdown)
	}
	if got := sectionIDByTitle(t, draft.Mirror, "Child"); got != childID {
		t.Fatalf("child section ID = %q, want %q", got, childID)
	}
}

func TestEditPreservesSurroundingFormatting(t *testing.T) {
	source := []byte("# Doc\n\n## A\n\n  indented line  \n\n## B\n\nTrailing text.\n")
	mirror, _ := Parse(source, "test.md")
	bID := sectionIDByTitle(t, mirror, "B")

	draft, err := ApplyEdits(source, "test.md", []EditOperation{
		{Type: EditRenameSection, SectionID: bID, Title: "Renamed B"},
	})
	if err != nil {
		t.Fatal(err)
	}

	if !strings.Contains(draft.Markdown, "  indented line  \n") {
		t.Fatalf("surrounding whitespace was not preserved:\n%s", draft.Markdown)
	}
	if !strings.Contains(draft.Markdown, "Trailing text.\n") {
		t.Fatalf("trailing content was not preserved:\n%s", draft.Markdown)
	}
}

// Every splice below lands on a section boundary. A content range that ended at
// the next heading's TEXT (instead of the start of its line) used to swallow
// that heading's "###" marker, leaving an empty "## " heading and demoting the
// following section to a paragraph — silent structural data loss.
func TestEditBoundaryOpsPreserveFollowingHeading(t *testing.T) {
	const source = "# Doc\n\n## First\n\nFirst body.\n\n### Leaf\n\nLeaf body.\n\n## Second\n\nSecond body.\n"

	cases := []struct {
		name       string
		op         func(mirror *MirrorJSON) EditOperation
		wantAbsent []string
		wantIn     []string
	}{
		{
			name: "insert after section",
			op: func(m *MirrorJSON) EditOperation {
				return EditOperation{Type: EditInsertSection, AfterSectionID: sectionIDByTitle(t, m, "First"), Title: "Inserted", Content: "New body.", Level: 2}
			},
			wantIn: []string{"## Inserted\n\nNew body.\n", "## Second\n\nSecond body.\n"},
		},
		{
			name: "delete leaf followed by sibling",
			op: func(m *MirrorJSON) EditOperation {
				return EditOperation{Type: EditDeleteSection, SectionID: sectionIDByTitle(t, m, "Leaf")}
			},
			wantAbsent: []string{"Leaf body."},
			wantIn:     []string{"## Second\n\nSecond body.\n"},
		},
		{
			name: "replace content of section followed by child",
			op: func(m *MirrorJSON) EditOperation {
				return EditOperation{Type: EditReplaceSectionContent, SectionID: sectionIDByTitle(t, m, "First"), Content: "Replaced body."}
			},
			wantAbsent: []string{"First body."},
			wantIn:     []string{"## First\n\nReplaced body.\n\n### Leaf\n\nLeaf body.\n"},
		},
		{
			name: "move section before a sibling",
			op: func(m *MirrorJSON) EditOperation {
				return EditOperation{Type: EditMoveSection, SectionID: sectionIDByTitle(t, m, "Second"), ParentID: sectionIDByTitle(t, m, "First"), Level: 3}
			},
			wantIn: []string{"### Second\n\nSecond body.\n"},
		},
		{
			name: "insert block at the end of a section",
			op: func(m *MirrorJSON) EditOperation {
				return EditOperation{Type: EditInsertBlock, SectionID: sectionIDByTitle(t, m, "Leaf"), Content: "Appended paragraph."}
			},
			wantIn: []string{"Appended paragraph.\n", "## Second\n\nSecond body.\n"},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			mirror, err := Parse([]byte(source), "test.md")
			if err != nil {
				t.Fatal(err)
			}
			draft, err := ApplyEdits([]byte(source), "test.md", []EditOperation{tc.op(mirror)})
			if err != nil {
				t.Fatal(err)
			}
			if strings.Contains(draft.Markdown, "## \n") || strings.HasSuffix(draft.Markdown, "## ") {
				t.Fatalf("edit produced an empty heading:\n%s", draft.Markdown)
			}
			for _, want := range tc.wantIn {
				if !strings.Contains(draft.Markdown, want) {
					t.Fatalf("missing %q in:\n%s", want, draft.Markdown)
				}
			}
			for _, absent := range tc.wantAbsent {
				if strings.Contains(draft.Markdown, absent) {
					t.Fatalf("unexpected %q in:\n%s", absent, draft.Markdown)
				}
			}
			// Structure, not only text: every surviving heading must still parse
			// as a section with a non-empty title.
			for _, s := range draft.Mirror.Sections {
				if strings.TrimSpace(s.Title) == "" {
					t.Fatalf("section %s has an empty title, heading marker was consumed:\n%s", s.ID, draft.Markdown)
				}
			}
		})
	}
}

// A section's content range must end on a line boundary, so that slicing it
// never reveals — or splits — the next heading's "###" marker.
func TestSectionContentRangeStopsBeforeNextHeadingLine(t *testing.T) {
	source := []byte("# Doc\n\n## A\n\nA body.\n\n### A1\n\nA1 body.\n\n## B\n\nB body.\n")
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}
	partialHeading := regexp.MustCompile(`(?:^|\n)[ \t]{0,3}#{1,6}[ \t]*$`)
	for i := range mirror.Sections {
		s := &mirror.Sections[i]
		end := s.ContentRange.EndByte
		if end != len(source) && source[end-1] != '\n' {
			t.Fatalf("section %q content range ends mid-line at byte %d", s.Title, end)
		}
		if content := string(source[s.ContentRange.StartByte:end]); partialHeading.MatchString(content) {
			t.Fatalf("section %q content range ends inside a heading marker: %q", s.Title, content)
		}

		start, ownEnd := SectionSpan(source, mirror, s, false)
		own := string(source[start:ownEnd])
		if !strings.HasPrefix(strings.TrimLeft(own, " \t"), "#") {
			t.Fatalf("section %q span does not start at its heading marker: %q", s.Title, own)
		}
		for _, line := range strings.Split(own, "\n")[1:] {
			if strings.HasPrefix(strings.TrimLeft(line, " \t"), "#") {
				t.Fatalf("section %q own span leaks a following heading line %q: %q", s.Title, line, own)
			}
		}
	}
}

// Block splices must not accumulate blank lines: a replaced block keeps the
// terminator already in the source, and a deleted block takes the blank line it
// would otherwise leave behind.
func TestEditBlockOpsKeepSingleSeparator(t *testing.T) {
	source := []byte("# Doc\n\nIntro paragraph.\n\nSecond paragraph.\n\n## Next\n\nTail.\n")
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}
	target := blockContaining(t, mirror, "Second paragraph.", source)

	replaced, err := ApplyEdits(source, "test.md", []EditOperation{
		{Type: EditReplaceBlock, BlockID: target.ID, Content: "Rewritten paragraph."},
	})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(replaced.Markdown, "\n\n\n") {
		t.Fatalf("block.replace introduced a blank-line run:\n%q", replaced.Markdown)
	}
	if !strings.Contains(replaced.Markdown, "Rewritten paragraph.\n\n## Next") {
		t.Fatalf("block.replace lost the separator before the next heading:\n%q", replaced.Markdown)
	}

	deleted, err := ApplyEdits(source, "test.md", []EditOperation{
		{Type: EditDeleteBlock, BlockID: target.ID},
	})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(deleted.Markdown, "\n\n\n") {
		t.Fatalf("block.delete left a blank-line run:\n%q", deleted.Markdown)
	}
	if !strings.Contains(deleted.Markdown, "Intro paragraph.\n\n## Next") {
		t.Fatalf("block.delete did not close the gap:\n%q", deleted.Markdown)
	}
}

func sectionIDByTitle(t *testing.T, mirror *MirrorJSON, title string) string {
	t.Helper()
	for _, s := range mirror.Sections {
		if s.Title == title {
			return s.ID
		}
	}
	t.Fatalf("section %q not found", title)
	return ""
}

func firstParagraphBlock(t *testing.T, mirror *MirrorJSON) Block {
	t.Helper()
	for _, b := range allBlocks(mirror.Blocks) {
		if b.Type == "paragraph" {
			return b
		}
	}
	t.Fatal("paragraph block not found")
	return Block{}
}

func blockContaining(t *testing.T, mirror *MirrorJSON, text string, source []byte) Block {
	t.Helper()
	for _, b := range allBlocks(mirror.Blocks) {
		if b.Range.StartByte <= b.Range.EndByte && strings.Contains(string(source[b.Range.StartByte:b.Range.EndByte]), text) {
			return b
		}
	}
	t.Fatalf("block containing %q not found", text)
	return Block{}
}
