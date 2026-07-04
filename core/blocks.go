package core

import (
	"github.com/yuin/goldmark/ast"
	gast "github.com/yuin/goldmark/extension/ast"
)

type blockBuilder struct {
	source   []byte
	filePath string
	counter  int
}

func buildBlocks(doc ast.Node, sections []Section, source []byte, filePath string) []Block {
	bb := &blockBuilder{
		source:   source,
		filePath: filePath,
	}

	sectionIndex := buildSectionIndex(sections, source)
	var blocks []Block

	for child := doc.FirstChild(); child != nil; child = child.NextSibling() {
		sectionID := sectionIndex.sectionFor(child, source)
		block := bb.buildBlock(child, sectionID)
		if block != nil {
			blocks = append(blocks, *block)
		}
	}
	return blocks
}

func (bb *blockBuilder) buildBlock(node ast.Node, sectionID string) *Block {
	blockType := bb.nodeType(node)
	if blockType == "" {
		return nil
	}

	start, end := nodeByteRange(node, bb.source)
	r := computeRange(bb.source, start, end)

	bb.counter++
	id := DeriveBlockID(bb.filePath, sectionID, blockType, bb.counter)

	block := &Block{
		ID:        id,
		SectionID: sectionID,
		Type:      blockType,
		Range:     r,
		Status:    StatusActive,
	}

	if start < end {
		block.TextHash = ContentHash(bb.source[start:end])
	}

	if node.Kind() == ast.KindList {
		list := node.(*ast.List)
		ordered := list.IsOrdered()
		block.Ordered = &ordered
	}

	if bb.isContainer(node) {
		for child := node.FirstChild(); child != nil; child = child.NextSibling() {
			childBlock := bb.buildBlock(child, sectionID)
			if childBlock != nil {
				block.Children = append(block.Children, *childBlock)
			}
		}
	}

	return block
}

func (bb *blockBuilder) nodeType(node ast.Node) string {
	switch node.Kind() {
	case ast.KindHeading:
		return "heading"
	case ast.KindParagraph:
		return "paragraph"
	case ast.KindList:
		return "list"
	case ast.KindListItem:
		return "list_item"
	case ast.KindBlockquote:
		return "blockquote"
	case ast.KindFencedCodeBlock, ast.KindCodeBlock:
		return "code_block"
	case ast.KindHTMLBlock:
		return "html_block"
	case ast.KindThematicBreak:
		return "thematic_break"
	}

	// GFM extensions
	switch node.Kind() {
	case gast.KindTable:
		return "table"
	case gast.KindTableRow, gast.KindTableHeader:
		return "table_row"
	case gast.KindTableCell:
		return "table_cell"
	}

	return ""
}

func (bb *blockBuilder) isContainer(node ast.Node) bool {
	switch node.Kind() {
	case ast.KindList, ast.KindListItem, ast.KindBlockquote:
		return true
	}
	switch node.Kind() {
	case gast.KindTable, gast.KindTableRow, gast.KindTableHeader:
		return true
	}
	return false
}

type sectionLookup struct {
	sections []Section
}

func buildSectionIndex(sections []Section, source []byte) *sectionLookup {
	return &sectionLookup{sections: sections}
}

func (sl *sectionLookup) sectionFor(node ast.Node, source []byte) string {
	start, _ := nodeByteRange(node, source)
	var best *Section
	for i := range sl.sections {
		s := &sl.sections[i]
		if start >= s.HeadingRange.StartByte {
			best = s
		}
	}
	if best != nil {
		return best.ID
	}
	return ""
}
