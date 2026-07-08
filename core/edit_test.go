package core

import (
	"bytes"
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
