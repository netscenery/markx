package convert

// Document is the conversion IR shared by the built-in PDF and DOCX writers.
// A future .docx importer can target the same structure.
type Document struct {
	Title  string
	Path   string
	Blocks []Block
}

// Block is one flow element in document order.
type Block struct {
	Kind     string
	Level    int
	Number   string
	Inlines  []Inline
	Items    []ListItem
	Ordered  bool
	Start    int
	Language string
	Code     string
	Rows     []TableRow
	Image    *Image
	Children []Block
}

// ListItem is one list entry. Nested lists live in Children.
type ListItem struct {
	Inlines  []Inline
	Children []Block
	Task     *bool
}

// TableRow is one table row. Header is true for the heading row.
type TableRow struct {
	Header bool
	Cells  [][]Inline
}

// Inline is a span of phrasing content.
type Inline struct {
	Kind     string
	Text     string
	Href     string
	Children []Inline
	Image    *Image
}

// Image is a resolved local or remote image reference.
type Image struct {
	Href   string
	Alt    string
	Path   string
	Data   []byte
	MIME   string
	Width  int
	Height int
}

func (d *Document) plainText() string {
	var b []byte
	var walkInlines func([]Inline)
	walkInlines = func(inlines []Inline) {
		for _, in := range inlines {
			if in.Text != "" {
				b = append(b, in.Text...)
			}
			walkInlines(in.Children)
		}
	}
	var walkBlocks func([]Block)
	walkBlocks = func(blocks []Block) {
		for _, block := range blocks {
			walkInlines(block.Inlines)
			if block.Code != "" {
				b = append(b, block.Code...)
			}
			for _, item := range block.Items {
				walkInlines(item.Inlines)
				walkBlocks(item.Children)
			}
			for _, row := range block.Rows {
				for _, cell := range row.Cells {
					walkInlines(cell)
				}
			}
			walkBlocks(block.Children)
		}
	}
	walkBlocks(d.Blocks)
	return string(b)
}

func (d *Document) runes() []rune {
	seen := map[rune]bool{}
	var out []rune
	for _, r := range d.plainText() {
		if r < 32 && r != '\t' {
			continue
		}
		if !seen[r] {
			seen[r] = true
			out = append(out, r)
		}
	}
	return out
}
