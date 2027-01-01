package convert

import (
	"archive/zip"
	"bytes"
	"fmt"
	"path/filepath"
	"strings"
	"time"
)

func writeDOCX(doc *Document) ([]byte, []Diagnostic, error) {
	w := &docxWriter{doc: doc}
	w.collectImages(doc.Blocks)

	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	files := map[string][]byte{
		"[Content_Types].xml":          []byte(w.contentTypes()),
		"_rels/.rels":                  []byte(docxRootRels),
		"docProps/core.xml":            []byte(w.coreProps()),
		"docProps/app.xml":             []byte(docxAppProps),
		"word/styles.xml":              []byte(docxStyles),
		"word/numbering.xml":           []byte(docxNumbering),
		"word/document.xml":            []byte(w.documentXML()),
		"word/_rels/document.xml.rels": []byte(w.documentRels()),
	}
	for name, data := range files {
		if err := zipWrite(zw, name, data); err != nil {
			return nil, w.diags, err
		}
	}
	for _, img := range w.images {
		if err := zipWrite(zw, "word/media/"+img.mediaName, img.Data); err != nil {
			return nil, w.diags, err
		}
	}
	if err := zw.Close(); err != nil {
		return nil, w.diags, err
	}
	return buf.Bytes(), w.diags, nil
}

type docxWriter struct {
	doc     *Document
	images  []docxImage
	rels    []docxRel
	nextRel int
	diags   []Diagnostic
}

type docxImage struct {
	*Image
	relID     string
	mediaName string
}

type docxRel struct {
	ID       string
	Type     string
	Target   string
	External bool
}

func (w *docxWriter) collectImages(blocks []Block) {
	w.nextRel = 3 // rId1 styles, rId2 numbering
	var walk func([]Block)
	walk = func(blocks []Block) {
		for _, block := range blocks {
			w.collectInlineImages(block.Inlines)
			if block.Image != nil {
				w.addImage(block.Image)
			}
			for _, item := range block.Items {
				w.collectInlineImages(item.Inlines)
				walk(item.Children)
			}
			for _, row := range block.Rows {
				for _, cell := range row.Cells {
					w.collectInlineImages(cell)
				}
			}
			walk(block.Children)
		}
	}
	walk(blocks)
}

func (w *docxWriter) collectInlineImages(inlines []Inline) {
	for _, in := range inlines {
		if in.Image != nil {
			w.addImage(in.Image)
		}
		w.collectInlineImages(in.Children)
	}
}

func (w *docxWriter) addImage(img *Image) {
	if img == nil || len(img.Data) == 0 {
		return
	}
	for _, existing := range w.images {
		if existing.Image == img {
			return
		}
	}
	ext := ".png"
	switch img.MIME {
	case "image/jpeg":
		ext = ".jpeg"
	case "image/gif":
		ext = ".gif"
	}
	w.nextRel++
	relID := fmt.Sprintf("rId%d", w.nextRel)
	name := fmt.Sprintf("image%d%s", len(w.images)+1, ext)
	w.images = append(w.images, docxImage{Image: img, relID: relID, mediaName: name})
	w.rels = append(w.rels, docxRel{
		ID:     relID,
		Type:   "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image",
		Target: "media/" + name,
	})
}

func (w *docxWriter) addHyperlink(href string) string {
	for _, rel := range w.rels {
		if rel.External && rel.Target == href {
			return rel.ID
		}
	}
	w.nextRel++
	relID := fmt.Sprintf("rId%d", w.nextRel)
	w.rels = append(w.rels, docxRel{
		ID:       relID,
		Type:     "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
		Target:   href,
		External: true,
	})
	return relID
}

func (w *docxWriter) imageRel(img *Image) string {
	for _, existing := range w.images {
		if existing.Image == img {
			return existing.relID
		}
	}
	return ""
}

func (w *docxWriter) documentXML() string {
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`)
	b.WriteString(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">`)
	b.WriteString(`<w:body>`)
	w.writeBlocks(&b, w.doc.Blocks, 0)
	b.WriteString(`<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>`)
	b.WriteString(`</w:body></w:document>`)
	return b.String()
}

func (w *docxWriter) writeBlocks(b *strings.Builder, blocks []Block, listLevel int) {
	for _, block := range blocks {
		switch block.Kind {
		case "heading":
			level := block.Level
			if level < 1 {
				level = 1
			}
			if level > 6 {
				level = 6
			}
			fmt.Fprintf(b, `<w:p><w:pPr><w:pStyle w:val="Heading%d"/></w:pPr>`, level)
			w.writeInlines(b, []Inline{{Kind: "text", Text: headingLabel(block)}}, false, false)
			b.WriteString(`</w:p>`)
		case "paragraph":
			b.WriteString(`<w:p>`)
			w.writeInlines(b, block.Inlines, false, false)
			b.WriteString(`</w:p>`)
		case "quote":
			for _, child := range block.Children {
				if child.Kind == "paragraph" || child.Kind == "heading" {
					b.WriteString(`<w:p><w:pPr><w:pStyle w:val="Quote"/></w:pPr>`)
					if child.Kind == "heading" {
						w.writeInlines(b, []Inline{{Kind: "text", Text: headingLabel(child)}}, false, false)
					} else {
						w.writeInlines(b, child.Inlines, false, false)
					}
					b.WriteString(`</w:p>`)
				} else {
					w.writeBlocks(b, []Block{child}, listLevel)
				}
			}
		case "code":
			for _, line := range strings.Split(block.Code, "\n") {
				b.WriteString(`<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr>`)
				b.WriteString(`<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/></w:rPr>`)
				fmt.Fprintf(b, `<w:t xml:space="preserve">%s</w:t></w:r></w:p>`, xmlEscape(line))
			}
		case "list":
			for _, item := range block.Items {
				labelInlines := item.Inlines
				if item.Task != nil {
					mark := "☐ "
					if *item.Task {
						mark = "☑ "
					}
					labelInlines = append([]Inline{{Kind: "text", Text: mark}}, labelInlines...)
				}
				ilvl := listLevel
				if ilvl > 8 {
					ilvl = 8
				}
				fmt.Fprintf(b, `<w:p><w:pPr><w:numPr><w:ilvl w:val="%d"/><w:numId w:val="%d"/></w:numPr></w:pPr>`, ilvl, listNumID(block.Ordered))
				w.writeInlines(b, labelInlines, false, false)
				b.WriteString(`</w:p>`)
				if len(item.Children) > 0 {
					w.writeBlocks(b, item.Children, listLevel+1)
				}
			}
		case "table":
			w.writeTable(b, block)
		case "image":
			b.WriteString(`<w:p>`)
			w.writeImage(b, block.Image)
			b.WriteString(`</w:p>`)
		case "hr":
			b.WriteString(`<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="A0A0A0"/></w:pBdr></w:pPr></w:p>`)
		}
	}
}

func listNumID(ordered bool) int {
	if ordered {
		return 2
	}
	return 1
}

func (w *docxWriter) writeTable(b *strings.Builder, block Block) {
	cols := 1
	for _, row := range block.Rows {
		if len(row.Cells) > cols {
			cols = len(row.Cells)
		}
	}
	b.WriteString(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>`)
	for _, edge := range []string{"top", "left", "bottom", "right", "insideH", "insideV"} {
		fmt.Fprintf(b, `<w:%s w:val="single" w:sz="4" w:space="0" w:color="B0B0B0"/>`, edge)
	}
	b.WriteString(`</w:tblBorders></w:tblPr><w:tblGrid>`)
	width := 9000 / cols
	for i := 0; i < cols; i++ {
		fmt.Fprintf(b, `<w:gridCol w:w="%d"/>`, width)
	}
	b.WriteString(`</w:tblGrid>`)
	for _, row := range block.Rows {
		b.WriteString(`<w:tr>`)
		for i := 0; i < cols; i++ {
			b.WriteString(`<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/>`)
			if row.Header {
				b.WriteString(`<w:shd w:val="clear" w:fill="F2F2F2"/>`)
			}
			b.WriteString(`</w:tcPr><w:p>`)
			if i < len(row.Cells) {
				w.writeInlines(b, row.Cells[i], row.Header, false)
			}
			b.WriteString(`</w:p></w:tc>`)
		}
		b.WriteString(`</w:tr>`)
	}
	b.WriteString(`</w:tbl>`)
}

func (w *docxWriter) writeInlines(b *strings.Builder, inlines []Inline, bold, italic bool) {
	for _, in := range inlines {
		switch in.Kind {
		case "text":
			w.writeRun(b, in.Text, bold, italic, false)
		case "code":
			w.writeRun(b, in.Text, bold, italic, true)
		case "bold":
			w.writeInlines(b, in.Children, true, italic)
		case "italic":
			w.writeInlines(b, in.Children, bold, true)
		case "link":
			text := in.Text
			if text == "" {
				text = inlinesText(in.Children)
			}
			if in.Href != "" {
				relID := w.addHyperlink(in.Href)
				fmt.Fprintf(b, `<w:hyperlink r:id="%s">`, relID)
				if len(in.Children) > 0 {
					w.writeInlines(b, in.Children, bold, italic)
				} else {
					w.writeRun(b, text, bold, italic, false)
				}
				b.WriteString(`</w:hyperlink>`)
			} else if len(in.Children) > 0 {
				w.writeInlines(b, in.Children, bold, italic)
			} else {
				w.writeRun(b, text, bold, italic, false)
			}
		case "image":
			w.writeImage(b, in.Image)
		case "break":
			b.WriteString(`<w:r><w:br/></w:r>`)
		default:
			w.writeInlines(b, in.Children, bold, italic)
		}
	}
}

func (w *docxWriter) writeRun(b *strings.Builder, text string, bold, italic, code bool) {
	if text == "" {
		return
	}
	b.WriteString(`<w:r><w:rPr>`)
	if bold {
		b.WriteString(`<w:b/>`)
	}
	if italic {
		b.WriteString(`<w:i/>`)
	}
	if code {
		b.WriteString(`<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/>`)
	}
	b.WriteString(`</w:rPr>`)
	fmt.Fprintf(b, `<w:t xml:space="preserve">%s</w:t></w:r>`, xmlEscape(text))
}

func (w *docxWriter) writeImage(b *strings.Builder, img *Image) {
	if img == nil {
		return
	}
	rel := w.imageRel(img)
	if rel == "" {
		alt := img.Alt
		if alt == "" {
			alt = img.Href
		}
		w.writeRun(b, "["+alt+"]", false, true, false)
		return
	}
	cx, cy := imageEMU(img)
	docID := len(w.images) + 1
	label := img.Alt
	if label == "" {
		label = filepath.Base(img.Href)
	}
	fmt.Fprintf(b, `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="%d" cy="%d"/><wp:docPr id="%d" name="%s" descr="%s"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="%s"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="%s"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="%d" cy="%d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
		cx, cy, docID, xmlEscape(label), xmlEscape(label), xmlEscape(label), rel, cx, cy)
}

func imageEMU(img *Image) (int, int) {
	w, h := img.Width, img.Height
	if w <= 0 {
		w = 320
	}
	if h <= 0 {
		h = 240
	}
	maxW := 5486400 // 6 inches
	cx := w * 9525
	cy := h * 9525
	if cx > maxW {
		cy = cy * maxW / cx
		cx = maxW
	}
	return cx, cy
}

func (w *docxWriter) contentTypes() string {
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`)
	b.WriteString(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`)
	b.WriteString(`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`)
	b.WriteString(`<Default Extension="xml" ContentType="application/xml"/>`)
	b.WriteString(`<Default Extension="png" ContentType="image/png"/>`)
	b.WriteString(`<Default Extension="jpeg" ContentType="image/jpeg"/>`)
	b.WriteString(`<Default Extension="gif" ContentType="image/gif"/>`)
	b.WriteString(`<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>`)
	b.WriteString(`<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>`)
	b.WriteString(`<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>`)
	b.WriteString(`<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`)
	b.WriteString(`<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>`)
	b.WriteString(`</Types>`)
	return b.String()
}

func (w *docxWriter) documentRels() string {
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`)
	b.WriteString(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`)
	b.WriteString(`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`)
	b.WriteString(`<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>`)
	for _, rel := range w.rels {
		if rel.External {
			fmt.Fprintf(&b, `<Relationship Id="%s" Type="%s" Target="%s" TargetMode="External"/>`, rel.ID, rel.Type, xmlEscape(rel.Target))
			continue
		}
		fmt.Fprintf(&b, `<Relationship Id="%s" Type="%s" Target="%s"/>`, rel.ID, rel.Type, xmlEscape(rel.Target))
	}
	b.WriteString(`</Relationships>`)
	return b.String()
}

func (w *docxWriter) coreProps() string {
	title := xmlEscape(w.doc.Title)
	if title == "" {
		title = "Untitled"
	}
	now := time.Now().UTC().Format(time.RFC3339)
	return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
		`<dc:title>` + title + `</dc:title><dc:creator>MarkX</dc:creator>` +
		`<dcterms:created xsi:type="dcterms:W3CDTF">` + now + `</dcterms:created>` +
		`</cp:coreProperties>`
}

func zipWrite(zw *zip.Writer, name string, data []byte) error {
	h := &zip.FileHeader{Name: name, Method: zip.Deflate}
	h.SetModTime(time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC))
	f, err := zw.CreateHeader(h)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	return err
}

func xmlEscape(s string) string {
	replacer := strings.NewReplacer(
		`&`, "&amp;",
		`<`, "&lt;",
		`>`, "&gt;",
		`"`, "&quot;",
		`'`, "&apos;",
	)
	return replacer.Replace(s)
}

const docxRootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`

const docxAppProps = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
<Application>MarkX</Application>
</Properties>`

const docxStyles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:rPr><w:sz w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:outlineLvl w:val="0"/><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:outlineLvl w:val="1"/><w:spacing w:before="200" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:outlineLvl w:val="2"/><w:spacing w:before="160" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:outlineLvl w:val="3"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading5"><w:name w:val="heading 5"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:outlineLvl w:val="4"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading6"><w:name w:val="heading 6"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:outlineLvl w:val="5"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720"/></w:pPr><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:fill="F5F5F5"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/></w:rPr></w:style>
</w:styles>`

const docxNumbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:abstractNum w:abstractNumId="1">
<w:multiLevelType w:val="hybridMultilevel"/>
<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>
<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="◦"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr></w:lvl>
<w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="▪"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="2160" w:hanging="360"/></w:pPr></w:lvl>
</w:abstractNum>
<w:abstractNum w:abstractNumId="2">
<w:multiLevelType w:val="hybridMultilevel"/>
<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>
<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%2."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr></w:lvl>
<w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%3."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="2160" w:hanging="360"/></w:pPr></w:lvl>
</w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num>
</w:numbering>`
