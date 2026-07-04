package core

type DiffResult struct {
	SchemaVersion int              `json:"schema_version"`
	OldDocument   DiffDocRef       `json:"old_document"`
	NewDocument   DiffDocRef       `json:"new_document"`
	Sections      []SectionChange  `json:"sections"`
	Blocks        []BlockChange    `json:"blocks"`
	Links         []LinkChange     `json:"links"`
	Diagnostics   []DiagChange     `json:"diagnostics"`
	Summary       DiffSummary      `json:"summary"`
}

type DiffDocRef struct {
	ID          string `json:"id"`
	Path        string `json:"path"`
	ContentHash string `json:"content_hash"`
}

type SectionChange struct {
	ID      string         `json:"id"`
	Status  string         `json:"status"`
	Changes []string       `json:"changes,omitempty"`
	Old     *SectionSnap   `json:"old,omitempty"`
	New     *SectionSnap   `json:"new,omitempty"`
}

type SectionSnap struct {
	Title       string `json:"title"`
	Number      string `json:"number"`
	ParentID    string `json:"parent_id"`
	ContentHash string `json:"content_hash"`
	Level       int    `json:"level"`
}

type BlockChange struct {
	ID        string `json:"id"`
	SectionID string `json:"section_id"`
	Status    string `json:"status"`
	Type      string `json:"type"`
}

type LinkChange struct {
	ID               string `json:"id"`
	Status           string `json:"status"`
	Text             string `json:"text,omitempty"`
	Href             string `json:"href,omitempty"`
	Reason           string `json:"reason,omitempty"`
	RemovedSectionID string `json:"removed_section_id,omitempty"`
}

type DiagChange struct {
	ID       string `json:"id"`
	Status   string `json:"status"`
	Severity string `json:"severity"`
	Code     string `json:"code"`
	Message  string `json:"message"`
}

type DiffSummary struct {
	SectionsAdded     int `json:"sections_added"`
	SectionsRemoved   int `json:"sections_removed"`
	SectionsChanged   int `json:"sections_changed"`
	BlocksAdded       int `json:"blocks_added"`
	BlocksRemoved     int `json:"blocks_removed"`
	BlocksModified    int `json:"blocks_modified"`
	LinksBroken       int `json:"links_broken"`
	DiagnosticsNew    int `json:"diagnostics_new"`
	DiagnosticsResolved int `json:"diagnostics_resolved"`
}

func Diff(oldMirror, newMirror *MirrorJSON) *DiffResult {
	result := &DiffResult{
		SchemaVersion: SchemaVersion,
		OldDocument: DiffDocRef{
			ID:          oldMirror.Document.ID,
			Path:        oldMirror.Document.Path,
			ContentHash: oldMirror.Document.ContentHash,
		},
		NewDocument: DiffDocRef{
			ID:          newMirror.Document.ID,
			Path:        newMirror.Document.Path,
			ContentHash: newMirror.Document.ContentHash,
		},
	}

	diffSections(oldMirror, newMirror, result)
	diffBlocks(oldMirror, newMirror, result)
	diffLinks(oldMirror, newMirror, result)
	diffDiagnostics(oldMirror, newMirror, result)

	return result
}

func diffSections(old, new *MirrorJSON, result *DiffResult) {
	oldMap := make(map[string]*Section)
	for i := range old.Sections {
		oldMap[old.Sections[i].ID] = &old.Sections[i]
	}
	newMap := make(map[string]*Section)
	for i := range new.Sections {
		newMap[new.Sections[i].ID] = &new.Sections[i]
	}

	// Check for changed and removed
	for id, oldSec := range oldMap {
		newSec, exists := newMap[id]
		if !exists {
			result.Sections = append(result.Sections, SectionChange{
				ID:     id,
				Status: "removed",
				Old:    sectionSnap(oldSec),
			})
			result.Summary.SectionsRemoved++
			continue
		}

		changes := detectSectionChanges(oldSec, newSec)
		if len(changes) > 0 {
			result.Sections = append(result.Sections, SectionChange{
				ID:      id,
				Status:  "changed",
				Changes: changes,
				Old:     sectionSnap(oldSec),
				New:     sectionSnap(newSec),
			})
			result.Summary.SectionsChanged++
		}
	}

	// Check for added
	for id, newSec := range newMap {
		if _, exists := oldMap[id]; !exists {
			result.Sections = append(result.Sections, SectionChange{
				ID:     id,
				Status: "added",
				New:    sectionSnap(newSec),
			})
			result.Summary.SectionsAdded++
		}
	}
}

func detectSectionChanges(old, new *Section) []string {
	var changes []string
	if old.Title != new.Title {
		changes = append(changes, "renamed")
	}
	if old.ParentID != new.ParentID {
		changes = append(changes, "moved")
	}
	if old.ContentHash != new.ContentHash {
		changes = append(changes, "content_modified")
	}
	if old.Level != new.Level {
		changes = append(changes, "level_changed")
	}
	if old.Number != new.Number && old.Title == new.Title {
		changes = append(changes, "reordered")
	}
	return changes
}

func sectionSnap(s *Section) *SectionSnap {
	return &SectionSnap{
		Title:       s.Title,
		Number:      s.Number,
		ParentID:    s.ParentID,
		ContentHash: s.ContentHash,
		Level:       s.Level,
	}
}

func diffBlocks(old, new *MirrorJSON, result *DiffResult) {
	oldFlat := allBlocks(old.Blocks)
	newFlat := allBlocks(new.Blocks)

	oldMap := make(map[string]*Block)
	for i := range oldFlat {
		oldMap[oldFlat[i].ID] = &oldFlat[i]
	}
	newMap := make(map[string]*Block)
	for i := range newFlat {
		newMap[newFlat[i].ID] = &newFlat[i]
	}

	for id, oldBlk := range oldMap {
		newBlk, exists := newMap[id]
		if !exists {
			result.Blocks = append(result.Blocks, BlockChange{
				ID: id, SectionID: oldBlk.SectionID, Status: "removed", Type: oldBlk.Type,
			})
			result.Summary.BlocksRemoved++
			continue
		}
		if oldBlk.TextHash != newBlk.TextHash {
			result.Blocks = append(result.Blocks, BlockChange{
				ID: id, SectionID: newBlk.SectionID, Status: "modified", Type: newBlk.Type,
			})
			result.Summary.BlocksModified++
		}
	}

	for id, newBlk := range newMap {
		if _, exists := oldMap[id]; !exists {
			result.Blocks = append(result.Blocks, BlockChange{
				ID: id, SectionID: newBlk.SectionID, Status: "added", Type: newBlk.Type,
			})
			result.Summary.BlocksAdded++
		}
	}
}

func diffLinks(old, new *MirrorJSON, result *DiffResult) {
	oldMap := make(map[string]*Link)
	for i := range old.Links {
		oldMap[old.Links[i].ID] = &old.Links[i]
	}

	// Check new links for broken targets caused by removed sections
	removedSections := make(map[string]bool)
	for _, sc := range result.Sections {
		if sc.Status == "removed" {
			removedSections[sc.ID] = true
		}
	}

	for _, l := range new.Links {
		oldLink, existed := oldMap[l.ID]

		if !existed {
			result.Links = append(result.Links, LinkChange{
				ID: l.ID, Status: "added", Text: l.Text, Href: l.Href,
			})
			continue
		}

		// Check if link target was removed
		if l.Target != nil && l.Target.Kind == TargetKindSection && removedSections[l.Target.SectionID] {
			result.Links = append(result.Links, LinkChange{
				ID:               l.ID,
				Status:           "broken",
				Text:             l.Text,
				Href:             l.Href,
				Reason:           "target_section_removed",
				RemovedSectionID: l.Target.SectionID,
			})
			result.Summary.LinksBroken++
			continue
		}

		if oldLink.Href != l.Href {
			result.Links = append(result.Links, LinkChange{
				ID: l.ID, Status: "changed", Text: l.Text, Href: l.Href,
			})
		}
	}

	for id, oldLink := range oldMap {
		found := false
		for _, l := range new.Links {
			if l.ID == id {
				found = true
				break
			}
		}
		if !found {
			result.Links = append(result.Links, LinkChange{
				ID: id, Status: "removed", Text: oldLink.Text, Href: oldLink.Href,
			})
		}
	}
}

func diffDiagnostics(old, new *MirrorJSON, result *DiffResult) {
	oldMap := make(map[string]*Diagnostic)
	for i := range old.Diagnostics {
		oldMap[old.Diagnostics[i].ID] = &old.Diagnostics[i]
	}

	for _, d := range new.Diagnostics {
		if _, existed := oldMap[d.ID]; !existed {
			result.Diagnostics = append(result.Diagnostics, DiagChange{
				ID: d.ID, Status: "new", Severity: d.Severity, Code: d.Code, Message: d.Message,
			})
			result.Summary.DiagnosticsNew++
		}
	}

	newMap := make(map[string]bool)
	for _, d := range new.Diagnostics {
		newMap[d.ID] = true
	}
	for id, d := range oldMap {
		if !newMap[id] {
			result.Diagnostics = append(result.Diagnostics, DiagChange{
				ID: id, Status: "resolved", Severity: d.Severity, Code: d.Code, Message: d.Message,
			})
			result.Summary.DiagnosticsResolved++
		}
	}
}
