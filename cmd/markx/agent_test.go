package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"netscenery.com/markx/core"
)

const agentSampleDoc = `# Design Document

Intro paragraph.

## Architecture

The system uses a layered architecture.

### API Layer

The API layer handles HTTP requests.

See the [data layer](#data-layer) for persistence details.

### Data Layer

The data layer manages storage.

## Implementation

As described in section 2.1, the API layer follows REST conventions.
`

func writeTempDoc(t *testing.T, name, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func readForTest(t *testing.T, path, title string) agentRead {
	t.Helper()
	source, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	mirror, text, err := parseAgentDocument(source, path)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := ""
	if title != "" {
		for i := range mirror.Sections {
			if mirror.Sections[i].Title == title {
				sectionID = mirror.Sections[i].ID
				break
			}
		}
		if sectionID == "" {
			t.Fatalf("section %q not found", title)
		}
	}
	out, err := agentReadFrom(mirror, text, sectionID)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// A section read must be valid Markdown on its own: the heading marker belongs to
// the slice, and the slice stops before the next heading's line.
func TestAgentReadSectionKeepsHeadingAndStopsAtChild(t *testing.T) {
	path := writeTempDoc(t, "doc.md", agentSampleDoc)

	parent := readForTest(t, path, "Architecture")
	if want := "## Architecture\n\nThe system uses a layered architecture."; parent.Markdown != want {
		t.Fatalf("parent section markdown = %q, want %q", parent.Markdown, want)
	}

	leaf := readForTest(t, path, "API Layer")
	if !strings.HasPrefix(leaf.Markdown, "### API Layer\n") {
		t.Fatalf("leaf section lost its heading marker: %q", leaf.Markdown)
	}
	if strings.Contains(leaf.Markdown, "Data Layer") || strings.HasSuffix(leaf.Markdown, "#") {
		t.Fatalf("leaf section leaked the next heading: %q", leaf.Markdown)
	}
	if !strings.HasSuffix(leaf.Markdown, "for persistence details.") {
		t.Fatalf("leaf section body was truncated: %q", leaf.Markdown)
	}
}

// .mx byte ranges address the marker-stripped text, so a read must slice that
// text — slicing the raw file shifts every offset by the markers before it.
func TestAgentReadMXUsesStrippedCoordinates(t *testing.T) {
	mxPath := writeTempDoc(t, "doc.mx", agentSampleDoc)
	source, err := os.ReadFile(mxPath)
	if err != nil {
		t.Fatal(err)
	}
	mirror, err := core.Parse(source, mxPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(mxPath, core.WriteMX(source, mirror), 0o644); err != nil {
		t.Fatal(err)
	}

	got := readForTest(t, mxPath, "Architecture")
	if want := "## Architecture\n\nThe system uses a layered architecture."; got.Markdown != want {
		t.Fatalf("mx section markdown = %q, want %q", got.Markdown, want)
	}
	if strings.Contains(got.Markdown, "markx:sec") {
		t.Fatalf("mx section markdown leaked an id marker: %q", got.Markdown)
	}
	if got.Section == nil || !strings.HasPrefix(got.Section.ID, "sec_") {
		t.Fatalf("mx read did not report the embedded section id: %+v", got.Section)
	}

	whole := readForTest(t, mxPath, "")
	if strings.Contains(whole.Markdown, "markx:sec") {
		t.Fatalf("whole-file mx read kept the markers: %q", whole.Markdown)
	}
}

// block.* operations need block ids, and a read is the only place they surface.
func TestAgentReadListsBlockIDs(t *testing.T) {
	path := writeTempDoc(t, "doc.md", agentSampleDoc)
	got := readForTest(t, path, "API Layer")
	if len(got.Blocks) < 3 {
		t.Fatalf("expected heading + two paragraphs, got %+v", got.Blocks)
	}
	for _, block := range got.Blocks {
		if !strings.HasPrefix(block.ID, "blk_") {
			t.Fatalf("block id %q is not addressable", block.ID)
		}
		if block.Type == "" || block.StartLine == 0 {
			t.Fatalf("block %+v is missing metadata", block)
		}
	}
	if got.Blocks[0].Preview != "API Layer" {
		t.Fatalf("first block preview = %q, want the heading text", got.Blocks[0].Preview)
	}
}

func TestAgentReadUnknownSectionFails(t *testing.T) {
	path := writeTempDoc(t, "doc.md", agentSampleDoc)
	source, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	mirror, text, err := parseAgentDocument(source, path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := agentReadFrom(mirror, text, "sec_missing"); err == nil {
		t.Fatal("reading an unknown section id must fail")
	}
}

// --emit-source hands the caller the exact bytes to publish and must never touch
// the file itself: the dsh plugin performs the write through its own filesystem
// seam so the harness's sandbox and staleness rules still apply.
func TestAgentEditEmitsSourceWithoutWriting(t *testing.T) {
	path := writeTempDoc(t, "doc.md", agentSampleDoc)
	source, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	mirror, _, err := parseAgentDocument(source, path)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := ""
	for i := range mirror.Sections {
		if mirror.Sections[i].Title == "Architecture" {
			sectionID = mirror.Sections[i].ID
		}
	}

	agentWrite = false
	agentEmitSource = true
	t.Cleanup(func() { agentEmitSource = false })

	ops := `[{"type":"section.rename","section_id":"` + sectionID + `","title":"System Architecture"}]`
	out, err := agentEditFrom(source, path, strings.NewReader(ops))
	if err != nil {
		t.Fatal(err)
	}
	if out.Written {
		t.Fatal("edit reported a write although --write was not set")
	}
	if !strings.Contains(out.Source, "## System Architecture\n") {
		t.Fatalf("emitted source missing the rename:\n%s", out.Source)
	}
	after, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(after) != agentSampleDoc {
		t.Fatalf("the file was modified even though --write was absent:\n%s", after)
	}
}

// The boundary regression the plugin exposed: an insert after a section used to
// consume the following heading's marker.
func TestAgentEditInsertKeepsFollowingSection(t *testing.T) {
	path := writeTempDoc(t, "doc.md", agentSampleDoc)
	source, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	mirror, _, err := parseAgentDocument(source, path)
	if err != nil {
		t.Fatal(err)
	}
	afterID := ""
	for i := range mirror.Sections {
		if mirror.Sections[i].Title == "Architecture" {
			afterID = mirror.Sections[i].ID
		}
	}

	agentWrite = false
	agentEmitSource = true
	t.Cleanup(func() { agentEmitSource = false })

	ops := `[{"type":"section.insert","after_section_id":"` + afterID + `","title":"Testing","content":"We test everything.","level":2}]`
	out, err := agentEditFrom(source, path, strings.NewReader(ops))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out.Source, "## Testing\n\nWe test everything.\n") {
		t.Fatalf("inserted section missing:\n%s", out.Source)
	}
	if !strings.Contains(out.Source, "## Implementation\n") {
		t.Fatalf("following heading was damaged:\n%s", out.Source)
	}
	for _, section := range out.Sections {
		if strings.TrimSpace(section.Title) == "" {
			t.Fatalf("edit produced an untitled section %s:\n%s", section.ID, out.Source)
		}
	}
}

// .mx edits keep the embedded ids of untouched sections and embed a fresh id for
// an inserted one.
func TestAgentEditMXPreservesEmbeddedIDs(t *testing.T) {
	mxPath := writeTempDoc(t, "doc.mx", agentSampleDoc)
	plain, err := os.ReadFile(mxPath)
	if err != nil {
		t.Fatal(err)
	}
	plainMirror, err := core.Parse(plain, mxPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(mxPath, core.WriteMX(plain, plainMirror), 0o644); err != nil {
		t.Fatal(err)
	}
	source, err := os.ReadFile(mxPath)
	if err != nil {
		t.Fatal(err)
	}
	mirror, _, err := parseAgentDocument(source, mxPath)
	if err != nil {
		t.Fatal(err)
	}
	before := map[string]string{}
	afterID := ""
	for i := range mirror.Sections {
		before[mirror.Sections[i].Title] = mirror.Sections[i].ID
		if mirror.Sections[i].Title == "Architecture" {
			afterID = mirror.Sections[i].ID
		}
	}

	agentWrite = false
	agentEmitSource = true
	t.Cleanup(func() { agentEmitSource = false })

	ops := `[{"type":"section.insert","after_section_id":"` + afterID + `","title":"Testing","content":"We test everything.","level":2}]`
	out, err := agentEditFrom(source, mxPath, strings.NewReader(ops))
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]string{}
	for _, section := range out.Sections {
		got[section.Title] = section.ID
	}
	for title, id := range before {
		if got[title] != id {
			t.Fatalf("section %q id changed from %s to %s", title, id, got[title])
		}
	}
	if got["Testing"] == "" {
		t.Fatalf("inserted section missing from the outline: %+v", out.Sections)
	}
	if !strings.Contains(out.Source, "<!-- markx:sec:"+got["Testing"]+" -->\n## Testing") {
		t.Fatalf("inserted section did not receive an embedded marker:\n%s", out.Source)
	}
	if !strings.Contains(out.Source, "<!-- markx:sec:"+before["Implementation"]+" -->\n## Implementation") {
		t.Fatalf("existing marker was not preserved:\n%s", out.Source)
	}
}

func TestAgentEditReportsBrokenAnchorAfterRename(t *testing.T) {
	path := writeTempDoc(t, "doc.md", agentSampleDoc)
	source, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	mirror, _, err := parseAgentDocument(source, path)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := ""
	for i := range mirror.Sections {
		if mirror.Sections[i].Title == "Data Layer" {
			sectionID = mirror.Sections[i].ID
		}
	}

	agentWrite = false
	agentEmitSource = true
	agentWorkspace = filepath.Dir(path)
	t.Cleanup(func() {
		agentEmitSource = false
		agentWorkspace = ""
	})

	ops := `[{"type":"section.rename","section_id":"` + sectionID + `","title":"Storage Layer"}]`
	out, err := agentEditFrom(source, path, strings.NewReader(ops))
	if err != nil {
		t.Fatal(err)
	}
	if out.LinkCheck.Introduced == 0 || out.LinkCheck.Broken == 0 {
		t.Fatalf("rename should report a broken heading anchor: %+v diagnostics=%+v", out.LinkCheck, out.Diagnostics)
	}
	found := false
	for _, d := range out.Diagnostics {
		if d.Code == core.DiagBrokenLink && strings.Contains(d.Message, "#data-layer") {
			found = true
		}
	}
	if !found {
		t.Fatalf("edit result missing the broken #data-layer diagnostic: %+v", out.Diagnostics)
	}
}

func TestAgentEditReportsBrokenCrossFileAnchor(t *testing.T) {
	dir := t.TempDir()
	designPath := filepath.Join(dir, "design.md")
	notesPath := filepath.Join(dir, "notes.md")
	design := []byte("# Design\n\n## Architecture\n\nBody.\n")
	if err := os.WriteFile(designPath, design, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(notesPath, []byte("# Notes\n\nSee [arch](design.md#architecture).\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	mirror, _, err := parseAgentDocument(design, designPath)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := ""
	for i := range mirror.Sections {
		if mirror.Sections[i].Title == "Architecture" {
			sectionID = mirror.Sections[i].ID
		}
	}

	agentWrite = false
	agentEmitSource = true
	agentWorkspace = dir
	t.Cleanup(func() {
		agentEmitSource = false
		agentWorkspace = ""
	})

	ops := `[{"type":"section.rename","section_id":"` + sectionID + `","title":"System Architecture"}]`
	out, err := agentEditFrom(design, designPath, strings.NewReader(ops))
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, d := range out.Diagnostics {
		if d.Code == core.DiagBrokenCrossFileLink && strings.Contains(d.Path, "notes.md") {
			found = true
		}
	}
	if !found {
		t.Fatalf("edit result missing the cross-file diagnostic: %+v check=%+v", out.Diagnostics, out.LinkCheck)
	}
}

func TestAgentEditReportsBrokenAnchorAfterDelete(t *testing.T) {
	doc := "# Design Document\n\nSee the [data layer](#data-layer) for persistence details.\n\n## Data Layer\n\nThe data layer manages storage.\n"
	path := writeTempDoc(t, "doc.md", doc)
	source, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	mirror, _, err := parseAgentDocument(source, path)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := ""
	for i := range mirror.Sections {
		if mirror.Sections[i].Title == "Data Layer" {
			sectionID = mirror.Sections[i].ID
		}
	}

	agentWrite = false
	agentEmitSource = true
	agentWorkspace = filepath.Dir(path)
	t.Cleanup(func() {
		agentEmitSource = false
		agentWorkspace = ""
	})

	ops := `[{"type":"section.delete","section_id":"` + sectionID + `"}]`
	out, err := agentEditFrom(source, path, strings.NewReader(ops))
	if err != nil {
		t.Fatal(err)
	}
	if out.LinkCheck.Introduced == 0 {
		t.Fatalf("delete should report a broken heading anchor: %+v diagnostics=%+v", out.LinkCheck, out.Diagnostics)
	}
}
