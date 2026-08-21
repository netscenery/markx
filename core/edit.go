package core

import (
	"bytes"
	"fmt"
	"regexp"
	"strings"
)

type EditOperationType string

const (
	EditRenameSection         EditOperationType = "section.rename"
	EditMoveSection           EditOperationType = "section.move"
	EditInsertSection         EditOperationType = "section.insert"
	EditDeleteSection         EditOperationType = "section.delete"
	EditReplaceSectionContent EditOperationType = "section.replace_content"
	EditInsertBlock           EditOperationType = "block.insert"
	EditReplaceBlock          EditOperationType = "block.replace"
	EditDeleteBlock           EditOperationType = "block.delete"
)

type EditOperation struct {
	Type EditOperationType `json:"type"`

	SectionID      string `json:"section_id,omitempty"`
	ParentID       string `json:"parent_id,omitempty"`
	AfterSectionID string `json:"after_section_id,omitempty"`

	BlockID      string `json:"block_id,omitempty"`
	AfterBlockID string `json:"after_block_id,omitempty"`

	Title   string `json:"title,omitempty"`
	Content string `json:"content,omitempty"`
	Level   int    `json:"level,omitempty"`
}

type EditDraft struct {
	Source     []byte          `json:"-"`
	Markdown   string          `json:"markdown"`
	Mirror     *MirrorJSON     `json:"mirror"`
	Diff       *DiffResult     `json:"diff"`
	Operations []EditOperation `json:"operations"`
}

func ApplyEdits(source []byte, filePath string, ops []EditOperation) (*EditDraft, error) {
	original, err := Parse(source, filePath)
	if err != nil {
		return nil, err
	}

	currentSource := append([]byte(nil), source...)
	currentMirror := original

	for _, op := range ops {
		currentSource, err = applyEditOperation(currentSource, currentMirror, op)
		if err != nil {
			return nil, err
		}
		currentMirror, err = Parse(currentSource, filePath, WithPreviousMirror(currentMirror))
		if err != nil {
			return nil, err
		}
	}

	return &EditDraft{
		Source:     currentSource,
		Markdown:   string(currentSource),
		Mirror:     currentMirror,
		Diff:       Diff(original, currentMirror),
		Operations: append([]EditOperation(nil), ops...),
	}, nil
}

func PromoteDraft(draft *EditDraft) []byte {
	if draft == nil {
		return nil
	}
	return append([]byte(nil), draft.Source...)
}

func applyEditOperation(source []byte, mirror *MirrorJSON, op EditOperation) ([]byte, error) {
	switch op.Type {
	case EditRenameSection:
		return renameSection(source, mirror, op.SectionID, op.Title)
	case EditMoveSection:
		return moveSection(source, mirror, op.SectionID, op.ParentID, op.AfterSectionID, op.Level)
	case EditInsertSection:
		return insertSection(source, mirror, op.ParentID, op.AfterSectionID, op.Title, op.Content, op.Level)
	case EditDeleteSection:
		return deleteSection(source, mirror, op.SectionID)
	case EditReplaceSectionContent:
		return replaceSectionContent(source, mirror, op.SectionID, op.Content)
	case EditInsertBlock:
		return insertBlock(source, mirror, op.SectionID, op.AfterBlockID, op.Content)
	case EditReplaceBlock:
		return replaceBlock(source, mirror, op.BlockID, op.Content)
	case EditDeleteBlock:
		return deleteBlock(source, mirror, op.BlockID)
	default:
		return nil, fmt.Errorf("unsupported edit operation: %s", op.Type)
	}
}

func renameSection(source []byte, mirror *MirrorJSON, sectionID string, title string) ([]byte, error) {
	if strings.TrimSpace(title) == "" {
		return nil, fmt.Errorf("section title is required")
	}
	section := findEditSection(mirror, sectionID)
	if section == nil {
		return nil, fmt.Errorf("section not found: %s", sectionID)
	}

	lineStart, lineEnd := lineBounds(source, section.HeadingRange.StartByte)
	line := source[lineStart:lineEnd]
	newLine, err := renameATXHeadingLine(line, title)
	if err != nil {
		return nil, err
	}
	return replaceRange(source, lineStart, lineEnd, newLine), nil
}

func moveSection(source []byte, mirror *MirrorJSON, sectionID string, parentID string, afterSectionID string, level int) ([]byte, error) {
	section := findEditSection(mirror, sectionID)
	if section == nil {
		return nil, fmt.Errorf("section not found: %s", sectionID)
	}
	if afterSectionID != "" && isDescendantID(mirror, afterSectionID, sectionID) {
		return nil, fmt.Errorf("cannot move a section after one of its descendants")
	}
	if parentID != "" && (parentID == sectionID || isDescendantID(mirror, parentID, sectionID)) {
		return nil, fmt.Errorf("cannot move a section under itself or its descendant")
	}

	start, end := SectionSpan(source, mirror, section, true)
	chunk := append([]byte(nil), source[start:end]...)
	newLevel := level
	if newLevel == 0 {
		if parentID != "" {
			parent := findEditSection(mirror, parentID)
			if parent == nil {
				return nil, fmt.Errorf("parent section not found: %s", parentID)
			}
			newLevel = parent.Level + 1
		} else if afterSectionID != "" {
			after := findEditSection(mirror, afterSectionID)
			if after == nil {
				return nil, fmt.Errorf("after section not found: %s", afterSectionID)
			}
			newLevel = after.Level
		} else {
			newLevel = section.Level
		}
	}
	if newLevel < 1 || newLevel > 6 {
		return nil, fmt.Errorf("section level must be between 1 and 6")
	}
	chunk = adjustHeadingLevels(chunk, newLevel-section.Level)

	without := replaceRange(source, start, end, nil)
	withoutMirror, err := Parse(without, mirror.Document.Path, WithPreviousMirror(mirror))
	if err != nil {
		return nil, err
	}
	insertAt, err := sectionInsertOffset(without, withoutMirror, parentID, afterSectionID)
	if err != nil {
		return nil, err
	}
	return insertAtOffset(without, insertAt, chunk), nil
}

func insertSection(source []byte, mirror *MirrorJSON, parentID string, afterSectionID string, title string, content string, level int) ([]byte, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return nil, fmt.Errorf("section title is required")
	}
	if level == 0 {
		if parentID != "" {
			parent := findEditSection(mirror, parentID)
			if parent == nil {
				return nil, fmt.Errorf("parent section not found: %s", parentID)
			}
			level = parent.Level + 1
		} else if afterSectionID != "" {
			after := findEditSection(mirror, afterSectionID)
			if after == nil {
				return nil, fmt.Errorf("after section not found: %s", afterSectionID)
			}
			level = after.Level
		} else {
			level = 1
		}
	}
	if level < 1 || level > 6 {
		return nil, fmt.Errorf("section level must be between 1 and 6")
	}

	offset, err := sectionInsertOffset(source, mirror, parentID, afterSectionID)
	if err != nil {
		return nil, err
	}
	sectionMarkdown := []byte(strings.Repeat("#", level) + " " + title + "\n")
	if strings.TrimSpace(content) != "" {
		sectionMarkdown = append(sectionMarkdown, '\n')
		sectionMarkdown = append(sectionMarkdown, []byte(strings.TrimRight(content, "\n"))...)
		sectionMarkdown = append(sectionMarkdown, '\n')
	}
	return insertAtOffset(source, offset, sectionMarkdown), nil
}

func deleteSection(source []byte, mirror *MirrorJSON, sectionID string) ([]byte, error) {
	section := findEditSection(mirror, sectionID)
	if section == nil {
		return nil, fmt.Errorf("section not found: %s", sectionID)
	}
	start, end := SectionSpan(source, mirror, section, true)
	return replaceRange(source, start, end, nil), nil
}

func replaceSectionContent(source []byte, mirror *MirrorJSON, sectionID string, content string) ([]byte, error) {
	section := findEditSection(mirror, sectionID)
	if section == nil {
		return nil, fmt.Errorf("section not found: %s", sectionID)
	}
	start, end := ownSectionContentRange(source, mirror, section)
	body := strings.Trim(content, "\n")
	var replacement []byte
	if body != "" {
		replacement = append(replacement, '\n')
		replacement = append(replacement, []byte(body)...)
		replacement = append(replacement, '\n')
	}
	// The span ends at the start of the following heading's line, so keep one
	// blank line in front of it instead of gluing content to that heading.
	if end < len(source) {
		replacement = append(replacement, '\n')
	}
	return replaceRange(source, start, end, replacement), nil
}

func insertBlock(source []byte, mirror *MirrorJSON, sectionID string, afterBlockID string, content string) ([]byte, error) {
	content = strings.TrimRight(content, "\n")
	if content == "" {
		return nil, fmt.Errorf("block content is required")
	}

	var offset int
	if afterBlockID != "" {
		block := findEditBlock(mirror.Blocks, afterBlockID)
		if block == nil {
			return nil, fmt.Errorf("block not found: %s", afterBlockID)
		}
		offset = block.Range.EndByte
	} else {
		section := findEditSection(mirror, sectionID)
		if section == nil {
			return nil, fmt.Errorf("section not found: %s", sectionID)
		}
		offset = section.ContentRange.EndByte
	}

	return insertAtOffset(source, offset, []byte(content+"\n")), nil
}

func replaceBlock(source []byte, mirror *MirrorJSON, blockID string, content string) ([]byte, error) {
	block := findEditBlock(mirror.Blocks, blockID)
	if block == nil {
		return nil, fmt.Errorf("block not found: %s", blockID)
	}
	replacement := []byte(strings.TrimRight(content, "\n"))
	// A block range stops at the end of its text, so the line terminator that
	// followed it is still in the source: add one only when it is not.
	if block.Range.EndByte >= len(source) || source[block.Range.EndByte] != '\n' {
		replacement = append(replacement, '\n')
	}
	return replaceRange(source, block.Range.StartByte, block.Range.EndByte, replacement), nil
}

func deleteBlock(source []byte, mirror *MirrorJSON, blockID string) ([]byte, error) {
	block := findEditBlock(mirror.Blocks, blockID)
	if block == nil {
		return nil, fmt.Errorf("block not found: %s", blockID)
	}
	start, end := block.Range.StartByte, block.Range.EndByte
	// Take the block's own line terminator with it, and — when a blank line
	// already separates it from what precedes — the blank line it would leave
	// behind, so its neighbors keep exactly one separator instead of gaining one.
	if end < len(source) && source[end] == '\r' {
		end++
	}
	if end < len(source) && source[end] == '\n' {
		end++
	}
	if bytes.HasSuffix(source[:start], []byte("\n\n")) {
		for end < len(source) && (source[end] == '\n' || source[end] == '\r') {
			end++
		}
	}
	return replaceRange(source, start, end, nil), nil
}

func sectionInsertOffset(source []byte, mirror *MirrorJSON, parentID string, afterSectionID string) (int, error) {
	if afterSectionID != "" {
		after := findEditSection(mirror, afterSectionID)
		if after == nil {
			return 0, fmt.Errorf("after section not found: %s", afterSectionID)
		}
		return after.ContentRange.EndByte, nil
	}
	if parentID != "" {
		parent := findEditSection(mirror, parentID)
		if parent == nil {
			return 0, fmt.Errorf("parent section not found: %s", parentID)
		}
		return parent.ContentRange.EndByte, nil
	}
	return len(source), nil
}

// ownSectionContentRange spans a section's OWN body: from the start of the line
// after its heading through the start of the line holding the next heading —
// its first child's, or the next non-descendant section's. Both bounds are line
// starts, so a replacement can never disturb a neighboring heading marker.
func ownSectionContentRange(source []byte, mirror *MirrorJSON, section *Section) (int, int) {
	_, start := lineBounds(source, section.HeadingRange.StartByte)
	end := section.ContentRange.EndByte
	if len(section.ChildIDs) > 0 {
		firstChild := findEditSection(mirror, section.ChildIDs[0])
		if firstChild != nil {
			childStart, _ := lineBounds(source, firstChild.HeadingRange.StartByte)
			end = childStart
		}
	}
	if end < start {
		end = start
	}
	return start, end
}

var atxHeadingPattern = regexp.MustCompile(`^([ \t]{0,3}#{1,6}[ \t]*)(.*?)([ \t]+#+[ \t]*)?(\r?\n?)$`)

func renameATXHeadingLine(line []byte, title string) ([]byte, error) {
	matches := atxHeadingPattern.FindSubmatch(line)
	if matches == nil {
		return nil, fmt.Errorf("only ATX headings are supported for section rename")
	}
	var out bytes.Buffer
	out.Write(matches[1])
	out.WriteString(title)
	if len(matches[3]) > 0 {
		out.Write(matches[3])
	}
	out.Write(matches[4])
	return out.Bytes(), nil
}

func adjustHeadingLevels(source []byte, delta int) []byte {
	if delta == 0 {
		return source
	}
	lines := bytes.SplitAfter(source, []byte("\n"))
	var out bytes.Buffer
	for _, line := range lines {
		out.Write(adjustHeadingLine(line, delta))
	}
	return out.Bytes()
}

func adjustHeadingLine(line []byte, delta int) []byte {
	i := 0
	for i < len(line) && i < 3 && (line[i] == ' ' || line[i] == '\t') {
		i++
	}
	hashStart := i
	for i < len(line) && line[i] == '#' {
		i++
	}
	hashCount := i - hashStart
	if hashCount == 0 || hashCount > 6 {
		return line
	}
	if i >= len(line) || (line[i] != ' ' && line[i] != '\t') {
		return line
	}
	level := hashCount + delta
	if level < 1 {
		level = 1
	}
	if level > 6 {
		level = 6
	}
	var out bytes.Buffer
	out.Write(line[:hashStart])
	out.WriteString(strings.Repeat("#", level))
	out.Write(line[i:])
	return out.Bytes()
}

func insertAtOffset(source []byte, offset int, content []byte) []byte {
	if len(content) == 0 {
		return source
	}
	insert := normalizeInsertion(source, offset, content)
	return replaceRange(source, offset, offset, insert)
}

func normalizeInsertion(source []byte, offset int, content []byte) []byte {
	content = bytes.TrimRight(content, "\n")
	var out bytes.Buffer
	if offset > 0 && source[offset-1] != '\n' {
		out.WriteByte('\n')
	}
	if offset > 0 && !bytes.HasSuffix(source[:offset], []byte("\n\n")) {
		out.WriteByte('\n')
	}
	out.Write(content)
	out.WriteByte('\n')
	if offset < len(source) && source[offset] != '\n' {
		out.WriteByte('\n')
	}
	return out.Bytes()
}

func replaceRange(source []byte, start int, end int, replacement []byte) []byte {
	if start < 0 {
		start = 0
	}
	if end > len(source) {
		end = len(source)
	}
	out := make([]byte, 0, len(source)-end+start+len(replacement))
	out = append(out, source[:start]...)
	out = append(out, replacement...)
	out = append(out, source[end:]...)
	return out
}

// SectionSpan returns the byte span of one section in source: from the start of
// its heading LINE (so the "###" marker is included) through the end of its
// content. With withDescendants the span covers the whole subtree; without it
// the span stops at the start of the first child's heading line. Both bounds are
// line starts, which is what makes a splice on this span leave neighboring
// headings intact.
func SectionSpan(source []byte, mirror *MirrorJSON, section *Section, withDescendants bool) (int, int) {
	if section == nil {
		return 0, 0
	}
	start, _ := lineBounds(source, section.HeadingRange.StartByte)
	end := section.ContentRange.EndByte
	if !withDescendants && len(section.ChildIDs) > 0 {
		if firstChild := findEditSection(mirror, section.ChildIDs[0]); firstChild != nil {
			end, _ = lineBounds(source, firstChild.HeadingRange.StartByte)
		}
	}
	if end > len(source) {
		end = len(source)
	}
	if end < start {
		end = start
	}
	return start, end
}

func lineBounds(source []byte, offset int) (int, int) {
	if offset < 0 {
		offset = 0
	}
	if offset > len(source) {
		offset = len(source)
	}
	start := offset
	for start > 0 && source[start-1] != '\n' {
		start--
	}
	end := offset
	for end < len(source) && source[end] != '\n' {
		end++
	}
	if end < len(source) {
		end++
	}
	return start, end
}

func findEditSection(mirror *MirrorJSON, id string) *Section {
	if mirror == nil || id == "" {
		return nil
	}
	for i := range mirror.Sections {
		if mirror.Sections[i].ID == id {
			return &mirror.Sections[i]
		}
	}
	return nil
}

func findEditBlock(blocks []Block, id string) *Block {
	if id == "" {
		return nil
	}
	for i := range blocks {
		if blocks[i].ID == id {
			return &blocks[i]
		}
		if child := findEditBlock(blocks[i].Children, id); child != nil {
			return child
		}
	}
	return nil
}

func isDescendantID(mirror *MirrorJSON, candidateID string, ancestorID string) bool {
	candidate := findEditSection(mirror, candidateID)
	for candidate != nil && candidate.ParentID != "" {
		if candidate.ParentID == ancestorID {
			return true
		}
		candidate = findEditSection(mirror, candidate.ParentID)
	}
	return false
}
