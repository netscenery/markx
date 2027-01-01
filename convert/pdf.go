package convert

import (
	"bytes"
	"compress/zlib"
	"fmt"
	"image"
	"image/color"
	_ "image/gif"
	"image/jpeg"
	_ "image/png"
	"strings"
	"unicode"
)

const (
	pdfPageWidth  = 595.28
	pdfPageHeight = 841.89
	pdfMargin     = 54.0
)

func writePDF(doc *Document) ([]byte, []Diagnostic, error) {
	w := &pdfDoc{doc: doc}
	w.prepareFonts()
	w.layout()
	data, err := w.render()
	return data, w.diags, err
}

type pdfDoc struct {
	doc     *Document
	unicode *pdfFont
	useUni  bool
	pages   [][]pdfOp
	images  []pdfImage
	diags   []Diagnostic
	y       float64
	pageOps []pdfOp
}

type pdfOp struct {
	kind     string
	x, y     float64
	text     string
	font     string
	size     float64
	width    float64
	height   float64
	image    int
	fillGray float64
}

type pdfImage struct {
	width, height int
	jpeg          []byte
	rgb           []byte
	isJPEG        bool
}

type styledRune struct {
	r      rune
	bold   bool
	italic bool
	code   bool
}

func (w *pdfDoc) prepareFonts() {
	needed := w.doc.runes()
	if !needsUnicodeFont(needed) {
		return
	}
	font, err := loadUnicodeFont(needed)
	if err != nil {
		w.diags = append(w.diags, warn(DiagFontDegraded, "Unicode/CJK text needs a system OpenType or TrueType font; missing glyphs are replaced", w.doc.Path))
		return
	}
	w.unicode = font
	w.useUni = true
	var missing []rune
	for _, r := range needed {
		if unicode.IsSpace(r) || r < 32 {
			continue
		}
		if font.glyph(r) == 0 && r != 0 {
			missing = append(missing, r)
		}
	}
	if len(missing) > 0 {
		w.diags = append(w.diags, warn(DiagFontDegraded, fmt.Sprintf("font %s is missing %d glyphs; those characters are replaced", font.name, len(missing)), font.name))
	}
}

func (w *pdfDoc) layout() {
	w.newPage()
	w.writeBlocks(w.doc.Blocks, pdfMargin, pdfPageWidth-2*pdfMargin)
}

func (w *pdfDoc) newPage() {
	if len(w.pageOps) > 0 {
		w.pages = append(w.pages, w.pageOps)
	}
	w.pageOps = nil
	w.y = pdfPageHeight - pdfMargin
}

func (w *pdfDoc) ensure(height float64) {
	if w.y-height < pdfMargin {
		w.newPage()
	}
}

func (w *pdfDoc) writeBlocks(blocks []Block, x, width float64) {
	for _, block := range blocks {
		switch block.Kind {
		case "heading":
			size := headingSize(block.Level)
			w.y -= size * 0.6
			w.writeWrapped(headingLabel(block), x, width, size, true, false, false, size*1.25)
			w.y -= 6
		case "paragraph":
			w.writeInlineBlock(block.Inlines, x, width, 11, false, false)
			w.y -= 8
		case "quote":
			w.writeBlocks(block.Children, x+16, width-16)
		case "code":
			w.writeCode(block.Code, x, width)
		case "list":
			w.writeList(block, x, width)
		case "table":
			w.writeTable(block, x, width)
		case "image":
			w.writeImage(block.Image, x, width)
		case "hr":
			w.ensure(12)
			w.y -= 8
			w.pageOps = append(w.pageOps, pdfOp{kind: "line", x: x, y: w.y, width: width})
			w.y -= 8
		}
	}
}

func headingSize(level int) float64 {
	switch level {
	case 1:
		return 20
	case 2:
		return 16
	case 3:
		return 13
	default:
		return 12
	}
}

func (w *pdfDoc) writeList(block Block, x, width float64) {
	for i, item := range block.Items {
		marker := "• "
		if block.Ordered {
			marker = fmt.Sprintf("%d. ", block.Start+i)
		}
		if item.Task != nil {
			if *item.Task {
				marker = "[x] "
			} else {
				marker = "[ ] "
			}
		}
		inlines := append([]Inline{{Kind: "text", Text: marker}}, item.Inlines...)
		w.writeInlineBlock(inlines, x+12, width-12, 11, false, false)
		if len(item.Children) > 0 {
			w.writeBlocks(item.Children, x+18, width-18)
		}
	}
	w.y -= 6
}

func (w *pdfDoc) writeCode(code string, x, width float64) {
	lines := strings.Split(code, "\n")
	lineH := 13.0
	for _, line := range lines {
		w.ensure(lineH + 2)
		w.pageOps = append(w.pageOps, pdfOp{kind: "rect", x: x, y: w.y - lineH + 3, width: width, height: lineH, fillGray: 0.95})
		w.drawText(line, x+4, w.y-9, 9, false, false, true)
		w.y -= lineH
	}
	w.y -= 8
}

func (w *pdfDoc) writeTable(block Block, x, width float64) {
	if len(block.Rows) == 0 {
		return
	}
	cols := 1
	for _, row := range block.Rows {
		if len(row.Cells) > cols {
			cols = len(row.Cells)
		}
	}
	colW := width / float64(cols)
	for _, row := range block.Rows {
		cellLines := make([][]string, cols)
		maxLines := 1
		for i := 0; i < cols; i++ {
			text := ""
			if i < len(row.Cells) {
				text = inlinesText(row.Cells[i])
			}
			cellLines[i] = wrapText(text, colW-8, 9, w, row.Header, false, false)
			if len(cellLines[i]) > maxLines {
				maxLines = len(cellLines[i])
			}
		}
		rowH := float64(maxLines)*12 + 8
		w.ensure(rowH)
		top := w.y
		for i := 0; i < cols; i++ {
			cx := x + float64(i)*colW
			fill := 1.0
			if row.Header {
				fill = 0.93
			}
			w.pageOps = append(w.pageOps, pdfOp{kind: "box", x: cx, y: top - rowH, width: colW, height: rowH, fillGray: fill})
			for li, line := range cellLines[i] {
				w.drawText(line, cx+4, top-14-float64(li)*12, 9, row.Header, false, false)
			}
		}
		w.y -= rowH
	}
	w.y -= 10
}

func (w *pdfDoc) writeImage(img *Image, x, width float64) {
	if img == nil || len(img.Data) == 0 {
		alt := ""
		if img != nil {
			alt = img.Alt
			if alt == "" {
				alt = img.Href
			}
		}
		w.writeWrapped("["+alt+"]", x, width, 11, false, true, false, 14)
		return
	}
	decoded, err := decodePDFImage(img)
	if err != nil {
		w.diags = append(w.diags, warn(DiagUnsupportedImage, err.Error(), img.Href))
		w.writeWrapped("["+img.Alt+"]", x, width, 11, false, true, false, 14)
		return
	}
	idx := len(w.images)
	w.images = append(w.images, decoded)
	drawW := width
	if img.Width > 0 && float64(img.Width) < drawW {
		drawW = float64(img.Width)
	}
	drawH := drawW
	if decoded.width > 0 {
		drawH = drawW * float64(decoded.height) / float64(decoded.width)
	}
	maxH := pdfPageHeight - 2*pdfMargin
	if drawH > maxH {
		drawH = maxH
		drawW = drawH * float64(decoded.width) / float64(decoded.height)
	}
	w.ensure(drawH + 8)
	w.y -= drawH
	w.pageOps = append(w.pageOps, pdfOp{kind: "image", x: x, y: w.y, width: drawW, height: drawH, image: idx})
	w.y -= 10
}

func (w *pdfDoc) writeInlineBlock(inlines []Inline, x, width, size float64, bold, italic bool) {
	runs := flattenInlines(inlines, bold, italic, false)
	if sole := soleImage(inlines); sole != nil {
		w.writeImage(sole, x, width)
		return
	}
	lines := wrapRuns(runs, width, size, w)
	lineH := size * 1.35
	for _, line := range lines {
		w.ensure(lineH)
		cx := x
		for _, run := range groupStyledRuns(line) {
			w.drawText(run.text, cx, w.y-size, size, run.bold, run.italic, run.code)
			cx += w.measure(run.text, size, run.bold, run.code)
		}
		w.y -= lineH
	}
}

func (w *pdfDoc) writeWrapped(text string, x, width, size float64, bold, italic, code bool, lineH float64) {
	lines := wrapText(text, width, size, w, bold, italic, code)
	for _, line := range lines {
		w.ensure(lineH)
		w.drawText(line, x, w.y-size, size, bold, italic, code)
		w.y -= lineH
	}
}

func (w *pdfDoc) drawText(text string, x, y, size float64, bold, italic, code bool) {
	if text == "" {
		return
	}
	font := w.fontName(bold, italic, code)
	w.pageOps = append(w.pageOps, pdfOp{kind: "text", x: x, y: y, text: text, font: font, size: size})
}

func (w *pdfDoc) fontName(bold, italic, code bool) string {
	if code && !w.useUni {
		return "F5"
	}
	if w.useUni {
		return "FU"
	}
	switch {
	case bold && italic:
		return "F4"
	case bold:
		return "F2"
	case italic:
		return "F3"
	default:
		return "F1"
	}
}

func (w *pdfDoc) measure(text string, size float64, bold, code bool) float64 {
	var width float64
	for _, r := range text {
		width += w.runeWidth(r, size, bold, code)
	}
	return width
}

func (w *pdfDoc) runeWidth(r rune, size float64, bold, code bool) float64 {
	if w.useUni && w.unicode != nil {
		return w.unicode.width(r, size)
	}
	if code {
		return size * 0.6
	}
	if r < 32 {
		return 0
	}
	width := helveticaWidth(r)
	if bold {
		width *= 1.05
	}
	return width * size / 1000
}

type styledText struct {
	text               string
	bold, italic, code bool
}

func groupStyledRuns(line []styledRune) []styledText {
	var out []styledText
	for _, r := range line {
		if len(out) > 0 && out[len(out)-1].bold == r.bold && out[len(out)-1].italic == r.italic && out[len(out)-1].code == r.code {
			out[len(out)-1].text += string(r.r)
			continue
		}
		out = append(out, styledText{text: string(r.r), bold: r.bold, italic: r.italic, code: r.code})
	}
	return out
}

func flattenInlines(inlines []Inline, bold, italic, code bool) []styledRune {
	var out []styledRune
	for _, in := range inlines {
		switch in.Kind {
		case "text":
			for _, r := range in.Text {
				out = append(out, styledRune{r: r, bold: bold, italic: italic, code: code})
			}
		case "code":
			for _, r := range in.Text {
				out = append(out, styledRune{r: r, bold: bold, italic: italic, code: true})
			}
		case "bold":
			out = append(out, flattenInlines(in.Children, true, italic, code)...)
		case "italic":
			out = append(out, flattenInlines(in.Children, bold, true, code)...)
		case "link":
			if in.Text != "" {
				for _, r := range in.Text {
					out = append(out, styledRune{r: r, bold: bold, italic: italic, code: code})
				}
			}
			out = append(out, flattenInlines(in.Children, bold, italic, code)...)
		case "image":
			alt := in.Text
			if in.Image != nil && in.Image.Alt != "" {
				alt = in.Image.Alt
			}
			for _, r := range "[" + alt + "]" {
				out = append(out, styledRune{r: r, italic: true})
			}
		case "break":
			out = append(out, styledRune{r: '\n'})
		default:
			out = append(out, flattenInlines(in.Children, bold, italic, code)...)
		}
	}
	return out
}

func wrapRuns(runs []styledRune, width, size float64, w *pdfDoc) [][]styledRune {
	var lines [][]styledRune
	var line []styledRune
	var lineW float64
	flush := func() {
		lines = append(lines, line)
		line = nil
		lineW = 0
	}
	for i := 0; i < len(runs); i++ {
		r := runs[i]
		if r.r == '\n' {
			flush()
			continue
		}
		rw := w.runeWidth(r.r, size, r.bold, r.code)
		if lineW+rw > width && len(line) > 0 {
			// wrap at last space if possible
			cut := -1
			for j := len(line) - 1; j >= 0; j-- {
				if line[j].r == ' ' {
					cut = j
					break
				}
			}
			if cut >= 0 {
				rest := append([]styledRune{}, line[cut+1:]...)
				line = line[:cut]
				flush()
				line = rest
				lineW = 0
				for _, item := range line {
					lineW += w.runeWidth(item.r, size, item.bold, item.code)
				}
			} else {
				flush()
			}
		}
		line = append(line, r)
		lineW += rw
	}
	if len(line) > 0 || len(lines) == 0 {
		flush()
	}
	return lines
}

func wrapText(text string, width, size float64, w *pdfDoc, bold, italic, code bool) []string {
	runs := make([]styledRune, 0, len(text))
	for _, r := range text {
		runs = append(runs, styledRune{r: r, bold: bold, italic: italic, code: code})
	}
	wrapped := wrapRuns(runs, width, size, w)
	out := make([]string, 0, len(wrapped))
	for _, line := range wrapped {
		var b strings.Builder
		for _, r := range line {
			b.WriteRune(r.r)
		}
		out = append(out, b.String())
	}
	return out
}

func decodePDFImage(img *Image) (pdfImage, error) {
	if img.MIME == "image/jpeg" {
		cfg, err := jpeg.DecodeConfig(bytes.NewReader(img.Data))
		if err != nil {
			return pdfImage{}, fmt.Errorf("decode jpeg %s: %w", img.Href, err)
		}
		return pdfImage{width: cfg.Width, height: cfg.Height, jpeg: img.Data, isJPEG: true}, nil
	}
	src, _, err := image.Decode(bytes.NewReader(img.Data))
	if err != nil {
		return pdfImage{}, fmt.Errorf("decode image %s: %w", img.Href, err)
	}
	b := src.Bounds()
	rgb := make([]byte, 0, b.Dx()*b.Dy()*3)
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			c := color.NRGBAModel.Convert(src.At(x, y)).(color.NRGBA)
			rgb = append(rgb, c.R, c.G, c.B)
		}
	}
	return pdfImage{width: b.Dx(), height: b.Dy(), rgb: rgb}, nil
}

func (w *pdfDoc) render() ([]byte, error) {
	if len(w.pageOps) > 0 {
		w.pages = append(w.pages, w.pageOps)
		w.pageOps = nil
	}
	if len(w.pages) == 0 {
		w.pages = append(w.pages, nil)
	}

	objs := [][]byte{nil} // 1-based
	add := func(body []byte) int {
		objs = append(objs, body)
		return len(objs) - 1
	}

	fontIDs := map[string]int{}
	if w.useUni && w.unicode != nil {
		fontIDs["FU"] = w.embedUnicodeFont(add)
	} else {
		fontIDs["F1"] = add([]byte("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"))
		fontIDs["F2"] = add([]byte("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"))
		fontIDs["F3"] = add([]byte("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>"))
		fontIDs["F4"] = add([]byte("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique >>"))
		fontIDs["F5"] = add([]byte("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>"))
	}

	imageIDs := make([]int, len(w.images))
	for i, img := range w.images {
		imageIDs[i] = add(encodeImageXObject(img))
	}

	pageIDs := make([]int, 0, len(w.pages))
	contentIDs := make([]int, 0, len(w.pages))
	for _, ops := range w.pages {
		content := w.pageContent(ops, fontIDs, imageIDs)
		contentIDs = append(contentIDs, add(streamObjectRaw(content)))
	}

	pagesID := len(objs) + len(w.pages)
	for i := range w.pages {
		var res strings.Builder
		res.WriteString("<< /Font << ")
		for name, id := range fontIDs {
			fmt.Fprintf(&res, "/%s %d 0 R ", name, id)
		}
		res.WriteString(">> ")
		if len(imageIDs) > 0 {
			res.WriteString("/XObject << ")
			for i, id := range imageIDs {
				fmt.Fprintf(&res, "/Im%d %d 0 R ", i+1, id)
			}
			res.WriteString(">> ")
		}
		res.WriteString(">>")
		page := fmt.Sprintf("<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %.2f %.2f] /Contents %d 0 R /Resources %s >>",
			pagesID, pdfPageWidth, pdfPageHeight, contentIDs[i], res.String())
		pageIDs = append(pageIDs, add([]byte(page)))
	}

	var kids strings.Builder
	for _, id := range pageIDs {
		fmt.Fprintf(&kids, "%d 0 R ", id)
	}
	actualPagesID := add([]byte(fmt.Sprintf("<< /Type /Pages /Count %d /Kids [%s] >>", len(pageIDs), kids.String())))
	if actualPagesID != pagesID {
		// Parent references used a predicted id; rebuild pages with the real parent.
		for i, id := range pageIDs {
			var res strings.Builder
			res.WriteString("<< /Font << ")
			for name, fid := range fontIDs {
				fmt.Fprintf(&res, "/%s %d 0 R ", name, fid)
			}
			res.WriteString(">> ")
			if len(imageIDs) > 0 {
				res.WriteString("/XObject << ")
				for j, iid := range imageIDs {
					fmt.Fprintf(&res, "/Im%d %d 0 R ", j+1, iid)
				}
				res.WriteString(">> ")
			}
			res.WriteString(">>")
			objs[id] = []byte(fmt.Sprintf("<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %.2f %.2f] /Contents %d 0 R /Resources %s >>",
				actualPagesID, pdfPageWidth, pdfPageHeight, contentIDs[i], res.String()))
		}
	}
	catalogID := add([]byte(fmt.Sprintf("<< /Type /Catalog /Pages %d 0 R >>", actualPagesID)))

	var out bytes.Buffer
	out.WriteString("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
	offsets := make([]int, len(objs))
	for i := 1; i < len(objs); i++ {
		offsets[i] = out.Len()
		fmt.Fprintf(&out, "%d 0 obj\n", i)
		out.Write(objs[i])
		out.WriteString("\nendobj\n")
	}
	xref := out.Len()
	fmt.Fprintf(&out, "xref\n0 %d\n", len(objs))
	out.WriteString("0000000000 65535 f \n")
	for i := 1; i < len(objs); i++ {
		fmt.Fprintf(&out, "%010d 00000 n \n", offsets[i])
	}
	fmt.Fprintf(&out, "trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n", len(objs), catalogID, xref)
	return out.Bytes(), nil
}

func (w *pdfDoc) pageContent(ops []pdfOp, fontIDs map[string]int, imageIDs []int) []byte {
	var b bytes.Buffer
	for _, op := range ops {
		switch op.kind {
		case "text":
			fmt.Fprintf(&b, "BT /%s %.2f Tf 1 0 0 1 %.2f %.2f Tm ", op.font, op.size, op.x, op.y)
			if w.useUni && w.unicode != nil {
				b.WriteString(pdfHexCIDs(op.text, w.unicode))
				b.WriteString(" Tj ET\n")
			} else {
				fmt.Fprintf(&b, "(%s) Tj ET\n", pdfEscape(op.text))
			}
		case "line":
			fmt.Fprintf(&b, "0.6 G %.2f %.2f m %.2f %.2f l S\n", op.x, op.y, op.x+op.width, op.y)
		case "rect":
			fmt.Fprintf(&b, "%.2f g %.2f %.2f %.2f %.2f re f 0 g\n", op.fillGray, op.x, op.y, op.width, op.height)
		case "box":
			fmt.Fprintf(&b, "%.2f g %.2f %.2f %.2f %.2f re f 0.7 G %.2f %.2f %.2f %.2f re S 0 g\n",
				op.fillGray, op.x, op.y, op.width, op.height, op.x, op.y, op.width, op.height)
		case "image":
			fmt.Fprintf(&b, "q %.2f 0 0 %.2f %.2f %.2f cm /Im%d Do Q\n", op.width, op.height, op.x, op.y, op.image+1)
		}
	}
	_ = fontIDs
	_ = imageIDs
	return b.Bytes()
}

func (w *pdfDoc) embedUnicodeFont(add func([]byte) int) int {
	font := w.unicode
	ascent := int(float64(font.ascent) * 1000 / float64(font.unitsPerEm))
	descent := int(float64(font.descent) * 1000 / float64(font.unitsPerEm))
	scale := 1000.0 / float64(font.unitsPerEm)
	bbox := [4]int{
		int(float64(font.bbox[0]) * scale),
		int(float64(font.bbox[1]) * scale),
		int(float64(font.bbox[2]) * scale),
		int(float64(font.bbox[3]) * scale),
	}
	if bbox == [4]int{} {
		bbox = [4]int{-200, descent, 1200, ascent}
	}

	var fileID int
	var descriptor string
	if font.cff {
		fileID = add(streamObjectExtra(font.data, "/Subtype /OpenType"))
		descriptor = fmt.Sprintf("<< /Type /FontDescriptor /FontName /MarkXUnicode /Flags 4 /FontBBox [%d %d %d %d] /ItalicAngle 0 /Ascent %d /Descent %d /CapHeight %d /StemV 80 /FontFile3 %d 0 R >>",
			bbox[0], bbox[1], bbox[2], bbox[3], ascent, descent, ascent, fileID)
	} else {
		fileID = add(streamObject(font.data))
		descriptor = fmt.Sprintf("<< /Type /FontDescriptor /FontName /MarkXUnicode /Flags 32 /FontBBox [%d %d %d %d] /ItalicAngle 0 /Ascent %d /Descent %d /CapHeight %d /StemV 80 /FontFile2 %d 0 R >>",
			bbox[0], bbox[1], bbox[2], bbox[3], ascent, descent, ascent, fileID)
	}
	descID := add([]byte(descriptor))

	advances := font.cidAdvances()
	var widths strings.Builder
	widths.WriteString("[")
	for i, adv := range advances {
		if i > 0 {
			widths.WriteByte(' ')
		}
		fmt.Fprintf(&widths, "%d", int(float64(adv)*1000/float64(font.unitsPerEm)))
	}
	widths.WriteString("]")

	var cid string
	if font.cff {
		cid = fmt.Sprintf("<< /Type /Font /Subtype /CIDFontType0 /BaseFont /MarkXUnicode /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor %d 0 R /DW 1000 /W [0 %s] >>",
			descID, widths.String())
	} else {
		cid = fmt.Sprintf("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /MarkXUnicode /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor %d 0 R /DW 1000 /W [0 %s] /CIDToGIDMap /Identity >>",
			descID, widths.String())
	}
	cidID := add([]byte(cid))
	toUniID := add(streamObject([]byte(toUnicodeCMap(font))))
	type0 := fmt.Sprintf("<< /Type /Font /Subtype /Type0 /BaseFont /MarkXUnicode /Encoding /Identity-H /DescendantFonts [%d 0 R] /ToUnicode %d 0 R >>", cidID, toUniID)
	return add([]byte(type0))
}

func toUnicodeCMap(font *pdfFont) string {
	var b strings.Builder
	b.WriteString("/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /MarkXUnicode def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n")
	type pair struct {
		gid uint16
		r   rune
	}
	var pairs []pair
	seen := map[uint16]bool{}
	for r, gid := range font.cmap {
		cid := font.cidForGID(gid)
		if seen[cid] {
			continue
		}
		seen[cid] = true
		pairs = append(pairs, pair{gid: cid, r: r})
	}
	for i := 0; i < len(pairs); i += 100 {
		end := i + 100
		if end > len(pairs) {
			end = len(pairs)
		}
		fmt.Fprintf(&b, "%d beginbfchar\n", end-i)
		for _, p := range pairs[i:end] {
			if p.r <= 0xFFFF {
				fmt.Fprintf(&b, "<%04X> <%04X>\n", p.gid, p.r)
			} else {
				r := p.r - 0x10000
				hi := 0xD800 + (r >> 10)
				lo := 0xDC00 + (r & 0x3FF)
				fmt.Fprintf(&b, "<%04X> <%04X%04X>\n", p.gid, hi, lo)
			}
		}
		b.WriteString("endbfchar\n")
	}
	b.WriteString("endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n")
	return b.String()
}

func pdfHexCIDs(text string, font *pdfFont) string {
	var b strings.Builder
	b.WriteByte('<')
	for _, r := range text {
		cid := font.cid(r)
		if cid == 0 && r != 0 {
			cid = font.cid('?')
		}
		fmt.Fprintf(&b, "%04X", cid)
	}
	b.WriteByte('>')
	return b.String()
}

func pdfEscape(text string) string {
	var b strings.Builder
	for i := 0; i < len(text); i++ {
		c := text[i]
		switch c {
		case '\\', '(', ')':
			b.WriteByte('\\')
			b.WriteByte(c)
		case '\n':
			b.WriteString(`\n`)
		case '\r':
			b.WriteString(`\r`)
		default:
			if c < 32 || c > 126 {
				fmt.Fprintf(&b, "\\%03o", c)
			} else {
				b.WriteByte(c)
			}
		}
	}
	return b.String()
}

func streamObjectRaw(data []byte) []byte {
	header := fmt.Sprintf("<< /Length %d >>\nstream\n", len(data))
	out := append([]byte(header), data...)
	out = append(out, []byte("\nendstream")...)
	return out
}

func streamObject(data []byte) []byte {
	return streamObjectExtra(data, "")
}

func streamObjectExtra(data []byte, extra string) []byte {
	var compressed bytes.Buffer
	zw := zlib.NewWriter(&compressed)
	_, _ = zw.Write(data)
	_ = zw.Close()
	payload := compressed.Bytes()
	header := fmt.Sprintf("<< /Length %d /Filter /FlateDecode %s >>\nstream\n", len(payload), extra)
	out := append([]byte(header), payload...)
	out = append(out, []byte("\nendstream")...)
	return out
}

func encodeImageXObject(img pdfImage) []byte {
	if img.isJPEG {
		header := fmt.Sprintf("<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length %d >>\nstream\n",
			img.width, img.height, len(img.jpeg))
		out := append([]byte(header), img.jpeg...)
		out = append(out, []byte("\nendstream")...)
		return out
	}
	var compressed bytes.Buffer
	zw := zlib.NewWriter(&compressed)
	_, _ = zw.Write(img.rgb)
	_ = zw.Close()
	payload := compressed.Bytes()
	header := fmt.Sprintf("<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length %d >>\nstream\n",
		img.width, img.height, len(payload))
	out := append([]byte(header), payload...)
	out = append(out, []byte("\nendstream")...)
	return out
}

func helveticaWidth(r rune) float64 {
	if r >= 0 && r < 128 {
		return float64(helveticaASCII[r])
	}
	return 500
}

// Helvetica widths for WinAnsi/ASCII, in 1000-unit glyph space.
var helveticaASCII = [128]int{
	0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
	0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
	278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
	556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
	1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
	667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
	333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
	556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 0,
}
