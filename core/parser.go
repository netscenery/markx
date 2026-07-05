package core

import (
	"bytes"
	"time"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/text"
)

const (
	EngineVersion = "0.1.0"
	EngineName    = "markx"
	SchemaVersion = 1
)

type ParseOption func(*parseOptions)

type parseOptions struct {
	previousMirror *MirrorJSON
}

func WithPreviousMirror(prev *MirrorJSON) ParseOption {
	return func(o *parseOptions) {
		o.previousMirror = prev
	}
}

func Parse(source []byte, filePath string, opts ...ParseOption) (*MirrorJSON, error) {
	var o parseOptions
	for _, opt := range opts {
		opt(&o)
	}
	md := goldmark.New(
		goldmark.WithExtensions(
			extension.GFM,
		),
		goldmark.WithParserOptions(
			parser.WithAutoHeadingID(),
		),
	)

	source = blankOutFrontmatter(source)

	reader := text.NewReader(source)
	doc := md.Parser().Parse(reader)

	sections := buildSections(doc, source, filePath)
	blocks := buildBlocks(doc, sections, source, filePath)
	links := buildLinks(doc, sections, blocks, source, filePath)

	mirror := &MirrorJSON{
		SchemaVersion: SchemaVersion,
		Engine:        EngineName,
		EngineVersion: EngineVersion,
		Document: Document{
			ID:          DeriveDocID(filePath),
			Path:        filePath,
			Title:       documentTitle(sections, filePath),
			ContentHash: ContentHash(source),
			Size:        len(source),
			IndexedAt:   time.Now().UTC().Format(time.RFC3339),
		},
		Sections:    sections,
		Blocks:      blocks,
		Links:       links,
		Diagnostics: []Diagnostic{},
	}

	runDiagnostics(mirror, source)

	if o.previousMirror != nil {
		Reconcile(o.previousMirror, mirror)
	}

	return mirror, nil
}

func documentTitle(sections []Section, filePath string) string {
	if len(sections) > 0 && sections[0].Level == 1 {
		return sections[0].Title
	}
	return filePath
}

func blankOutFrontmatter(source []byte) []byte {
	if !bytes.HasPrefix(source, []byte("---")) {
		return source
	}
	rest := source[3:]
	idx := bytes.Index(rest, []byte("\n---"))
	if idx < 0 {
		return source
	}
	end := 3 + idx + 4 // past the closing "---"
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
