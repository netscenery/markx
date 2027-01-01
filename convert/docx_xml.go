package convert

import (
	"encoding/xml"
	"io"
	"strings"
)

// xnode is a namespace-agnostic XML tree. OOXML uses many prefixes, so
// matching is done on local names.
type xnode struct {
	Name     string
	Attr     map[string]string
	Text     string
	Children []*xnode
}

func parseXMLTree(r io.Reader) (*xnode, error) {
	dec := xml.NewDecoder(r)
	dec.CharsetReader = func(_ string, input io.Reader) (io.Reader, error) {
		return input, nil
	}
	root := &xnode{Name: "#document", Attr: map[string]string{}}
	stack := []*xnode{root}
	for {
		tok, err := dec.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}
		switch t := tok.(type) {
		case xml.StartElement:
			n := &xnode{
				Name: t.Name.Local,
				Attr: map[string]string{},
			}
			for _, a := range t.Attr {
				n.Attr[a.Name.Local] = a.Value
			}
			parent := stack[len(stack)-1]
			parent.Children = append(parent.Children, n)
			stack = append(stack, n)
		case xml.EndElement:
			if len(stack) > 1 {
				stack = stack[:len(stack)-1]
			}
		case xml.CharData:
			if len(stack) == 0 {
				continue
			}
			stack[len(stack)-1].Text += string(t)
		}
	}
	if len(root.Children) == 1 {
		return root.Children[0], nil
	}
	return root, nil
}

func (n *xnode) attr(name string) string {
	if n == nil {
		return ""
	}
	return n.Attr[name]
}

func (n *xnode) child(name string) *xnode {
	if n == nil {
		return nil
	}
	for _, c := range n.Children {
		if c.Name == name {
			return c
		}
	}
	return nil
}

func (n *xnode) childrenNamed(name string) []*xnode {
	if n == nil {
		return nil
	}
	var out []*xnode
	for _, c := range n.Children {
		if c.Name == name {
			out = append(out, c)
		}
	}
	return out
}

func (n *xnode) find(name string) *xnode {
	if n == nil {
		return nil
	}
	if n.Name == name {
		return n
	}
	for _, c := range n.Children {
		if found := c.find(name); found != nil {
			return found
		}
	}
	return nil
}

func (n *xnode) findAll(name string) []*xnode {
	if n == nil {
		return nil
	}
	var out []*xnode
	var walk func(*xnode)
	walk = func(cur *xnode) {
		if cur.Name == name {
			out = append(out, cur)
		}
		for _, c := range cur.Children {
			walk(c)
		}
	}
	walk(n)
	return out
}

func (n *xnode) allText() string {
	if n == nil {
		return ""
	}
	var b strings.Builder
	var walk func(*xnode)
	walk = func(cur *xnode) {
		if cur.Name == "t" || cur.Name == "delText" || cur.Name == "instrText" {
			b.WriteString(cur.Text)
		} else if cur.Text != "" && len(cur.Children) == 0 && cur.Name != "instrText" {
			if cur.Name == "#text" {
				b.WriteString(cur.Text)
			}
		}
		for _, c := range cur.Children {
			walk(c)
		}
	}
	walk(n)
	if b.Len() == 0 {
		return strings.TrimSpace(n.Text)
	}
	return b.String()
}
