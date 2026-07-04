package core

import (
	"bytes"
	"fmt"
	"regexp"
	"strings"
)

const mxMarkerPrefix = "<!-- markx:sec:"
const mxMarkerSuffix = " -->"

var mxMarkerPattern = regexp.MustCompile(`^<!-- markx:sec:(\S+) -->\n`)

// ReadMX strips .mx ID markers from source, returning clean Markdown
// and a map of heading line numbers (in clean source) to section IDs.
func ReadMX(source []byte) (cleanMarkdown []byte, embeddedIDs map[int]string) {
	embeddedIDs = make(map[int]string)
	var clean bytes.Buffer
	var pendingID string
	cleanLine := 0

	lines := bytes.Split(source, []byte("\n"))
	for i, line := range lines {
		if m := mxMarkerPattern.FindSubmatch(append(line, '\n')); m != nil {
			pendingID = string(m[1])
			continue
		}

		clean.Write(line)
		if i < len(lines)-1 {
			clean.WriteByte('\n')
		}
		cleanLine++

		if pendingID != "" && isHeadingLine(line) {
			embeddedIDs[cleanLine] = pendingID
			pendingID = ""
		} else if pendingID != "" {
			// Marker wasn't followed by a heading — discard it
			pendingID = ""
		}
	}

	return clean.Bytes(), embeddedIDs
}

// WriteMX inserts .mx ID markers into Markdown source before each heading
// that has a stable ID in the mirror.
func WriteMX(source []byte, mirror *MirrorJSON) []byte {
	// Build a map of heading start lines to section IDs
	lineToID := make(map[int]string)
	for _, s := range mirror.Sections {
		lineToID[s.HeadingRange.StartLine] = s.ID
	}

	var out bytes.Buffer
	lines := bytes.Split(source, []byte("\n"))
	for i, line := range lines {
		lineNum := i + 1
		if id, ok := lineToID[lineNum]; ok {
			fmt.Fprintf(&out, "%s%s%s\n", mxMarkerPrefix, id, mxMarkerSuffix)
		}
		out.Write(line)
		if i < len(lines)-1 {
			out.WriteByte('\n')
		}
	}

	return out.Bytes()
}

// IsMXFile checks if the source contains .mx markers.
func IsMXFile(source []byte) bool {
	return mxMarkerPattern.Match(source)
}

// ParseMX parses a .mx file: strips markers, parses clean Markdown,
// then applies embedded IDs to the resulting mirror.
func ParseMX(source []byte, filePath string, opts ...ParseOption) (*MirrorJSON, error) {
	cleanSource, embeddedIDs := ReadMX(source)

	mirror, err := Parse(cleanSource, filePath, opts...)
	if err != nil {
		return nil, err
	}

	applyEmbeddedIDs(mirror, embeddedIDs)
	return mirror, nil
}

// applyEmbeddedIDs replaces derived IDs with embedded IDs from .mx markers.
func applyEmbeddedIDs(mirror *MirrorJSON, embeddedIDs map[int]string) {
	if len(embeddedIDs) == 0 {
		return
	}

	idMap := make(map[string]string) // derived ID -> embedded ID

	for i := range mirror.Sections {
		s := &mirror.Sections[i]
		if embeddedID, ok := embeddedIDs[s.HeadingRange.StartLine]; ok {
			idMap[s.ID] = embeddedID
		}
	}

	if len(idMap) == 0 {
		return
	}

	replaceID := func(id string) string {
		if newID, ok := idMap[id]; ok {
			return newID
		}
		return id
	}

	for i := range mirror.Sections {
		s := &mirror.Sections[i]
		s.ID = replaceID(s.ID)
		s.ParentID = replaceID(s.ParentID)
		s.PrevID = replaceID(s.PrevID)
		s.NextID = replaceID(s.NextID)
		for j := range s.ChildIDs {
			s.ChildIDs[j] = replaceID(s.ChildIDs[j])
		}
	}

	updateBlockRefs(mirror.Blocks, replaceID)

	for i := range mirror.Links {
		l := &mirror.Links[i]
		l.SourceSectionID = replaceID(l.SourceSectionID)
		if l.Target != nil && l.Target.Kind == TargetKindSection {
			l.Target.SectionID = replaceID(l.Target.SectionID)
		}
	}

	for i := range mirror.Diagnostics {
		d := &mirror.Diagnostics[i]
		for j := range d.RelatedSectionIDs {
			d.RelatedSectionIDs[j] = replaceID(d.RelatedSectionIDs[j])
		}
	}
}

func isHeadingLine(line []byte) bool {
	trimmed := bytes.TrimLeft(line, " ")
	return len(trimmed) > 0 && trimmed[0] == '#'
}

// StripMXMarkers removes all .mx markers from source, producing clean Markdown.
func StripMXMarkers(source []byte) []byte {
	clean, _ := ReadMX(source)
	return clean
}

// MXFilePath converts a .md path to .mx or vice versa.
func MXFilePath(path string) string {
	if strings.HasSuffix(path, ".mx") {
		return strings.TrimSuffix(path, ".mx") + ".md"
	}
	return strings.TrimSuffix(path, ".md") + ".mx"
}
