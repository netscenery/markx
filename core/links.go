package core

import (
	"strings"

	"github.com/yuin/goldmark/ast"
)

type linkBuilder struct {
	source   []byte
	filePath string
	sections []Section
	blocks   []Block
	links    []Link
	counter  int
}

func buildLinks(doc ast.Node, sections []Section, blocks []Block, source []byte, filePath string) []Link {
	lb := &linkBuilder{
		source:   source,
		filePath: filePath,
		sections: sections,
		blocks:   blocks,
	}
	lb.walk(doc)
	if lb.links == nil {
		return []Link{}
	}
	return lb.links
}

func (lb *linkBuilder) walk(node ast.Node) {
	ast.Walk(node, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}

		switch n.Kind() {
		case ast.KindLink:
			lb.addLink(n.(*ast.Link))
		case ast.KindAutoLink:
			lb.addAutoLink(n.(*ast.AutoLink))
		case ast.KindImage:
			lb.addImage(n.(*ast.Image))
		}
		return ast.WalkContinue, nil
	})
}

func (lb *linkBuilder) addLink(link *ast.Link) {
	href := string(link.Destination)
	text := lb.inlineText(link)
	start, end := lb.linkRange(link)
	r := computeRange(lb.source, start, end)

	blockID, sectionID := lb.findContainingBlock(start)
	lb.counter++
	id := DeriveLinkID(lb.filePath, blockID, href, lb.counter)

	l := Link{
		ID:              id,
		SourceBlockID:   blockID,
		SourceSectionID: sectionID,
		Range:           r,
		Text:            text,
		Href:            href,
		Kind:            LinkKindMarkdown,
		Status:          StatusActive,
	}

	l.Target = lb.resolveTarget(href)
	lb.links = append(lb.links, l)
}

func (lb *linkBuilder) addAutoLink(link *ast.AutoLink) {
	href := string(link.URL(lb.source))
	start, end := nodeByteRange(link, lb.source)
	r := computeRange(lb.source, start, end)

	blockID, sectionID := lb.findContainingBlock(start)
	lb.counter++
	id := DeriveLinkID(lb.filePath, blockID, href, lb.counter)

	l := Link{
		ID:              id,
		SourceBlockID:   blockID,
		SourceSectionID: sectionID,
		Range:           r,
		Text:            href,
		Href:            href,
		Kind:            LinkKindAutolink,
		Status:          StatusActive,
		Target:          &LinkTarget{Kind: TargetKindExternal},
	}
	lb.links = append(lb.links, l)
}

func (lb *linkBuilder) addImage(img *ast.Image) {
	href := string(img.Destination)
	text := string(img.Text(lb.source))
	start, end := lb.linkRange(img)
	r := computeRange(lb.source, start, end)

	blockID, sectionID := lb.findContainingBlock(start)
	lb.counter++
	id := DeriveLinkID(lb.filePath, blockID, href, lb.counter)

	l := Link{
		ID:              id,
		SourceBlockID:   blockID,
		SourceSectionID: sectionID,
		Range:           r,
		Text:            text,
		Href:            href,
		Kind:            LinkKindImage,
		Status:          StatusActive,
		Target:          &LinkTarget{Kind: TargetKindExternal},
	}
	lb.links = append(lb.links, l)
}

func (lb *linkBuilder) resolveTarget(href string) *LinkTarget {
	if strings.HasPrefix(href, "#") {
		anchor := strings.TrimPrefix(href, "#")
		for _, s := range lb.sections {
			if Slugify(s.Title) == anchor {
				return &LinkTarget{
					Kind:      TargetKindSection,
					SectionID: s.ID,
					Path:      lb.filePath,
				}
			}
		}
		return nil // broken link, no target
	}

	if strings.Contains(href, ".md") {
		parts := strings.SplitN(href, "#", 2)
		target := &LinkTarget{
			Kind: TargetKindSection,
			Path: parts[0],
		}
		return target
	}

	return &LinkTarget{Kind: TargetKindExternal}
}

func (lb *linkBuilder) inlineText(node ast.Node) string {
	var b strings.Builder
	for child := node.FirstChild(); child != nil; child = child.NextSibling() {
		if t, ok := child.(*ast.Text); ok {
			b.Write(t.Segment.Value(lb.source))
		}
	}
	return b.String()
}

func (lb *linkBuilder) linkRange(node ast.Node) (int, int) {
	start, end := nodeByteRange(node, lb.source)

	// Extend backward to include `[` or `![`
	if start > 0 && lb.source[start-1] == '[' {
		start--
	}
	if start > 0 && lb.source[start-1] == '!' {
		start--
	}

	return start, end
}

func (lb *linkBuilder) findContainingBlock(offset int) (blockID, sectionID string) {
	var search func(blocks []Block)
	search = func(blocks []Block) {
		for i := range blocks {
			b := &blocks[i]
			if offset >= b.Range.StartByte && offset < b.Range.EndByte {
				blockID = b.ID
				sectionID = b.SectionID
				if len(b.Children) > 0 {
					search(b.Children)
				}
			}
		}
	}
	search(lb.blocks)
	return
}
