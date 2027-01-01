package convert

import (
	"bytes"
	"fmt"
	"path/filepath"
	"strings"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	gast "github.com/yuin/goldmark/extension/ast"
	"github.com/yuin/goldmark/text"

	"netscenery.com/markx/core"
)

func parseDocument(source []byte, filePath string, numbered bool) (*Document, []Diagnostic, error) {
	clean := source
	if strings.HasSuffix(filePath, ".mx") || core.IsMXFile(source) {
		clean = core.StripMXMarkers(source)
	}

	var mirror *core.MirrorJSON
	var err error
	if strings.HasSuffix(filePath, ".mx") || core.IsMXFile(source) {
		mirror, err = core.ParseMX(source, filePath)
	} else {
		mirror, err = core.Parse(clean, filePath)
	}
	if err != nil {
		return nil, nil, fmt.Errorf("parsing %s: %w", filePath, err)
	}

	md := goldmark.New(
		goldmark.WithExtensions(extension.GFM),
	)
	reader := text.NewReader(blankFrontmatter(clean))
	root := md.Parser().Parse(reader)

	baseDir := ""
	if filePath != "" && filePath != "untitled.md" {
		baseDir = filepath.Dir(filePath)
	}

	p := &irParser{
		source:  clean,
		baseDir: baseDir,
		fileDir: filePath,
	}
	doc := &Document{
		Title: mirror.Document.Title,
		Path:  filePath,
	}
	for child := root.FirstChild(); child != nil; child = child.NextSibling() {
		if block := p.block(child); block != nil {
			doc.Blocks = append(doc.Blocks, *block)
		}
	}
	if numbered {
		applyHeadingNumbers(doc, mirror)
	}
	return doc, p.diags, nil
}

type irParser struct {
	source  []byte
	baseDir string
	fileDir string
	diags   []Diagnostic
}

func (p *irParser) block(node ast.Node) *Block {
	switch n := node.(type) {
	case *ast.Heading:
		return &Block{Kind: "heading", Level: n.Level, Inlines: p.inlines(n)}
	case *ast.Paragraph:
		inlines := p.inlines(n)
		if img := soleImage(inlines); img != nil {
			return &Block{Kind: "image", Image: img, Inlines: inlines}
		}
		return &Block{Kind: "paragraph", Inlines: inlines}
	case *ast.TextBlock:
		return &Block{Kind: "paragraph", Inlines: p.inlines(n)}
	case *ast.List:
		block := &Block{Kind: "list", Ordered: n.IsOrdered(), Start: n.Start}
		if block.Start == 0 {
			block.Start = 1
		}
		for child := n.FirstChild(); child != nil; child = child.NextSibling() {
			item, ok := child.(*ast.ListItem)
			if !ok {
				continue
			}
			block.Items = append(block.Items, p.listItem(item))
		}
		return block
	case *ast.FencedCodeBlock:
		lang := string(n.Language(p.source))
		code := codeText(n, p.source)
		if strings.EqualFold(lang, "mermaid") {
			p.diags = append(p.diags, warn(DiagMermaidAsCode, "Mermaid diagrams are exported as fenced code", p.fileDir))
		}
		return &Block{Kind: "code", Language: lang, Code: code}
	case *ast.CodeBlock:
		return &Block{Kind: "code", Code: codeText(n, p.source)}
	case *ast.Blockquote:
		block := &Block{Kind: "quote"}
		for child := n.FirstChild(); child != nil; child = child.NextSibling() {
			if nested := p.block(child); nested != nil {
				block.Children = append(block.Children, *nested)
			}
		}
		return block
	case *ast.ThematicBreak:
		return &Block{Kind: "hr"}
	case *ast.HTMLBlock:
		p.diags = append(p.diags, warn(DiagOmittedHTML, "HTML blocks are omitted from built-in export", p.fileDir))
		return nil
	case *gast.Table:
		return p.table(n)
	default:
		if node.Kind() == gast.KindTable {
			if table, ok := node.(*gast.Table); ok {
				return p.table(table)
			}
		}
		return nil
	}
}

func (p *irParser) listItem(item *ast.ListItem) ListItem {
	out := ListItem{}
	if item.FirstChild() != nil {
		// GFM task checkboxes are exposed as a TaskCheckBox child on the first paragraph.
	}
	for child := item.FirstChild(); child != nil; child = child.NextSibling() {
		if para, ok := child.(*ast.Paragraph); ok {
			inlines, task := p.inlinesAndTask(para)
			if task != nil && out.Task == nil {
				out.Task = task
			}
			if len(out.Inlines) == 0 {
				out.Inlines = inlines
			} else {
				out.Children = append(out.Children, Block{Kind: "paragraph", Inlines: inlines})
			}
			continue
		}
		if textBlock, ok := child.(*ast.TextBlock); ok {
			inlines := p.inlines(textBlock)
			if len(out.Inlines) == 0 {
				out.Inlines = inlines
			} else {
				out.Children = append(out.Children, Block{Kind: "paragraph", Inlines: inlines})
			}
			continue
		}
		if nested := p.block(child); nested != nil {
			out.Children = append(out.Children, *nested)
		}
	}
	return out
}

func (p *irParser) table(table *gast.Table) *Block {
	block := &Block{Kind: "table"}
	for child := table.FirstChild(); child != nil; child = child.NextSibling() {
		row := TableRow{}
		switch child.(type) {
		case *gast.TableHeader:
			row.Header = true
		}
		for cell := child.FirstChild(); cell != nil; cell = cell.NextSibling() {
			row.Cells = append(row.Cells, p.inlines(cell))
		}
		if len(row.Cells) > 0 {
			block.Rows = append(block.Rows, row)
		}
	}
	return block
}

func (p *irParser) inlines(node ast.Node) []Inline {
	inlines, _ := p.inlinesAndTask(node)
	return inlines
}

func (p *irParser) inlinesAndTask(node ast.Node) ([]Inline, *bool) {
	var out []Inline
	var task *bool
	for child := node.FirstChild(); child != nil; child = child.NextSibling() {
		switch n := child.(type) {
		case *ast.Text:
			text := string(n.Segment.Value(p.source))
			if text != "" {
				out = append(out, Inline{Kind: "text", Text: text})
			}
			if n.SoftLineBreak() {
				out = append(out, Inline{Kind: "text", Text: " "})
			}
			if n.HardLineBreak() {
				out = append(out, Inline{Kind: "break"})
			}
		case *ast.String:
			out = append(out, Inline{Kind: "text", Text: string(n.Value)})
		case *ast.Emphasis:
			kind := "italic"
			if n.Level >= 2 {
				kind = "bold"
			}
			out = append(out, Inline{Kind: kind, Children: p.inlines(n)})
		case *ast.CodeSpan:
			out = append(out, Inline{Kind: "code", Text: inlineText(n, p.source)})
		case *ast.Link:
			out = append(out, Inline{Kind: "link", Href: string(n.Destination), Children: p.inlines(n)})
		case *ast.AutoLink:
			label := string(n.Label(p.source))
			out = append(out, Inline{Kind: "link", Href: string(n.URL(p.source)), Text: label})
		case *ast.Image:
			img := p.resolveImage(string(n.Destination), inlineText(n, p.source))
			out = append(out, Inline{Kind: "image", Image: img, Text: img.Alt})
		case *ast.RawHTML:
			p.diags = append(p.diags, warn(DiagOmittedHTML, "inline HTML is omitted from built-in export", p.fileDir))
		case *gast.TaskCheckBox:
			checked := n.IsChecked
			task = &checked
		default:
			if child.HasChildren() {
				out = append(out, p.inlines(child)...)
			}
		}
	}
	return out, task
}

func (p *irParser) resolveImage(href, alt string) *Image {
	img := &Image{Href: href, Alt: alt}
	data, path, mime, w, h, err := loadLocalImage(p.baseDir, href)
	if err != nil {
		code := DiagMissingImage
		if !isMissing(err) {
			code = DiagUnsupportedImage
		}
		p.diags = append(p.diags, warn(code, err.Error(), href))
		return img
	}
	img.Path = path
	img.Data = data
	img.MIME = mime
	img.Width = w
	img.Height = h
	return img
}

func applyHeadingNumbers(doc *Document, mirror *core.MirrorJSON) {
	i := 0
	var walk func([]Block)
	walk = func(blocks []Block) {
		for bi := range blocks {
			block := &blocks[bi]
			if block.Kind == "heading" && i < len(mirror.Sections) {
				block.Number = mirror.Sections[i].Number
				i++
			}
			walk(block.Children)
			for ii := range block.Items {
				walk(block.Items[ii].Children)
			}
		}
	}
	walk(doc.Blocks)
}

func headingLabel(block Block) string {
	title := inlinesText(block.Inlines)
	if block.Number == "" {
		return title
	}
	if strings.HasPrefix(title, block.Number+" ") {
		return title
	}
	return block.Number + " " + title
}

func inlinesText(inlines []Inline) string {
	var b strings.Builder
	for _, in := range inlines {
		switch in.Kind {
		case "text", "code":
			b.WriteString(in.Text)
		case "link":
			if in.Text != "" {
				b.WriteString(in.Text)
			}
			b.WriteString(inlinesText(in.Children))
		case "image":
			if in.Image != nil && in.Image.Alt != "" {
				b.WriteString(in.Image.Alt)
			} else {
				b.WriteString(in.Text)
			}
		case "break":
			b.WriteByte('\n')
		default:
			b.WriteString(inlinesText(in.Children))
		}
	}
	return b.String()
}

func soleImage(inlines []Inline) *Image {
	var img *Image
	for _, in := range inlines {
		if in.Kind == "image" && in.Image != nil && img == nil {
			img = in.Image
			continue
		}
		if in.Kind == "text" && strings.TrimSpace(in.Text) == "" {
			continue
		}
		return nil
	}
	return img
}

func inlineText(node ast.Node, source []byte) string {
	var b bytes.Buffer
	for child := node.FirstChild(); child != nil; child = child.NextSibling() {
		if t, ok := child.(*ast.Text); ok {
			b.Write(t.Segment.Value(source))
		} else if s, ok := child.(*ast.String); ok {
			b.Write(s.Value)
		} else {
			b.WriteString(inlineText(child, source))
		}
	}
	return b.String()
}

func codeText(node ast.Node, source []byte) string {
	var b bytes.Buffer
	lines := node.Lines()
	for i := 0; i < lines.Len(); i++ {
		seg := lines.At(i)
		b.Write(seg.Value(source))
	}
	return strings.TrimRight(b.String(), "\n")
}

func blankFrontmatter(source []byte) []byte {
	if !bytes.HasPrefix(source, []byte("---")) {
		return source
	}
	rest := source[3:]
	idx := bytes.Index(rest, []byte("\n---"))
	if idx < 0 {
		return source
	}
	end := 3 + idx + 4
	if end < len(source) && source[end] == '\n' {
		end++
	}
	result := make([]byte, len(source))
	copy(result, source)
	for i := 0; i < end; i++ {
		if result[i] != '\n' {
			result[i] = ' '
		}
	}
	return result
}
