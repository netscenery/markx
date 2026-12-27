package core

import (
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

const (
	maxWorkspaceFiles     = 5000
	maxWorkspaceFileBytes = 2 << 20
)

var wikiLinkPattern = regexp.MustCompile(`\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|[^\]]+)?\]\]`)

var skipWorkspaceDirs = map[string]bool{
	".git":         true,
	".markx":       true,
	".codegraph":   true,
	".cursor":      true,
	"node_modules": true,
	"vendor":       true,
	"dist":         true,
}

// LinkDiagnostic is a compact post-edit finding. Path is the file that holds
// the broken reference; Href is the original target text.
type LinkDiagnostic struct {
	Diagnostic
	Path string `json:"path,omitempty"`
	Href string `json:"href,omitempty"`
}

// PostEditLinkReport is the result of validating internal links and heading
// anchors after an edit, including a targeted scan of the surrounding folder.
type PostEditLinkReport struct {
	Diagnostics  []LinkDiagnostic `json:"diagnostics"`
	Broken       int              `json:"broken"`
	Introduced   int              `json:"introduced"`
	Resolved     int              `json:"resolved"`
	FilesScanned int              `json:"files_scanned"`
}

// PostEditLinkInput describes one edit whose links should be re-checked.
// Original/Edited sources are marker-stripped Markdown. Overlaying EditedSource
// lets a preview (unwritten) edit still validate incoming links against the
// new headings.
type PostEditLinkInput struct {
	Path           string
	OriginalSource []byte
	EditedSource   []byte
	OriginalMirror *MirrorJSON
	EditedMirror   *MirrorJSON
	WorkspaceRoot  string
}

// CheckPostEditLinks validates intra-file heading anchors in the edited
// document and cross-file Markdown / wiki links that point at it. The scan is
// targeted: only Markdown files that mention the edited file are parsed.
func CheckPostEditLinks(in PostEditLinkInput) (PostEditLinkReport, error) {
	report := PostEditLinkReport{Diagnostics: []LinkDiagnostic{}}
	if in.EditedMirror == nil {
		return report, fmt.Errorf("edited mirror is required")
	}

	editedPath, err := canonicalPath(in.Path)
	if err != nil {
		return report, err
	}

	before := collectLinkFindings(in.OriginalMirror, in.OriginalSource, editedPath, in.WorkspaceRoot, in.OriginalSource)
	after := collectLinkFindings(in.EditedMirror, in.EditedSource, editedPath, in.WorkspaceRoot, in.EditedSource)
	report.FilesScanned = after.filesScanned
	report.Diagnostics = after.findings
	report.Broken = len(after.findings)

	beforeKeys := findingKeys(before.findings)
	afterKeys := findingKeys(after.findings)
	for key, n := range afterKeys {
		if extra := n - beforeKeys[key]; extra > 0 {
			report.Introduced += extra
		}
	}
	for key, n := range beforeKeys {
		if extra := n - afterKeys[key]; extra > 0 {
			report.Resolved += extra
		}
	}
	return report, nil
}

type findingSet struct {
	findings     []LinkDiagnostic
	filesScanned int
}

func collectLinkFindings(mirror *MirrorJSON, source []byte, editedPath, workspaceRoot string, overlaySource []byte) findingSet {
	out := findingSet{findings: []LinkDiagnostic{}}
	if mirror == nil {
		return out
	}
	out.findings = append(out.findings, intraFileLinkFindings(mirror, editedPath)...)

	overlay := map[string][]byte{editedPath: overlaySource}
	index := newHeadingIndex()
	index.add(editedPath, mirror)

	// Outbound cross-file links from the edited document.
	out.findings = append(out.findings, crossFileFindings(editedPath, source, mirror, index, overlay, workspaceRoot)...)

	if strings.TrimSpace(workspaceRoot) == "" {
		out.filesScanned = 1
		return out
	}

	root, err := canonicalPath(workspaceRoot)
	if err != nil {
		out.filesScanned = 1
		return out
	}

	needles := referenceNeedles(editedPath, root)
	filesScanned := 1
	_ = filepath.WalkDir(root, func(path string, d os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		if d.IsDir() {
			name := d.Name()
			if path != root && (skipWorkspaceDirs[name] || strings.HasPrefix(name, ".")) {
				return filepath.SkipDir
			}
			return nil
		}
		if filesScanned >= maxWorkspaceFiles {
			return filepath.SkipAll
		}
		if !isMarkdownFilename(path) {
			return nil
		}
		canon, err := canonicalPath(path)
		if err != nil || canon == editedPath {
			return nil
		}
		info, err := d.Info()
		if err != nil || info.Size() > maxWorkspaceFileBytes {
			return nil
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		if !mentionsAny(raw, needles) {
			return nil
		}
		parsed, text, err := parseMarkdownBytes(raw, canon)
		if err != nil {
			return nil
		}
		filesScanned++
		index.add(canon, parsed)
		out.findings = append(out.findings, incomingFindings(canon, text, parsed, editedPath, index, overlay, root)...)
		return nil
	})
	out.filesScanned = filesScanned
	return out
}

func intraFileLinkFindings(mirror *MirrorJSON, path string) []LinkDiagnostic {
	var out []LinkDiagnostic
	hrefByLine := map[int]string{}
	for _, l := range mirror.Links {
		if strings.HasPrefix(l.Href, "#") {
			hrefByLine[l.Range.StartLine] = l.Href
		}
	}
	for _, d := range mirror.Diagnostics {
		switch d.Code {
		case DiagBrokenLink, DiagLinkLabelOutOfSync, DiagUnstableAnchor:
			item := LinkDiagnostic{Diagnostic: d, Path: path}
			if href, ok := hrefByLine[d.Range.StartLine]; ok {
				item.Href = href
			}
			out = append(out, item)
		}
	}
	return out
}

func crossFileFindings(sourcePath string, source []byte, mirror *MirrorJSON, index *headingIndex, overlay map[string][]byte, workspaceRoot string) []LinkDiagnostic {
	var out []LinkDiagnostic
	for _, l := range mirror.Links {
		file, anchor, ok := splitMarkdownFileHref(l.Href)
		if !ok {
			continue
		}
		target, err := resolveMarkdownTarget(sourcePath, file)
		if err != nil {
			continue
		}
		if broken, message := validateFileAnchor(target, anchor, index, overlay); broken {
			out = append(out, crossFileDiagnostic(sourcePath, l.Href, l.Range, message))
		}
	}
	for _, wiki := range findWikiLinks(source) {
		target, err := resolveWikiTarget(sourcePath, wiki.note, workspaceRoot, overlay)
		if err != nil || target == "" {
			out = append(out, crossFileDiagnostic(sourcePath, wiki.raw, wiki.rng, fmt.Sprintf("Wiki link %q does not match any Markdown file.", wiki.raw)))
			continue
		}
		if broken, message := validateFileAnchor(target, wiki.heading, index, overlay); broken {
			out = append(out, crossFileDiagnostic(sourcePath, wiki.raw, wiki.rng, message))
		}
	}
	return out
}

func incomingFindings(sourcePath string, source []byte, mirror *MirrorJSON, editedPath string, index *headingIndex, overlay map[string][]byte, workspaceRoot string) []LinkDiagnostic {
	var out []LinkDiagnostic
	for _, l := range mirror.Links {
		file, anchor, ok := splitMarkdownFileHref(l.Href)
		if !ok {
			continue
		}
		target, err := resolveMarkdownTarget(sourcePath, file)
		if err != nil || target != editedPath {
			continue
		}
		if broken, message := validateFileAnchor(target, anchor, index, overlay); broken {
			out = append(out, crossFileDiagnostic(sourcePath, l.Href, l.Range, message))
		}
	}
	for _, wiki := range findWikiLinks(source) {
		target, err := resolveWikiTarget(sourcePath, wiki.note, workspaceRoot, overlay)
		if err != nil || target != editedPath {
			continue
		}
		if broken, message := validateFileAnchor(target, wiki.heading, index, overlay); broken {
			out = append(out, crossFileDiagnostic(sourcePath, wiki.raw, wiki.rng, message))
		}
	}
	return out
}

func validateFileAnchor(target, anchor string, index *headingIndex, overlay map[string][]byte) (bool, string) {
	mirror, ok := index.get(target)
	if !ok {
		raw, exists := overlay[target]
		if !exists {
			data, err := os.ReadFile(target)
			if err != nil {
				return true, fmt.Sprintf("Link target %q does not match any Markdown file.", target)
			}
			raw = data
		}
		parsed, _, err := parseMarkdownBytes(raw, target)
		if err != nil {
			return true, fmt.Sprintf("Link target %q could not be parsed.", target)
		}
		index.add(target, parsed)
		mirror = parsed
	}
	if strings.TrimSpace(anchor) == "" {
		return false, ""
	}
	if headingMatches(mirror, anchor) {
		return false, ""
	}
	return true, fmt.Sprintf("Link target %q does not match any heading in %s.", anchor, filepath.Base(target))
}

func headingMatches(mirror *MirrorJSON, anchor string) bool {
	wantSlug := Slugify(anchor)
	wantNorm := NormalizeTitle(anchor)
	for _, s := range mirror.Sections {
		if Slugify(s.Title) == wantSlug || s.TitleNorm == wantNorm {
			return true
		}
	}
	return false
}

func crossFileDiagnostic(path, href string, rng SourceRange, message string) LinkDiagnostic {
	return LinkDiagnostic{
		Diagnostic: Diagnostic{
			ID:       DeriveDiagID(path, DiagBrokenCrossFileLink, rng.StartByte),
			Severity: SeverityError,
			Code:     DiagBrokenCrossFileLink,
			Message:  message,
			Range:    rng,
			Status:   StatusOpen,
		},
		Path: path,
		Href: href,
	}
}

type headingIndex struct {
	byPath map[string]*MirrorJSON
}

func newHeadingIndex() *headingIndex {
	return &headingIndex{byPath: map[string]*MirrorJSON{}}
}

func (h *headingIndex) add(path string, mirror *MirrorJSON) {
	h.byPath[path] = mirror
}

func (h *headingIndex) get(path string) (*MirrorJSON, bool) {
	m, ok := h.byPath[path]
	return m, ok
}

func parseMarkdownBytes(source []byte, path string) (*MirrorJSON, []byte, error) {
	if strings.HasSuffix(path, ".mx") || IsMXFile(source) {
		mirror, err := ParseMX(source, path)
		if err != nil {
			return nil, nil, err
		}
		return mirror, StripMXMarkers(source), nil
	}
	mirror, err := Parse(source, path)
	if err != nil {
		return nil, nil, err
	}
	return mirror, source, nil
}

func splitMarkdownFileHref(href string) (file, anchor string, ok bool) {
	href = strings.TrimSpace(href)
	if href == "" || strings.HasPrefix(href, "#") || strings.Contains(href, "://") {
		return "", "", false
	}
	if decoded, err := url.PathUnescape(href); err == nil {
		href = decoded
	}
	file, anchor, _ = strings.Cut(href, "#")
	file = strings.TrimSpace(file)
	if file == "" || !isMarkdownFilename(file) {
		return "", "", false
	}
	return file, anchor, true
}

func resolveMarkdownTarget(sourcePath, file string) (string, error) {
	if filepath.IsAbs(file) {
		return canonicalPath(file)
	}
	return canonicalPath(filepath.Join(filepath.Dir(sourcePath), file))
}

func resolveWikiTarget(sourcePath, note, workspaceRoot string, overlay map[string][]byte) (string, error) {
	note = strings.TrimSpace(note)
	if note == "" {
		return "", fmt.Errorf("empty wiki link")
	}
	candidates := wikiFileCandidates(note)
	try := func(base string) string {
		for _, name := range candidates {
			path := filepath.Join(base, name)
			if canon, err := canonicalPath(path); err == nil {
				if _, ok := overlay[canon]; ok {
					return canon
				}
				if _, err := os.Stat(canon); err == nil {
					return canon
				}
			}
		}
		return ""
	}
	if filepath.IsAbs(note) {
		for _, name := range candidates {
			if canon, err := canonicalPath(name); err == nil {
				if _, err := os.Stat(canon); err == nil {
					return canon, nil
				}
			}
		}
	}
	if found := try(filepath.Dir(sourcePath)); found != "" {
		return found, nil
	}
	if workspaceRoot != "" {
		if found := try(workspaceRoot); found != "" {
			return found, nil
		}
		if match := uniqueWikiMatch(workspaceRoot, note); match != "" {
			return match, nil
		}
	}
	return "", fmt.Errorf("wiki target not found")
}

func wikiFileCandidates(note string) []string {
	note = strings.TrimSuffix(note, "/")
	if isMarkdownFilename(note) {
		return []string{note}
	}
	return []string{note + ".md", note + ".markdown", note + ".mx"}
}

func uniqueWikiMatch(root, note string) string {
	want := strings.ToLower(strings.TrimSuffix(filepath.Base(note), filepath.Ext(note)))
	var match string
	_ = filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			name := d.Name()
			if path != root && (skipWorkspaceDirs[name] || strings.HasPrefix(name, ".")) {
				return filepath.SkipDir
			}
			return nil
		}
		if !isMarkdownFilename(path) {
			return nil
		}
		base := strings.ToLower(strings.TrimSuffix(d.Name(), filepath.Ext(d.Name())))
		if base != want {
			return nil
		}
		canon, err := canonicalPath(path)
		if err != nil {
			return nil
		}
		if match != "" && match != canon {
			match = ""
			return filepath.SkipAll
		}
		match = canon
		return nil
	})
	return match
}

type wikiLink struct {
	raw     string
	note    string
	heading string
	rng     SourceRange
}

func findWikiLinks(source []byte) []wikiLink {
	matches := wikiLinkPattern.FindAllSubmatchIndex(source, -1)
	out := make([]wikiLink, 0, len(matches))
	for _, loc := range matches {
		raw := string(source[loc[0]:loc[1]])
		note := strings.TrimSpace(string(source[loc[2]:loc[3]]))
		heading := ""
		if loc[4] >= 0 {
			heading = strings.TrimSpace(string(source[loc[4]:loc[5]]))
		}
		out = append(out, wikiLink{
			raw:     raw,
			note:    note,
			heading: heading,
			rng:     computeRange(source, loc[0], loc[1]),
		})
	}
	return out
}

func referenceNeedles(editedPath, workspaceRoot string) [][]byte {
	base := filepath.Base(editedPath)
	stem := strings.TrimSuffix(base, filepath.Ext(base))
	needles := [][]byte{[]byte(base), []byte("[[" + stem)}
	if rel, err := filepath.Rel(workspaceRoot, editedPath); err == nil && !strings.HasPrefix(rel, "..") {
		needles = append(needles, []byte(filepath.ToSlash(rel)))
	}
	return needles
}

func mentionsAny(source []byte, needles [][]byte) bool {
	lower := bytesToLower(source)
	for _, needle := range needles {
		if len(needle) == 0 {
			continue
		}
		if bytesContainsFold(lower, needle) {
			return true
		}
	}
	return false
}

func bytesToLower(source []byte) []byte {
	out := make([]byte, len(source))
	for i, b := range source {
		if b >= 'A' && b <= 'Z' {
			out[i] = b + 32
		} else {
			out[i] = b
		}
	}
	return out
}

func bytesContainsFold(lowerSource, needle []byte) bool {
	n := bytesToLower(needle)
	return strings.Contains(string(lowerSource), string(n))
}

func isMarkdownFilename(path string) bool {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".md", ".markdown", ".mx":
		return true
	default:
		return false
	}
}

func canonicalPath(path string) (string, error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	if resolved, err := filepath.EvalSymlinks(abs); err == nil {
		return resolved, nil
	}
	return filepath.Clean(abs), nil
}

func findingKeys(findings []LinkDiagnostic) map[string]int {
	keys := make(map[string]int, len(findings))
	for _, f := range findings {
		key := f.Path + "\n" + f.Code + "\n" + f.Href + "\n" + f.Message
		keys[key]++
	}
	return keys
}

// DefaultWorkspaceRoot returns cwd when the file lives inside it, otherwise
// the file's directory. That keeps a vault-wide scan available to agent edits
// without requiring a separate vault product surface.
func DefaultWorkspaceRoot(filePath string) string {
	filePath, err := canonicalPath(filePath)
	if err != nil {
		return filepath.Dir(filePath)
	}
	cwd, err := os.Getwd()
	if err != nil {
		return filepath.Dir(filePath)
	}
	cwd, err = canonicalPath(cwd)
	if err != nil {
		return filepath.Dir(filePath)
	}
	rel, err := filepath.Rel(cwd, filePath)
	if err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(os.PathSeparator)) {
		return cwd
	}
	return filepath.Dir(filePath)
}
