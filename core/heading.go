package core

import (
	"fmt"
	"strings"

	"github.com/yuin/goldmark/ast"
)

type sectionBuilder struct {
	source   []byte
	filePath string
	sections []*Section
	stack    []*sectionEntry
}

type sectionEntry struct {
	section     *Section
	headingPath string
	childCount  int
	titleCounts map[string]int // track duplicate titles among children
}

func buildSections(doc ast.Node, source []byte, filePath string) []Section {
	sb := &sectionBuilder{
		source:   source,
		filePath: filePath,
	}
	sb.walk(doc)
	sb.finalize()

	result := make([]Section, len(sb.sections))
	for i, s := range sb.sections {
		result[i] = *s
	}
	return result
}

func (sb *sectionBuilder) walk(doc ast.Node) {
	for child := doc.FirstChild(); child != nil; child = child.NextSibling() {
		if heading, ok := child.(*ast.Heading); ok {
			sb.addSection(heading)
		}
	}
}

func (sb *sectionBuilder) addSection(heading *ast.Heading) {
	level := heading.Level
	title := sb.headingText(heading)
	titleNorm := NormalizeTitle(title)

	// Pop stack until we find a parent with level < current
	for len(sb.stack) > 0 && sb.stack[len(sb.stack)-1].section.Level >= level {
		sb.stack = sb.stack[:len(sb.stack)-1]
	}

	var parentID string
	var parentPath string
	var siblingIndex int

	if len(sb.stack) > 0 {
		parent := sb.stack[len(sb.stack)-1]
		parentID = parent.section.ID
		parentPath = parent.headingPath
		parent.childCount++

		if parent.titleCounts == nil {
			parent.titleCounts = make(map[string]int)
		}
		siblingIndex = parent.titleCounts[titleNorm]
		parent.titleCounts[titleNorm]++
	} else {
		// top-level section, check duplicates among top-level siblings
		siblingIndex = sb.countTopLevelDuplicates(titleNorm)
	}

	headingPath := BuildHeadingPath(parentPath, title)
	fingerprint := Fingerprint(headingPath, level, siblingIndex)
	id := DeriveID("sec_", sb.filePath, headingPath, siblingIndex)

	headingRange := sb.nodeRange(heading)

	section := &Section{
		ID:           id,
		Fingerprint:  fingerprint,
		File:         sb.filePath,
		Level:        level,
		Title:        title,
		TitleNorm:    titleNorm,
		HeadingRange: headingRange,
		ParentID:     parentID,
		ChildIDs:     []string{},
		Status:       StatusActive,
	}

	sb.sections = append(sb.sections, section)

	if len(sb.stack) > 0 {
		parent := sb.stack[len(sb.stack)-1]
		parent.section.ChildIDs = append(parent.section.ChildIDs, id)
	}

	sb.stack = append(sb.stack, &sectionEntry{
		section:     section,
		headingPath: headingPath,
	})
}

func (sb *sectionBuilder) countTopLevelDuplicates(titleNorm string) int {
	count := 0
	for _, s := range sb.sections {
		if s.ParentID == "" && s.TitleNorm == titleNorm {
			count++
		}
	}
	return count
}

func (sb *sectionBuilder) finalize() {
	if len(sb.sections) == 0 {
		return
	}

	// Assign section numbers
	sb.assignNumbers()

	// Assign content ranges
	sb.assignContentRanges()

	// Assign prev/next links
	for i := range sb.sections {
		if i > 0 {
			sb.sections[i].PrevID = sb.sections[i-1].ID
		}
		if i < len(sb.sections)-1 {
			sb.sections[i].NextID = sb.sections[i+1].ID
		}
	}

	// Compute content hashes
	for i := range sb.sections {
		s := sb.sections[i]
		if s.ContentRange.EndByte > s.ContentRange.StartByte {
			content := sb.source[s.ContentRange.StartByte:s.ContentRange.EndByte]
			s.ContentHash = ContentHash(content)
		}
	}
}

func (sb *sectionBuilder) assignNumbers() {
	childCounters := make(map[string]int) // parentID -> child counter
	for _, s := range sb.sections {
		childCounters[s.ParentID]++
		counter := childCounters[s.ParentID]
		if s.ParentID == "" {
			s.Number = fmt.Sprintf("%d", counter)
		} else {
			parentNum := sb.findSection(s.ParentID).Number
			s.Number = fmt.Sprintf("%s.%d", parentNum, counter)
		}
	}
}

func (sb *sectionBuilder) assignContentRanges() {
	for i, s := range sb.sections {
		startByte := s.HeadingRange.EndByte
		// Find end: the START OF THE LINE holding the next section's heading, or
		// EOF. HeadingRange covers only the heading TEXT, so the raw heading
		// start sits after the "### " marker — ending a content range there
		// would leave that marker inside the preceding section, and every
		// splice built on this offset (delete/move/insert/replace_content,
		// block.insert at section end) would then consume the next heading's
		// marker and demote it to a paragraph.
		endByte := len(sb.source)
		for j := i + 1; j < len(sb.sections); j++ {
			next := sb.sections[j]
			if next.Level <= s.Level || !sb.isDescendant(next, s) {
				endByte, _ = lineBounds(sb.source, next.HeadingRange.StartByte)
				break
			}
		}
		if endByte < startByte {
			endByte = startByte
		}
		s.ContentRange = computeRange(sb.source, startByte, endByte)
	}
}

func (sb *sectionBuilder) isDescendant(candidate, ancestor *Section) bool {
	current := candidate
	for current.ParentID != "" {
		if current.ParentID == ancestor.ID {
			return true
		}
		current = sb.findSection(current.ParentID)
		if current == nil {
			return false
		}
	}
	return false
}

func (sb *sectionBuilder) findSection(id string) *Section {
	for _, s := range sb.sections {
		if s.ID == id {
			return s
		}
	}
	return nil
}

func (sb *sectionBuilder) headingText(heading *ast.Heading) string {
	var b strings.Builder
	for child := heading.FirstChild(); child != nil; child = child.NextSibling() {
		sb.collectText(&b, child)
	}
	return b.String()
}

func (sb *sectionBuilder) collectText(b *strings.Builder, node ast.Node) {
	if node.Kind() == ast.KindText {
		t := node.(*ast.Text)
		b.Write(t.Segment.Value(sb.source))
		if t.SoftLineBreak() {
			b.WriteByte(' ')
		}
	}
	for child := node.FirstChild(); child != nil; child = child.NextSibling() {
		sb.collectText(b, child)
	}
}

func (sb *sectionBuilder) nodeRange(node ast.Node) SourceRange {
	lines := node.Lines()
	if lines.Len() == 0 {
		// Heading may not have lines if content is inline only.
		// Use child text segments.
		start, end := sb.inlineRange(node)
		return computeRange(sb.source, start, end)
	}
	first := lines.At(0)
	last := lines.At(lines.Len() - 1)
	return computeRange(sb.source, first.Start, last.Stop)
}

func (sb *sectionBuilder) inlineRange(node ast.Node) (int, int) {
	start := len(sb.source)
	end := 0
	ast.Walk(node, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		if t, ok := n.(*ast.Text); ok {
			if t.Segment.Start < start {
				start = t.Segment.Start
			}
			if t.Segment.Stop > end {
				end = t.Segment.Stop
			}
		}
		return ast.WalkContinue, nil
	})
	if start > end {
		return 0, 0
	}

	// Extend to include heading markers (e.g., "## ")
	for start > 0 && sb.source[start-1] != '\n' {
		start--
	}
	// Extend to include trailing newline
	if end < len(sb.source) && sb.source[end] == '\n' {
		end++
	}

	return start, end
}

func computeRange(source []byte, startByte, endByte int) SourceRange {
	if startByte < 0 {
		startByte = 0
	}
	if endByte > len(source) {
		endByte = len(source)
	}
	startLine, startCol := offsetToLineCol(source, startByte)
	endLine, endCol := offsetToLineCol(source, endByte)
	return SourceRange{
		StartByte:   startByte,
		EndByte:     endByte,
		StartLine:   startLine,
		EndLine:     endLine,
		StartColumn: startCol,
		EndColumn:   endCol,
	}
}

func offsetToLineCol(source []byte, offset int) (line, col int) {
	if offset > len(source) {
		offset = len(source)
	}
	line = 1
	lineStart := 0
	for i := 0; i < offset; i++ {
		if source[i] == '\n' {
			line++
			lineStart = i + 1
		}
	}
	col = offset - lineStart + 1
	return
}

// nodeByteRange extracts the full byte range of an AST node including all its content.
func nodeByteRange(node ast.Node, source []byte) (int, int) {
	start := len(source)
	end := 0

	var visit func(n ast.Node)
	visit = func(n ast.Node) {
		// Only block nodes support Lines(); inline nodes panic.
		if n.Type() == ast.TypeBlock {
			lines := n.Lines()
			for i := 0; i < lines.Len(); i++ {
				seg := lines.At(i)
				if seg.Start < start {
					start = seg.Start
				}
				if seg.Stop > end {
					end = seg.Stop
				}
			}
		}
		if t, ok := n.(*ast.Text); ok {
			if t.Segment.Start < start {
				start = t.Segment.Start
			}
			if t.Segment.Stop > end {
				end = t.Segment.Stop
			}
		}
		for child := n.FirstChild(); child != nil; child = child.NextSibling() {
			visit(child)
		}
	}
	visit(node)

	if start > end {
		return 0, 0
	}
	return start, end
}
