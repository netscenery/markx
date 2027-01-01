package convert

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"unicode"
)

func importDOCXBuiltin(source []byte, assetsDir, outPath string) (string, ImportSummary, []Diagnostic, error) {
	zr, err := zip.NewReader(bytes.NewReader(source), int64(len(source)))
	if err != nil {
		return "", ImportSummary{}, nil, fmt.Errorf("opening .docx archive: %w", err)
	}
	files := map[string]*zip.File{}
	for _, f := range zr.File {
		files[normalizeZipName(f.Name)] = f
	}
	docFile := files["word/document.xml"]
	if docFile == nil {
		return "", ImportSummary{}, nil, fmt.Errorf("docx is missing word/document.xml")
	}
	docTree, err := readZipXML(docFile)
	if err != nil {
		return "", ImportSummary{}, nil, fmt.Errorf("parsing word/document.xml: %w", err)
	}

	imp := &docxImporter{
		files:     files,
		assetsDir: assetsDir,
		outPath:   outPath,
		rels:      map[string]docxRelTarget{},
		styles:    map[string]docxStyle{},
		nums:      map[string]map[int]string{},
		mediaUsed: map[string]string{},
		seenDiag:  map[string]bool{},
	}
	if rels := files["word/_rels/document.xml.rels"]; rels != nil {
		if tree, err := readZipXML(rels); err == nil {
			imp.loadRels(tree)
		}
	}
	if styles := files["word/styles.xml"]; styles != nil {
		if tree, err := readZipXML(styles); err == nil {
			imp.loadStyles(tree)
		}
	}
	if numbering := files["word/numbering.xml"]; numbering != nil {
		if tree, err := readZipXML(numbering); err == nil {
			imp.loadNumbering(tree)
		}
	}
	if files["word/footnotes.xml"] != nil {
		imp.warnOnce(DiagFootnotes, "footnotes", "footnotes are omitted from Markdown import")
	}
	if files["word/comments.xml"] != nil {
		imp.warnOnce(DiagComments, "comments", "comments are omitted from Markdown import")
	}

	body := docTree.find("body")
	if body == nil {
		body = docTree
	}
	blocks := imp.readBody(body)
	doc := &Document{Blocks: blocks}
	markdown := strings.TrimRight(string(materializeMarkdown(doc)), "\n") + "\n"
	summary := summarizeBlocks(blocks)
	return markdown, summary, imp.diags, nil
}

type docxImporter struct {
	files     map[string]*zip.File
	assetsDir string
	outPath   string
	rels      map[string]docxRelTarget
	styles    map[string]docxStyle
	nums      map[string]map[int]string
	mediaUsed map[string]string
	diags     []Diagnostic
	seenDiag  map[string]bool
	images    int
}

type docxRelTarget struct {
	Target   string
	Type     string
	External bool
}

type docxStyle struct {
	ID         string
	Name       string
	BasedOn    string
	OutlineLvl int
	HasOutline bool
}

type listBuild struct {
	ordered bool
	ilvl    int
	items   []ListItem
}

func (imp *docxImporter) loadRels(tree *xnode) {
	for _, rel := range tree.findAll("Relationship") {
		id := rel.attr("Id")
		if id == "" {
			continue
		}
		imp.rels[id] = docxRelTarget{
			Target:   rel.attr("Target"),
			Type:     rel.attr("Type"),
			External: strings.EqualFold(rel.attr("TargetMode"), "External"),
		}
	}
}

func (imp *docxImporter) loadStyles(tree *xnode) {
	for _, style := range tree.findAll("style") {
		id := style.attr("styleId")
		if id == "" {
			continue
		}
		info := docxStyle{ID: id, OutlineLvl: -1}
		if name := style.child("name"); name != nil {
			info.Name = name.attr("val")
		}
		if based := style.child("basedOn"); based != nil {
			info.BasedOn = based.attr("val")
		}
		if ppr := style.child("pPr"); ppr != nil {
			if lvl := ppr.child("outlineLvl"); lvl != nil {
				if n, err := strconv.Atoi(lvl.attr("val")); err == nil {
					info.OutlineLvl = n
					info.HasOutline = true
				}
			}
		}
		imp.styles[id] = info
	}
}

func (imp *docxImporter) loadNumbering(tree *xnode) {
	abstract := map[string]map[int]string{}
	for _, abs := range tree.findAll("abstractNum") {
		id := abs.attr("abstractNumId")
		levels := map[int]string{}
		for _, lvl := range abs.childrenNamed("lvl") {
			ilvl, _ := strconv.Atoi(lvl.attr("ilvl"))
			fmtVal := "bullet"
			if nf := lvl.child("numFmt"); nf != nil && nf.attr("val") != "" {
				fmtVal = nf.attr("val")
			}
			levels[ilvl] = fmtVal
		}
		abstract[id] = levels
	}
	for _, num := range tree.findAll("num") {
		numID := num.attr("numId")
		absID := ""
		if child := num.child("abstractNumId"); child != nil {
			absID = child.attr("val")
		}
		if levels, ok := abstract[absID]; ok {
			imp.nums[numID] = levels
		}
	}
}

func (imp *docxImporter) readBody(body *xnode) []Block {
	var blocks []Block
	var lists []listBuild
	var codeLines []string
	var quoteBlocks []Block

	flushLists := func() {
		for len(lists) > 1 {
			lists = closeNestedList(lists)
		}
		if len(lists) == 1 {
			blocks = append(blocks, listsToBlock(lists))
			lists = nil
		}
	}
	flushCode := func() {
		if len(codeLines) == 0 {
			return
		}
		blocks = append(blocks, Block{Kind: "code", Code: strings.Join(codeLines, "\n")})
		codeLines = nil
	}
	flushQuote := func() {
		if len(quoteBlocks) == 0 {
			return
		}
		blocks = append(blocks, Block{Kind: "quote", Children: quoteBlocks})
		quoteBlocks = nil
	}
	flushAll := func() {
		flushLists()
		flushCode()
		flushQuote()
	}

	for _, child := range body.Children {
		switch child.Name {
		case "tbl":
			flushAll()
			if table := imp.readTable(child, false); table != nil {
				blocks = append(blocks, *table)
			}
		case "p":
			imp.noteParagraphFeatures(child)
			styleID := paragraphStyle(child)
			if imp.isCodeStyle(styleID) {
				flushLists()
				flushQuote()
				codeLines = append(codeLines, strings.TrimRight(imp.paragraphText(child), "\n"))
				continue
			}
			flushCode()
			if numID, ilvl, ok := paragraphNumbering(child); ok {
				flushQuote()
				item := ListItem{Inlines: imp.readInlines(child)}
				ordered := imp.listOrdered(numID, ilvl)
				if ilvl == 0 && len(lists) > 0 {
					for len(lists) > 1 {
						lists = closeNestedList(lists)
					}
					if len(lists) == 1 && lists[0].ordered != ordered {
						flushLists()
					}
				}
				lists = appendListItem(lists, ilvl, ordered, item)
				continue
			}
			flushLists()
			if level := imp.headingLevel(child, styleID); level > 0 {
				flushQuote()
				blocks = append(blocks, Block{Kind: "heading", Level: level, Inlines: imp.readInlines(child)})
				continue
			}
			inlines := imp.readInlines(child)
			if imp.isQuoteStyle(styleID) {
				if len(inlines) > 0 {
					quoteBlocks = append(quoteBlocks, Block{Kind: "paragraph", Inlines: inlines})
				}
				continue
			}
			flushQuote()
			if img := soleImage(inlines); img != nil {
				blocks = append(blocks, Block{Kind: "image", Image: img, Inlines: inlines})
				continue
			}
			if len(inlines) == 0 {
				continue
			}
			blocks = append(blocks, Block{Kind: "paragraph", Inlines: inlines})
		case "sectPr", "bookmarkStart", "bookmarkEnd":
			continue
		case "sdt":
			flushAll()
			if content := child.find("sdtContent"); content != nil {
				blocks = append(blocks, imp.readBody(content)...)
			}
			imp.warnOnce(DiagUnsupportedElement, "sdt", "structured document tags were flattened")
		default:
			if child.Name != "" {
				imp.noteUnsupported(child)
			}
		}
	}
	flushAll()
	return blocks
}

func listsToBlock(lists []listBuild) Block {
	if len(lists) == 0 {
		return Block{Kind: "list"}
	}
	root := lists[0]
	block := Block{Kind: "list", Ordered: root.ordered, Start: 1, Items: root.items}
	return block
}

func appendListItem(lists []listBuild, ilvl int, ordered bool, item ListItem) []listBuild {
	if ilvl < 0 {
		ilvl = 0
	}
	for len(lists) > 0 && lists[len(lists)-1].ilvl > ilvl {
		lists = closeNestedList(lists)
	}
	if len(lists) == 0 || lists[len(lists)-1].ilvl < ilvl {
		lists = append(lists, listBuild{ordered: ordered, ilvl: ilvl})
	} else if lists[len(lists)-1].ordered != ordered {
		lists = closeNestedList(lists)
		if len(lists) == 0 || lists[len(lists)-1].ilvl < ilvl {
			lists = append(lists, listBuild{ordered: ordered, ilvl: ilvl})
		}
	}
	top := &lists[len(lists)-1]
	top.items = append(top.items, item)
	return lists
}

func closeNestedList(lists []listBuild) []listBuild {
	if len(lists) < 2 {
		return lists
	}
	nested := lists[len(lists)-1]
	parent := &lists[len(lists)-2]
	if len(parent.items) == 0 {
		parent.items = append(parent.items, ListItem{})
	}
	last := &parent.items[len(parent.items)-1]
	last.Children = append(last.Children, Block{
		Kind:    "list",
		Ordered: nested.ordered,
		Start:   1,
		Items:   nested.items,
	})
	return lists[:len(lists)-1]
}

func (imp *docxImporter) readTable(tbl *xnode, nested bool) *Block {
	if nested {
		imp.warnOnce(DiagNestedTable, "nested_table", "nested tables are flattened to cell text")
	}
	block := &Block{Kind: "table"}
	for _, tr := range tbl.childrenNamed("tr") {
		row := TableRow{}
		if trPr := tr.child("trPr"); trPr != nil && trPr.child("tblHeader") != nil {
			row.Header = true
		}
		for _, tc := range tr.childrenNamed("tc") {
			if tc.find("tbl") != nil {
				imp.warnOnce(DiagNestedTable, "nested_table", "nested tables are flattened to cell text")
			}
			row.Cells = append(row.Cells, imp.cellInlines(tc))
		}
		if len(row.Cells) > 0 {
			block.Rows = append(block.Rows, row)
		}
	}
	if len(block.Rows) == 0 {
		return nil
	}
	if !block.Rows[0].Header {
		block.Rows[0].Header = true
	}
	return block
}

func (imp *docxImporter) cellInlines(tc *xnode) []Inline {
	var parts [][]Inline
	for _, child := range tc.Children {
		switch child.Name {
		case "p":
			inlines := imp.readInlines(child)
			if len(inlines) > 0 {
				parts = append(parts, inlines)
			}
		case "tbl":
			if nested := imp.readTable(child, true); nested != nil {
				parts = append(parts, []Inline{{Kind: "text", Text: tablePlain(nested)}})
			}
		}
	}
	if len(parts) == 0 {
		return nil
	}
	out := parts[0]
	for _, extra := range parts[1:] {
		out = append(out, Inline{Kind: "text", Text: " "})
		out = append(out, extra...)
	}
	return out
}

func tablePlain(block *Block) string {
	var rows []string
	for _, row := range block.Rows {
		var cells []string
		for _, cell := range row.Cells {
			cells = append(cells, inlinesText(cell))
		}
		rows = append(rows, strings.Join(cells, " / "))
	}
	return strings.Join(rows, "; ")
}

func (imp *docxImporter) readInlines(p *xnode) []Inline {
	var out []Inline
	for _, child := range p.Children {
		out = append(out, imp.readInlineNode(child, false, false, false)...)
	}
	return mergeText(out)
}

func (imp *docxImporter) readInlineNode(n *xnode, bold, italic, code bool) []Inline {
	switch n.Name {
	case "pPr", "bookmarkStart", "bookmarkEnd", "proofErr", "commentRangeStart", "commentRangeEnd":
		return nil
	case "hyperlink":
		href := ""
		if id := n.attr("id"); id != "" {
			if rel, ok := imp.rels[id]; ok {
				href = rel.Target
			}
		}
		if href == "" {
			if anchor := n.attr("anchor"); anchor != "" {
				href = "#" + anchor
			}
		}
		children := []Inline{}
		for _, c := range n.Children {
			children = append(children, imp.readInlineNode(c, bold, italic, code)...)
		}
		return []Inline{{Kind: "link", Href: href, Children: mergeText(children)}}
	case "r":
		return imp.readRun(n, bold, italic, code)
	case "ins":
		imp.warnOnce(DiagTrackChanges, "track_changes", "tracked insertions were accepted and deletions were omitted")
		var out []Inline
		for _, c := range n.Children {
			out = append(out, imp.readInlineNode(c, bold, italic, code)...)
		}
		return out
	case "del", "moveFrom":
		imp.warnOnce(DiagTrackChanges, "track_changes", "tracked insertions were accepted and deletions were omitted")
		return nil
	case "moveTo":
		imp.warnOnce(DiagTrackChanges, "track_changes", "tracked insertions were accepted and deletions were omitted")
		var out []Inline
		for _, c := range n.Children {
			out = append(out, imp.readInlineNode(c, bold, italic, code)...)
		}
		return out
	case "commentReference":
		imp.warnOnce(DiagComments, "comments", "comments are omitted from Markdown import")
		return nil
	case "footnoteReference", "endnoteReference":
		imp.warnOnce(DiagFootnotes, "footnotes", "footnotes are omitted from Markdown import")
		return nil
	case "drawing", "pict", "object":
		if img := imp.readImage(n); img != nil {
			return []Inline{{Kind: "image", Image: img, Text: img.Alt}}
		}
		imp.warnOnce(DiagUnsupportedShape, "shape", "complex shapes or drawings were omitted")
		return nil
	case "oMath", "oMathPara":
		imp.warnOnce(DiagEquation, "equation", "equations are omitted from Markdown import")
		text := strings.TrimSpace(n.allText())
		if text == "" {
			return nil
		}
		return []Inline{{Kind: "code", Text: text}}
	default:
		var out []Inline
		for _, c := range n.Children {
			out = append(out, imp.readInlineNode(c, bold, italic, code)...)
		}
		return out
	}
}

func (imp *docxImporter) readRun(r *xnode, bold, italic, code bool) []Inline {
	rPr := r.child("rPr")
	if rPr != nil {
		if on := toggleOn(rPr.child("b")); on != nil {
			bold = *on
		}
		if on := toggleOn(rPr.child("i")); on != nil {
			italic = *on
		}
		if fonts := rPr.child("rFonts"); fonts != nil {
			face := fonts.attr("ascii") + fonts.attr("hAnsi") + fonts.attr("cs")
			if isCodeFont(face) {
				code = true
			}
		}
		if style := rPr.child("rStyle"); style != nil && isCodeStyleName(style.attr("val")) {
			code = true
		}
	}
	var raw []Inline
	for _, child := range r.Children {
		switch child.Name {
		case "rPr":
			continue
		case "t":
			text := child.Text
			if text == "" {
				continue
			}
			raw = append(raw, Inline{Kind: "text", Text: text})
		case "tab":
			raw = append(raw, Inline{Kind: "text", Text: "\t"})
		case "br", "cr":
			raw = append(raw, Inline{Kind: "break"})
		case "drawing", "pict", "object":
			if img := imp.readImage(child); img != nil {
				raw = append(raw, Inline{Kind: "image", Image: img, Text: img.Alt})
			} else {
				imp.warnOnce(DiagUnsupportedShape, "shape", "complex shapes or drawings were omitted")
			}
		case "footnoteReference", "endnoteReference":
			imp.warnOnce(DiagFootnotes, "footnotes", "footnotes are omitted from Markdown import")
		case "commentReference":
			imp.warnOnce(DiagComments, "comments", "comments are omitted from Markdown import")
		case "lastRenderedPageBreak", "softHyphen":
			continue
		default:
			raw = append(raw, imp.readInlineNode(child, bold, italic, code)...)
		}
	}
	return wrapMarks(mergeText(raw), bold, italic, code)
}

func wrapMarks(inlines []Inline, bold, italic, code bool) []Inline {
	if len(inlines) == 0 {
		return nil
	}
	if code {
		text := inlinesText(inlines)
		if text == "" {
			return inlines
		}
		inlines = []Inline{{Kind: "code", Text: text}}
		bold, italic = false, false
	}
	if italic {
		inlines = []Inline{{Kind: "italic", Children: inlines}}
	}
	if bold {
		inlines = []Inline{{Kind: "bold", Children: inlines}}
	}
	return inlines
}

func mergeText(inlines []Inline) []Inline {
	var out []Inline
	for _, in := range inlines {
		if in.Kind == "text" && len(out) > 0 && out[len(out)-1].Kind == "text" {
			out[len(out)-1].Text += in.Text
			continue
		}
		out = append(out, in)
	}
	return out
}

func (imp *docxImporter) readImage(n *xnode) *Image {
	blip := n.find("blip")
	relID := ""
	if blip != nil {
		relID = blip.attr("embed")
		if relID == "" {
			relID = blip.attr("link")
		}
	}
	if relID == "" {
		if imagedata := n.find("imagedata"); imagedata != nil {
			relID = imagedata.attr("id")
		}
	}
	if relID == "" {
		if n.find("blip") != nil || n.find("imagedata") != nil || n.find("docPr") != nil {
			imp.diags = append(imp.diags, warn(DiagMissingMedia, "drawing is missing an image relationship", ""))
		}
		return nil
	}
	rel, ok := imp.rels[relID]
	if !ok {
		imp.warnOnce(DiagMissingMedia, relID, "image relationship "+relID+" is missing")
		return nil
	}
	alt := ""
	if docPr := n.find("docPr"); docPr != nil {
		alt = docPr.attr("descr")
		if alt == "" {
			alt = docPr.attr("name")
		}
	}
	if rel.External {
		return &Image{Href: rel.Target, Alt: alt}
	}
	zipName := resolveWordTarget(rel.Target)
	file := imp.files[zipName]
	if file == nil {
		imp.diags = append(imp.diags, warn(DiagMissingMedia, "missing embedded image "+rel.Target, rel.Target))
		return &Image{Href: rel.Target, Alt: alt}
	}
	data, err := readZipBytes(file)
	if err != nil {
		imp.diags = append(imp.diags, warn(DiagMissingMedia, "missing embedded image "+rel.Target, rel.Target))
		return nil
	}
	name := sanitizeMediaName(path.Base(zipName))
	if existing, ok := imp.mediaUsed[zipName]; ok {
		name = existing
	} else {
		if err := os.MkdirAll(imp.assetsDir, 0755); err != nil {
			imp.diags = append(imp.diags, warn(DiagMissingMedia, err.Error(), rel.Target))
			return nil
		}
		dest := filepath.Join(imp.assetsDir, name)
		if err := os.WriteFile(dest, data, 0644); err != nil {
			imp.diags = append(imp.diags, warn(DiagMissingMedia, err.Error(), rel.Target))
			return nil
		}
		imp.mediaUsed[zipName] = name
		imp.images++
	}
	href := filepath.ToSlash(filepath.Join(filepath.Base(imp.assetsDir), name))
	mime := imageMIME(name, data)
	if mime == "" {
		imp.diags = append(imp.diags, warn(DiagUnsupportedImage, "extracted "+name+" with limited Markdown preview support", href))
	}
	return &Image{Href: href, Alt: alt, Path: filepath.Join(imp.assetsDir, name), Data: data, MIME: mime}
}

func (imp *docxImporter) headingLevel(p *xnode, styleID string) int {
	if level := headingLevelFromStyle(styleID); level > 0 {
		return level
	}
	if style, ok := imp.styles[styleID]; ok {
		if level := headingLevelFromStyle(style.Name); level > 0 {
			return level
		}
		if style.HasOutline && style.OutlineLvl >= 0 && style.OutlineLvl <= 5 {
			return style.OutlineLvl + 1
		}
		if style.BasedOn != "" {
			if level := imp.headingLevelFromStyleID(style.BasedOn, 0); level > 0 {
				return level
			}
		}
	}
	if pPr := p.child("pPr"); pPr != nil {
		if lvl := pPr.child("outlineLvl"); lvl != nil {
			if n, err := strconv.Atoi(lvl.attr("val")); err == nil && n >= 0 && n <= 5 {
				return n + 1
			}
		}
	}
	return 0
}

func (imp *docxImporter) headingLevelFromStyleID(styleID string, depth int) int {
	if depth > 8 {
		return 0
	}
	if level := headingLevelFromStyle(styleID); level > 0 {
		return level
	}
	style, ok := imp.styles[styleID]
	if !ok {
		return 0
	}
	if level := headingLevelFromStyle(style.Name); level > 0 {
		return level
	}
	if style.HasOutline && style.OutlineLvl >= 0 && style.OutlineLvl <= 5 {
		return style.OutlineLvl + 1
	}
	if style.BasedOn != "" {
		return imp.headingLevelFromStyleID(style.BasedOn, depth+1)
	}
	return 0
}

func headingLevelFromStyle(style string) int {
	s := strings.ToLower(strings.TrimSpace(style))
	s = strings.ReplaceAll(s, " ", "")
	s = strings.ReplaceAll(s, "-", "")
	switch s {
	case "title":
		return 1
	case "heading1", "1":
		return 1
	case "heading2", "2":
		return 2
	case "heading3", "3":
		return 3
	case "heading4", "4":
		return 4
	case "heading5", "5":
		return 5
	case "heading6", "6":
		return 6
	}
	if strings.HasPrefix(s, "heading") {
		n, err := strconv.Atoi(strings.TrimPrefix(s, "heading"))
		if err == nil && n >= 1 && n <= 6 {
			return n
		}
	}
	return 0
}

func (imp *docxImporter) isQuoteStyle(styleID string) bool {
	if isQuoteStyleName(styleID) {
		return true
	}
	if style, ok := imp.styles[styleID]; ok {
		return isQuoteStyleName(style.Name) || isQuoteStyleName(style.BasedOn)
	}
	return false
}

func (imp *docxImporter) isCodeStyle(styleID string) bool {
	if isCodeStyleName(styleID) {
		return true
	}
	if style, ok := imp.styles[styleID]; ok {
		return isCodeStyleName(style.Name) || isCodeStyleName(style.BasedOn)
	}
	return false
}

func isQuoteStyleName(name string) bool {
	s := strings.ToLower(strings.ReplaceAll(name, " ", ""))
	return s == "quote" || s == "blockquote" || s == "intensequote"
}

func isCodeStyleName(name string) bool {
	s := strings.ToLower(strings.ReplaceAll(name, " ", ""))
	return s == "code" || s == "htmlcode" || s == "sourcecode" || strings.Contains(s, "code")
}

func isCodeFont(face string) bool {
	s := strings.ToLower(face)
	return strings.Contains(s, "consolas") || strings.Contains(s, "courier") || strings.Contains(s, "mono")
}

func (imp *docxImporter) listOrdered(numID string, ilvl int) bool {
	if levels, ok := imp.nums[numID]; ok {
		fmtVal := levels[ilvl]
		if fmtVal == "" {
			fmtVal = levels[0]
		}
		return fmtVal != "" && fmtVal != "bullet" && fmtVal != "none"
	}
	// MarkX export uses numId 1 for bullets and 2 for ordered lists.
	return numID == "2"
}

func (imp *docxImporter) paragraphText(p *xnode) string {
	return inlinesText(imp.readInlines(p))
}

func (imp *docxImporter) noteParagraphFeatures(p *xnode) {
	if p.find("ins") != nil || p.find("del") != nil || p.find("moveFrom") != nil || p.find("moveTo") != nil {
		imp.warnOnce(DiagTrackChanges, "track_changes", "tracked insertions were accepted and deletions were omitted")
	}
	if p.find("footnoteReference") != nil || p.find("endnoteReference") != nil {
		imp.warnOnce(DiagFootnotes, "footnotes", "footnotes are omitted from Markdown import")
	}
}

func (imp *docxImporter) noteUnsupported(n *xnode) {
	switch n.Name {
	case "sdt", "customXml":
		imp.warnOnce(DiagUnsupportedElement, n.Name, "structured document tags were flattened to text where possible")
	case "txbxContent":
		imp.warnOnce(DiagUnsupportedShape, "textbox", "text boxes were omitted")
	}
}

func (imp *docxImporter) warnOnce(code, key, message string) {
	id := code + ":" + key
	if imp.seenDiag[id] {
		return
	}
	imp.seenDiag[id] = true
	imp.diags = append(imp.diags, warn(code, message, key))
}

func paragraphStyle(p *xnode) string {
	if pPr := p.child("pPr"); pPr != nil {
		if style := pPr.child("pStyle"); style != nil {
			return style.attr("val")
		}
	}
	return ""
}

func paragraphNumbering(p *xnode) (string, int, bool) {
	pPr := p.child("pPr")
	if pPr == nil {
		return "", 0, false
	}
	numPr := pPr.child("numPr")
	if numPr == nil {
		return "", 0, false
	}
	numID := ""
	ilvl := 0
	if n := numPr.child("numId"); n != nil {
		numID = n.attr("val")
	}
	if n := numPr.child("ilvl"); n != nil {
		ilvl, _ = strconv.Atoi(n.attr("val"))
	}
	if numID == "" || numID == "0" {
		return "", 0, false
	}
	return numID, ilvl, true
}

func toggleOn(n *xnode) *bool {
	if n == nil {
		return nil
	}
	val := strings.ToLower(n.attr("val"))
	off := val == "0" || val == "false" || val == "off"
	on := !off
	return &on
}

func summarizeBlocks(blocks []Block) ImportSummary {
	var summary ImportSummary
	var walk func([]Block)
	walk = func(blocks []Block) {
		for _, block := range blocks {
			switch block.Kind {
			case "heading":
				summary.Headings++
			case "table":
				summary.Tables++
			case "image":
				summary.Images++
			}
			if block.Kind != "image" {
				for _, in := range block.Inlines {
					summary.Images += countInlineImages(in)
				}
			}
			for _, item := range block.Items {
				for _, in := range item.Inlines {
					summary.Images += countInlineImages(in)
				}
				walk(item.Children)
			}
			for _, row := range block.Rows {
				for _, cell := range row.Cells {
					for _, in := range cell {
						summary.Images += countInlineImages(in)
					}
				}
			}
			walk(block.Children)
		}
	}
	walk(blocks)
	return summary
}

func countInlineImages(in Inline) int {
	n := 0
	if in.Kind == "image" && in.Image != nil {
		n++
	}
	for _, child := range in.Children {
		n += countInlineImages(child)
	}
	return n
}

func readZipXML(f *zip.File) (*xnode, error) {
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	return parseXMLTree(rc)
}

func readZipBytes(f *zip.File) ([]byte, error) {
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	return io.ReadAll(rc)
}

func normalizeZipName(name string) string {
	name = strings.ReplaceAll(name, "\\", "/")
	return strings.TrimPrefix(name, "/")
}

func resolveWordTarget(target string) string {
	target = strings.ReplaceAll(target, "\\", "/")
	target = strings.TrimPrefix(target, "/")
	if strings.HasPrefix(target, "word/") {
		return target
	}
	return path.Clean("word/" + target)
}

func sanitizeMediaName(name string) string {
	name = path.Base(strings.ReplaceAll(name, "\\", "/"))
	name = strings.TrimSpace(name)
	if name == "" || name == "." || name == ".." {
		return "image.bin"
	}
	var b strings.Builder
	for _, r := range name {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || r == '.' || r == '-' || r == '_' {
			b.WriteRune(r)
			continue
		}
		b.WriteByte('_')
	}
	return b.String()
}
