package core

import (
	"bytes"
	"fmt"
	"regexp"
	"strings"
)

var sectionNumberPattern = regexp.MustCompile(`(?i)\bsection\s+(\d+(?:\.\d+)*)\b`)
var generatedNumberPattern = regexp.MustCompile(`^(\d{1,2}(?:\.\d{1,2})*)\.?(?:[[:space:]]+(.*))?$`)

func runDiagnostics(mirror *MirrorJSON, source []byte) {
	checkDuplicateHeadings(mirror)
	checkBrokenLinks(mirror, source)
	checkHardCodedSectionNumbers(mirror, source)
	checkMissingHeadingText(mirror)
	checkUnstableAnchors(mirror)
	checkHeadingLevelJumps(mirror, source)
	checkLinkLabels(mirror, source)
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

func checkBrokenLinks(mirror *MirrorJSON, source []byte) {
	for _, l := range mirror.Links {
		if !strings.HasPrefix(l.Href, "#") || l.Target != nil {
			continue
		}
		diag := Diagnostic{
			ID:       DeriveDiagID(mirror.Document.Path, DiagBrokenLink, l.Range.StartByte),
			Severity: SeverityError,
			Code:     DiagBrokenLink,
			Message:  "Link target \"" + l.Href + "\" does not match any section heading.",
			Range:    l.Range,
			Status:   StatusOpen,
		}
		if section := uniqueLinkTarget(l.Href, mirror.Sections); section != nil {
			if fix, ok := replaceMarkdownLink(source, l, l.Text, "#"+Slugify(section.Title)); ok {
				fix.Label = "Retarget link to " + section.Title
				diag.Fix = &fix
			}
		}
		mirror.Diagnostics = append(mirror.Diagnostics, diag)
	}
}

func checkHardCodedSectionNumbers(mirror *MirrorJSON, source []byte) {
	for _, b := range allBlocks(mirror.Blocks) {
		if b.Type != "paragraph" {
			continue
		}
		text := source[b.Range.StartByte:b.Range.EndByte]
		locs := sectionNumberPattern.FindAllSubmatchIndex(text, -1)
		for _, loc := range locs {
			absStart := b.Range.StartByte + loc[0]
			absEnd := b.Range.StartByte + loc[1]
			number := string(text[loc[2]:loc[3]])
			diag := Diagnostic{
				ID:       DeriveDiagID(mirror.Document.Path, DiagHardCodedSectionNumber, absStart),
				Severity: SeverityWarning,
				Code:     DiagHardCodedSectionNumber,
				Message:  "Hard-coded section number reference: \"" + string(text[loc[0]:loc[1]]) + "\".",
				Range:    computeRange(source, absStart, absEnd),
				Status:   StatusOpen,
			}
			if !insideLinkOrCode(text, loc[0], loc[1]) {
				matches := sectionsByNumber(mirror, number)
				if len(matches) == 1 {
					phrase := string(text[loc[0]:loc[1]])
					diag.Fix = &DiagnosticFix{
						Label:       "Link " + phrase + " to " + matches[0].Title,
						Range:       diag.Range,
						Replacement: "[" + phrase + "](#" + Slugify(matches[0].Title) + ")",
					}
				}
			}
			mirror.Diagnostics = append(mirror.Diagnostics, diag)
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

func checkHeadingLevelJumps(mirror *MirrorJSON, source []byte) {
	previous := 0
	for _, s := range mirror.Sections {
		if previous > 0 && s.Level > previous+1 {
			diag := Diagnostic{
				ID:                DeriveDiagID(mirror.Document.Path, DiagHeadingLevelJump, s.HeadingRange.StartByte),
				Severity:          SeverityWarning,
				Code:              DiagHeadingLevelJump,
				Message:           fmt.Sprintf("Heading \"%s\" jumps from level %d to %d.", s.Title, previous, s.Level),
				Range:             s.HeadingRange,
				RelatedSectionIDs: []string{s.ID},
				Status:            StatusOpen,
			}
			if fix, ok := headingLevelFix(source, s, previous+1); ok {
				diag.Fix = &fix
			}
			mirror.Diagnostics = append(mirror.Diagnostics, diag)
		}
		if s.Level > 0 {
			previous = s.Level
		}
	}
}

func checkLinkLabels(mirror *MirrorJSON, source []byte) {
	for _, l := range mirror.Links {
		if l.Kind != LinkKindMarkdown || l.Target == nil || l.Target.Kind != TargetKindSection || l.Target.SectionID == "" {
			continue
		}
		section := findSectionByID(mirror.Sections, l.Target.SectionID)
		if section == nil {
			continue
		}
		label, ok := syncedLinkLabel(l.Text, *section)
		if !ok {
			continue
		}
		diag := Diagnostic{
			ID:                DeriveDiagID(mirror.Document.Path, DiagLinkLabelOutOfSync, l.Range.StartByte),
			Severity:          SeverityWarning,
			Code:              DiagLinkLabelOutOfSync,
			Message:           fmt.Sprintf("Link label \"%s\" does not match \"%s\".", l.Text, label),
			Range:             l.Range,
			RelatedSectionIDs: []string{section.ID},
			Status:            StatusOpen,
		}
		if fix, ok := replaceMarkdownLink(source, l, label, l.Href); ok {
			fix.Label = "Update link label to " + label
			diag.Fix = &fix
		}
		mirror.Diagnostics = append(mirror.Diagnostics, diag)
	}
}

func headingLevelFix(source []byte, section Section, level int) (DiagnosticFix, bool) {
	start, end := lineBounds(source, section.HeadingRange.StartByte)
	line := source[start:end]
	adjusted := setATXLevel(line, level)
	if bytes.Equal(adjusted, line) {
		return DiagnosticFix{}, false
	}
	return DiagnosticFix{
		Label:       fmt.Sprintf("Change to heading level %d", level),
		Range:       computeRange(source, start, end),
		Replacement: string(adjusted),
	}, true
}

func setATXLevel(line []byte, level int) []byte {
	if level < 1 || level > 6 {
		return line
	}
	i := 0
	for i < len(line) && i < 3 && (line[i] == ' ' || line[i] == '\t') {
		i++
	}
	hashStart := i
	for i < len(line) && line[i] == '#' {
		i++
	}
	hashCount := i - hashStart
	if hashCount == 0 || hashCount > 6 || i >= len(line) || (line[i] != ' ' && line[i] != '\t') {
		return line
	}
	var out bytes.Buffer
	out.Write(line[:hashStart])
	out.WriteString(strings.Repeat("#", level))
	out.Write(line[i:])
	return out.Bytes()
}

func syncedLinkLabel(text string, section Section) (string, bool) {
	clean := stripGeneratedNumber(text)
	if clean != section.Title || text == section.Title {
		return "", false
	}
	if section.Number != "" && text == section.Number+" "+section.Title {
		return "", false
	}
	if section.Number != "" && clean != text {
		return section.Number + " " + section.Title, true
	}
	return section.Title, true
}

func stripGeneratedNumber(title string) string {
	current := strings.TrimSpace(title)
	for {
		match := generatedNumberPattern.FindStringSubmatch(current)
		if match == nil {
			return current
		}
		current = strings.TrimSpace(match[2])
	}
}

func uniqueLinkTarget(href string, sections []Section) *Section {
	anchor := strings.ToLower(strings.TrimPrefix(href, "#"))
	if anchor == "" {
		return nil
	}
	bestScore := 0
	var best *Section
	tied := false
	for i := range sections {
		score := anchorScore(sections[i].Title, anchor)
		if score > bestScore {
			best = &sections[i]
			bestScore = score
			tied = false
		} else if score == bestScore && score > 0 {
			tied = true
		}
	}
	if tied || bestScore < 2 {
		return nil
	}
	return best
}

func anchorScore(title, anchor string) int {
	slug := Slugify(title)
	if anchor != "" && slug == anchor {
		return 3
	}
	if anchor != "" && slug != "" && (strings.Contains(slug, anchor) || strings.Contains(anchor, slug)) {
		return 2
	}
	return 0
}

func sectionsByNumber(mirror *MirrorJSON, number string) []Section {
	var found []Section
	for _, section := range mirror.Sections {
		if section.Number == number {
			found = append(found, section)
		}
	}
	return found
}

func insideLinkOrCode(text []byte, start, end int) bool {
	ticks := 0
	for i := 0; i < start && i < len(text); i++ {
		if text[i] == '`' {
			ticks++
		}
	}
	if ticks%2 == 1 {
		return true
	}
	if start > 0 && text[start-1] == '[' {
		return true
	}
	return end < len(text) && text[end] == ']'
}

func replaceMarkdownLink(source []byte, link Link, label, href string) (DiagnosticFix, bool) {
	if label == "" || strings.ContainsAny(label, "[]\r\n") || strings.ContainsAny(href, "()\r\n ") {
		return DiagnosticFix{}, false
	}
	start := link.Range.StartByte
	end := link.Range.EndByte
	if start < 0 || end > len(source) || start > end {
		return DiagnosticFix{}, false
	}
	rest := source[end:]
	marker := bytes.Index(rest, []byte("]("))
	if marker < 0 || marker > 2 {
		return DiagnosticFix{}, false
	}
	close := bytes.IndexByte(rest[marker:], ')')
	if close < 0 {
		return DiagnosticFix{}, false
	}
	end = end + marker + close + 1
	return DiagnosticFix{
		Range:       computeRange(source, start, end),
		Replacement: "[" + label + "](" + href + ")",
	}, true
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
