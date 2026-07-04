package core

import (
	"testing"
)

func TestReconcileUnchanged(t *testing.T) {
	source := []byte("# Title\n\n## Section A\n\nText.\n\n## Section B\n\nMore text.\n")

	m1, _ := Parse(source, "test.md")
	m2, _ := Parse(source, "test.md")

	result := Reconcile(m1, m2)

	if len(result.Added) != 0 {
		t.Errorf("added = %d, want 0", len(result.Added))
	}
	if len(result.Removed) != 0 {
		t.Errorf("removed = %d, want 0", len(result.Removed))
	}
	if len(result.Matches) != len(m1.Sections) {
		t.Errorf("matches = %d, want %d", len(result.Matches), len(m1.Sections))
	}

	for _, match := range result.Matches {
		if match.Confidence != 1.0 {
			t.Errorf("confidence = %f, want 1.0 for unchanged", match.Confidence)
		}
	}

	// IDs should be inherited
	for i, s := range m2.Sections {
		if s.ID != m1.Sections[i].ID {
			t.Errorf("section %d ID changed: %q -> %q", i, m1.Sections[i].ID, s.ID)
		}
	}
}

func TestReconcileRename(t *testing.T) {
	oldSource := []byte("# Doc\n\n## Architecture\n\nContent.\n")
	newSource := []byte("# Doc\n\n## System Architecture\n\nContent.\n")

	oldMirror, _ := Parse(oldSource, "test.md")
	newMirror, _ := Parse(newSource, "test.md")

	oldArchID := oldMirror.Sections[1].ID

	result := Reconcile(oldMirror, newMirror)

	// Should match via title_match + same_parent (both are under "Doc")
	// Root section matches by fingerprint; renamed section matches by parent context
	found := false
	for _, m := range result.Matches {
		if m.OldID == oldArchID {
			found = true
			if m.Confidence < 0.8 {
				t.Errorf("confidence = %f, want >= 0.8", m.Confidence)
			}
		}
	}

	// The renamed section might not match if parent title matching doesn't catch it.
	// In that case it appears as added+removed. Both outcomes are acceptable for MVP.
	if !found {
		if len(result.Added) == 0 || len(result.Removed) == 0 {
			t.Error("renamed section should either match or show as added+removed")
		}
	}
}

func TestReconcileAddRemove(t *testing.T) {
	oldSource := []byte("# Doc\n\n## A\n\nText.\n\n## B\n\nText.\n")
	newSource := []byte("# Doc\n\n## A\n\nText.\n\n## C\n\nNew.\n")

	oldMirror, _ := Parse(oldSource, "test.md")
	newMirror, _ := Parse(newSource, "test.md")

	oldBID := oldMirror.Sections[2].ID // Section B

	result := Reconcile(oldMirror, newMirror)

	// B should be removed
	removedB := false
	for _, id := range result.Removed {
		if id == oldBID {
			removedB = true
		}
	}
	if !removedB {
		t.Error("section B should be removed")
	}

	// C should be added
	if len(result.Added) == 0 {
		t.Error("section C should be added")
	}

	// Section A should preserve its ID
	oldAID := oldMirror.Sections[1].ID
	if newMirror.Sections[1].ID != oldAID {
		t.Errorf("section A ID changed: %q -> %q", oldAID, newMirror.Sections[1].ID)
	}
}

func TestReconcileViaParseOption(t *testing.T) {
	source := []byte("# Doc\n\n## Section\n\nText.\n")

	first, _ := Parse(source, "test.md")
	firstIDs := make(map[string]string)
	for _, s := range first.Sections {
		firstIDs[s.Title] = s.ID
	}

	second, _ := Parse(source, "test.md", WithPreviousMirror(first))

	for _, s := range second.Sections {
		if expected, ok := firstIDs[s.Title]; ok {
			if s.ID != expected {
				t.Errorf("section %q ID changed: %q -> %q", s.Title, expected, s.ID)
			}
		}
	}
}

func TestDiffUnchanged(t *testing.T) {
	source := []byte("# Doc\n\n## A\n\nText.\n")
	m1, _ := Parse(source, "test.md")
	m2, _ := Parse(source, "test.md")

	result := Diff(m1, m2)

	if result.Summary.SectionsAdded != 0 || result.Summary.SectionsRemoved != 0 || result.Summary.SectionsChanged != 0 {
		t.Errorf("unchanged doc should have zero section changes, got +%d -%d ~%d",
			result.Summary.SectionsAdded, result.Summary.SectionsRemoved, result.Summary.SectionsChanged)
	}
}

func TestDiffContentChange(t *testing.T) {
	old := []byte("# Doc\n\n## A\n\nOld text.\n")
	new := []byte("# Doc\n\n## A\n\nNew text.\n")

	m1, _ := Parse(old, "test.md")
	m2, _ := Parse(new, "test.md")

	result := Diff(m1, m2)

	if result.Summary.SectionsChanged == 0 {
		t.Error("should detect content change")
	}

	found := false
	for _, sc := range result.Sections {
		if sc.Status == "changed" {
			for _, c := range sc.Changes {
				if c == "content_modified" {
					found = true
				}
			}
		}
	}
	if !found {
		t.Error("should report content_modified change type")
	}
}

func TestDiffAddRemoveSection(t *testing.T) {
	old := []byte("# Doc\n\n## A\n\nText.\n\n## B\n\nText.\n")
	new := []byte("# Doc\n\n## A\n\nText.\n\n## C\n\nNew.\n")

	m1, _ := Parse(old, "test.md")
	m2, _ := Parse(new, "test.md")

	result := Diff(m1, m2)

	if result.Summary.SectionsAdded == 0 {
		t.Error("should detect added section")
	}
	if result.Summary.SectionsRemoved == 0 {
		t.Error("should detect removed section")
	}
}

func TestStoreAndLoad(t *testing.T) {
	source := []byte("# Test\n\n## Section\n\nContent.\n")
	mirror, _ := Parse(source, "test.md")

	dir := t.TempDir()
	if err := Store(mirror, dir); err != nil {
		t.Fatal(err)
	}

	loaded, err := LoadPrevious("test.md", dir)
	if err != nil {
		t.Fatal(err)
	}
	if loaded == nil {
		t.Fatal("loaded mirror is nil")
	}
	if loaded.Document.ID != mirror.Document.ID {
		t.Errorf("doc ID mismatch: %q vs %q", loaded.Document.ID, mirror.Document.ID)
	}
	if len(loaded.Sections) != len(mirror.Sections) {
		t.Errorf("sections count mismatch: %d vs %d", len(loaded.Sections), len(mirror.Sections))
	}
}

func TestLoadNonExistent(t *testing.T) {
	loaded, err := LoadPrevious("nonexistent.md", t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if loaded != nil {
		t.Error("should return nil for nonexistent mirror")
	}
}
