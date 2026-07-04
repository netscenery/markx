package core

import (
	"regexp"
	"strings"
)

var sectionNumberPattern = regexp.MustCompile(`(?i)\bsection\s+\d+(\.\d+)*\b`)

func runDiagnostics(mirror *MirrorJSON, source []byte) {
	checkDuplicateHeadings(mirror)
	checkBrokenLinks(mirror)
	checkHardCodedSectionNumbers(mirror, source)
	checkMissingHeadingText(mirror)
	checkUnstableAnchors(mirror)
}

func checkDuplicateHeadings(mirror *MirrorJSON) {
	type parentTitle struct {
		parentID  string
		titleNorm string
	}
	seen := make(map[parentTitle][]string)

	for _, s := range mirror.Sections {
		key := parentTitle{s.ParentID, s.TitleNorm}
		seen[key] = append(seen[key], s.ID)
	}

	for key, ids := range seen {
		if len(ids) < 2 {
			continue
		}
		for _, id := range ids {
			s := findSectionByID(mirror.Sections, id)
			if s == nil {
				continue
			}
			mirror.Diagnostics = append(mirror.Diagnostics, Diagnostic{
				ID:                DeriveDiagID(mirror.Document.Path, DiagDuplicateHeading, s.HeadingRange.StartByte),
				Severity:          SeverityWarning,
				Code:              DiagDuplicateHeading,
				Message:           "Duplicate heading \"" + s.Title + "\" under the same parent (normalized: \"" + key.titleNorm + "\").",
				Range:             s.HeadingRange,
				RelatedSectionIDs: ids,
				Status:            StatusOpen,
			})
		}
	}
}

func checkBrokenLinks(mirror *MirrorJSON) {
	for _, l := range mirror.Links {
		if !strings.HasPrefix(l.Href, "#") {
			continue
		}
		if l.Target == nil {
			mirror.Diagnostics = append(mirror.Diagnostics, Diagnostic{
				ID:       DeriveDiagID(mirror.Document.Path, DiagBrokenLink, l.Range.StartByte),
				Severity: SeverityError,
				Code:     DiagBrokenLink,
				Message:  "Link target \"" + l.Href + "\" does not match any section heading.",
				Range:    l.Range,
				Status:   StatusOpen,
			})
		}
	}
}

func checkHardCodedSectionNumbers(mirror *MirrorJSON, source []byte) {
	for _, b := range allBlocks(mirror.Blocks) {
		if b.Type != "paragraph" {
			continue
		}
		text := source[b.Range.StartByte:b.Range.EndByte]
		locs := sectionNumberPattern.FindAllIndex(text, -1)
		for _, loc := range locs {
			absStart := b.Range.StartByte + loc[0]
			absEnd := b.Range.StartByte + loc[1]
			mirror.Diagnostics = append(mirror.Diagnostics, Diagnostic{
				ID:       DeriveDiagID(mirror.Document.Path, DiagHardCodedSectionNumber, absStart),
				Severity: SeverityWarning,
				Code:     DiagHardCodedSectionNumber,
				Message:  "Hard-coded section number reference: \"" + string(text[loc[0]:loc[1]]) + "\".",
				Range:    computeRange(source, absStart, absEnd),
				Status:   StatusOpen,
			})
		}
	}
}

func checkMissingHeadingText(mirror *MirrorJSON) {
	for _, s := range mirror.Sections {
		if strings.TrimSpace(s.Title) == "" {
			mirror.Diagnostics = append(mirror.Diagnostics, Diagnostic{
				ID:                DeriveDiagID(mirror.Document.Path, DiagMissingHeadingText, s.HeadingRange.StartByte),
				Severity:          SeverityError,
				Code:              DiagMissingHeadingText,
				Message:           "Heading has no text content.",
				Range:             s.HeadingRange,
				RelatedSectionIDs: []string{s.ID},
				Status:            StatusOpen,
			})
		}
	}
}

func checkUnstableAnchors(mirror *MirrorJSON) {
	for _, s := range mirror.Sections {
		slug := Slugify(s.Title)
		if slug == "" && strings.TrimSpace(s.Title) != "" {
			mirror.Diagnostics = append(mirror.Diagnostics, Diagnostic{
				ID:                DeriveDiagID(mirror.Document.Path, DiagUnstableAnchor, s.HeadingRange.StartByte),
				Severity:          SeverityWarning,
				Code:              DiagUnstableAnchor,
				Message:           "Heading \"" + s.Title + "\" produces an empty or unstable anchor slug.",
				Range:             s.HeadingRange,
				RelatedSectionIDs: []string{s.ID},
				Status:            StatusOpen,
			})
		}
	}
}

func allBlocks(blocks []Block) []Block {
	var result []Block
	var collect func([]Block)
	collect = func(bs []Block) {
		for _, b := range bs {
			result = append(result, b)
			collect(b.Children)
		}
	}
	collect(blocks)
	return result
}

func findSectionByID(sections []Section, id string) *Section {
	for i := range sections {
		if sections[i].ID == id {
			return &sections[i]
		}
	}
	return nil
}
