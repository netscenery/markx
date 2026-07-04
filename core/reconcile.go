package core

type ReconcileResult struct {
	Matches []ReconcileMatch `json:"matches"`
	Added   []string         `json:"added"`
	Removed []string         `json:"removed"`
}

type ReconcileMatch struct {
	OldID      string   `json:"old_id"`
	NewID      string   `json:"new_id"`
	Confidence float64  `json:"confidence"`
	Signals    []string `json:"signals"`
	Status     string   `json:"status"`
}

// Reconcile matches sections from a new parse against a previous mirror
// and returns which sections were matched, added, or removed.
// Matched sections in newMirror have their IDs updated in place.
func Reconcile(oldMirror, newMirror *MirrorJSON) *ReconcileResult {
	result := &ReconcileResult{}

	oldByFingerprint := make(map[string]*Section)
	oldByTitleParent := make(map[string]*Section)
	oldMatched := make(map[string]bool)

	for i := range oldMirror.Sections {
		s := &oldMirror.Sections[i]
		oldByFingerprint[s.Fingerprint] = s

		key := titleParentKey(s.TitleNorm, s.ParentID, oldMirror.Sections)
		oldByTitleParent[key] = s
	}

	newIDMap := make(map[string]string) // new derived ID -> old stable ID

	for i := range newMirror.Sections {
		s := &newMirror.Sections[i]

		// Signal 1: exact fingerprint match
		if old, ok := oldByFingerprint[s.Fingerprint]; ok && !oldMatched[old.ID] {
			newIDMap[s.ID] = old.ID
			oldMatched[old.ID] = true
			result.Matches = append(result.Matches, ReconcileMatch{
				OldID:      old.ID,
				NewID:      s.ID,
				Confidence: 1.0,
				Signals:    []string{"fingerprint_match"},
				Status:     "matched",
			})
			continue
		}

		// Signal 2: exact title match under same parent path
		parentKey := titleParentKeyForNew(s.TitleNorm, s.ParentID, newMirror.Sections, newIDMap)
		if old, ok := oldByTitleParent[parentKey]; ok && !oldMatched[old.ID] {
			newIDMap[s.ID] = old.ID
			oldMatched[old.ID] = true
			result.Matches = append(result.Matches, ReconcileMatch{
				OldID:      old.ID,
				NewID:      s.ID,
				Confidence: 0.9,
				Signals:    []string{"title_match", "same_parent"},
				Status:     "matched",
			})
			continue
		}

		// No match — this is a new section
		result.Added = append(result.Added, s.ID)
	}

	// Find removed sections
	for i := range oldMirror.Sections {
		if !oldMatched[oldMirror.Sections[i].ID] {
			result.Removed = append(result.Removed, oldMirror.Sections[i].ID)
		}
	}

	// Apply ID updates to new mirror
	applyReconciliation(newMirror, newIDMap)

	return result
}

// titleParentKey builds a lookup key from a section's normalized title
// and its parent's normalized title (or empty for top-level).
func titleParentKey(titleNorm, parentID string, sections []Section) string {
	parentTitle := ""
	if parentID != "" {
		for i := range sections {
			if sections[i].ID == parentID {
				parentTitle = sections[i].TitleNorm
				break
			}
		}
	}
	return parentTitle + "|" + titleNorm
}

// titleParentKeyForNew is like titleParentKey but resolves parent IDs
// through the newIDMap to find the matching old parent title.
func titleParentKeyForNew(titleNorm, parentID string, sections []Section, newIDMap map[string]string) string {
	if parentID == "" {
		return "|" + titleNorm
	}

	// Find the parent section in the new mirror
	var parentSection *Section
	for i := range sections {
		if sections[i].ID == parentID {
			parentSection = &sections[i]
			break
		}
	}
	if parentSection == nil {
		return "|" + titleNorm
	}

	// Use the parent's title for matching
	return parentSection.TitleNorm + "|" + titleNorm
}

func applyReconciliation(mirror *MirrorJSON, idMap map[string]string) {
	if len(idMap) == 0 {
		return
	}

	// Build reverse map for updating references
	replaceID := func(id string) string {
		if newID, ok := idMap[id]; ok {
			return newID
		}
		return id
	}

	// Update section IDs and references
	for i := range mirror.Sections {
		s := &mirror.Sections[i]
		s.ID = replaceID(s.ID)
		s.ParentID = replaceID(s.ParentID)
		s.PrevID = replaceID(s.PrevID)
		s.NextID = replaceID(s.NextID)
		for j := range s.ChildIDs {
			s.ChildIDs[j] = replaceID(s.ChildIDs[j])
		}
	}

	// Update block section references
	updateBlockRefs(mirror.Blocks, replaceID)

	// Update link section references
	for i := range mirror.Links {
		l := &mirror.Links[i]
		l.SourceSectionID = replaceID(l.SourceSectionID)
		if l.Target != nil && l.Target.Kind == TargetKindSection {
			l.Target.SectionID = replaceID(l.Target.SectionID)
		}
	}

	// Update diagnostic references
	for i := range mirror.Diagnostics {
		d := &mirror.Diagnostics[i]
		for j := range d.RelatedSectionIDs {
			d.RelatedSectionIDs[j] = replaceID(d.RelatedSectionIDs[j])
		}
	}
}

func updateBlockRefs(blocks []Block, replaceID func(string) string) {
	for i := range blocks {
		blocks[i].SectionID = replaceID(blocks[i].SectionID)
		if len(blocks[i].Children) > 0 {
			updateBlockRefs(blocks[i].Children, replaceID)
		}
	}
}
