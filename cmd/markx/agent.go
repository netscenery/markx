package main

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/spf13/cobra"
	"netscenery.com/markx/core"
)

var (
	agentOp         string
	agentPath       string
	agentSectionID  string
	agentWorkspace  string
	agentWrite      bool
	agentEmitSource bool
)

var agentCmd = &cobra.Command{
	Use:   "agent [--op outline|read|links|diagnostics|edit] --path <file>",
	Short: "Compact JSON helpers for AI agent integrations",
	Long:  "Emit compact structured Markdown facts (outline, section read, links, diagnostics, or a structure-aware edit) for agent tool integrations. Edit operations are read as a JSON array from stdin. After an edit, the result includes compact link and heading-anchor diagnostics for the file and nearby Markdown notes.",
	Args:  cobra.NoArgs,
	RunE: func(cmd *cobra.Command, args []string) error {
		if agentPath == "" {
			return fmt.Errorf("--path is required")
		}
		return executeAgent(agentOp, agentPath, agentSectionID, agentWorkspace, agentWrite, agentEmitSource, os.Stdin)
	},
}

// executeAgent runs one compact JSON agent operation and writes the result to
// stdout. Top-level aliases (outline, read, links, diagnostics) share this path
// with `markx agent --op ...` so both surfaces stay identical.
func executeAgent(op, path, sectionID, workspace string, write, emitSource bool, opsInput io.Reader) error {
	absPath, err := filepath.Abs(path)
	if err != nil {
		return fmt.Errorf("resolving path: %w", err)
	}
	if resolved, err := filepath.EvalSymlinks(absPath); err == nil {
		absPath = resolved
	}
	source, err := os.ReadFile(absPath)
	if err != nil {
		return fmt.Errorf("reading file: %w", err)
	}

	prevSection, prevWorkspace, prevWrite, prevEmit := agentSectionID, agentWorkspace, agentWrite, agentEmitSource
	agentSectionID, agentWorkspace, agentWrite, agentEmitSource = sectionID, workspace, write, emitSource
	defer func() {
		agentSectionID, agentWorkspace, agentWrite, agentEmitSource = prevSection, prevWorkspace, prevWrite, prevEmit
	}()

	var out interface{}
	switch op {
	case "outline":
		var m *core.MirrorJSON
		if m, _, err = parseAgentDocument(source, absPath); err == nil {
			out = agentOutlineFrom(m)
		}
	case "read":
		var m *core.MirrorJSON
		var text []byte
		if m, text, err = parseAgentDocument(source, absPath); err == nil {
			out, err = agentReadFrom(m, text, sectionID)
		}
	case "links":
		var m *core.MirrorJSON
		if m, _, err = parseAgentDocument(source, absPath); err == nil {
			out = agentLinksFrom(m)
		}
	case "diagnostics":
		var m *core.MirrorJSON
		if m, _, err = parseAgentDocument(source, absPath); err == nil {
			out = agentDiagnosticsFrom(m)
		}
	case "edit":
		out, err = agentEditFrom(source, absPath, opsInput)
	default:
		err = fmt.Errorf("unsupported --op %q (want outline|read|links|diagnostics|edit)", op)
	}
	if err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(out)
}

// parseAgentDocument parses either format and returns the mirror together with
// the text its byte ranges address. For a .mx file that text is the
// marker-stripped source, because ParseMX parses the stripped bytes: slicing the
// raw file with those offsets would be off by every marker before the cut.
func parseAgentDocument(source []byte, path string) (*core.MirrorJSON, []byte, error) {
	if isMXSource(source, path) {
		mirror, err := core.ParseMX(source, path)
		if err != nil {
			return nil, nil, err
		}
		return mirror, core.StripMXMarkers(source), nil
	}
	mirror, err := core.Parse(source, path)
	if err != nil {
		return nil, nil, err
	}
	return mirror, source, nil
}

func isMXSource(source []byte, path string) bool {
	return strings.HasSuffix(path, ".mx") || core.IsMXFile(source)
}

type agentDoc struct {
	ID          string `json:"id"`
	Path        string `json:"path"`
	Title       string `json:"title"`
	ContentHash string `json:"content_hash,omitempty"`
	Size        int    `json:"size,omitempty"`
}

type agentSection struct {
	ID       string   `json:"id"`
	Level    int      `json:"level"`
	Number   string   `json:"number"`
	Title    string   `json:"title"`
	ParentID string   `json:"parent_id,omitempty"`
	ChildIDs []string `json:"child_ids,omitempty"`
}

type agentSummary struct {
	Sections    int `json:"sections"`
	Blocks      int `json:"blocks"`
	Links       int `json:"links"`
	Diagnostics int `json:"diagnostics"`
}

type agentOutline struct {
	Op       string         `json:"op"`
	Document agentDoc       `json:"document"`
	Sections []agentSection `json:"sections"`
	Summary  agentSummary   `json:"summary"`
}

type agentBlock struct {
	ID        string `json:"id"`
	Type      string `json:"type"`
	StartLine int    `json:"start_line"`
	Preview   string `json:"preview,omitempty"`
}

type agentRead struct {
	Op       string        `json:"op"`
	Document agentDoc      `json:"document"`
	Section  *agentSection `json:"section,omitempty"`
	Markdown string        `json:"markdown"`
	Blocks   []agentBlock  `json:"blocks,omitempty"`
}

type agentLink struct {
	ID              string `json:"id"`
	Text            string `json:"text"`
	Href            string `json:"href"`
	Kind            string `json:"kind"`
	Status          string `json:"status,omitempty"`
	SourceSectionID string `json:"source_section_id,omitempty"`
	TargetKind      string `json:"target_kind,omitempty"`
	TargetSectionID string `json:"target_section_id,omitempty"`
}

type agentLinks struct {
	Op       string      `json:"op"`
	Document agentDoc    `json:"document"`
	Links    []agentLink `json:"links"`
	Summary  struct {
		Total    int `json:"total"`
		Internal int `json:"internal"`
		External int `json:"external"`
		Broken   int `json:"broken"`
	} `json:"summary"`
}

type agentDiagnostic struct {
	ID                string   `json:"id"`
	Severity          string   `json:"severity"`
	Code              string   `json:"code"`
	Message           string   `json:"message"`
	StartLine         int      `json:"start_line"`
	Path              string   `json:"path,omitempty"`
	Href              string   `json:"href,omitempty"`
	RelatedSectionIDs []string `json:"related_section_ids,omitempty"`
}

type agentLinkCheck struct {
	Broken       int `json:"broken"`
	Introduced   int `json:"introduced"`
	Resolved     int `json:"resolved"`
	FilesScanned int `json:"files_scanned"`
}

type agentDiagnostics struct {
	Op          string            `json:"op"`
	Document    agentDoc          `json:"document"`
	Diagnostics []agentDiagnostic `json:"diagnostics"`
	Summary     struct {
		Errors   int `json:"errors"`
		Warnings int `json:"warnings"`
		Info     int `json:"info"`
	} `json:"summary"`
}

type agentChange struct {
	ID      string   `json:"id"`
	Status  string   `json:"status"`
	Title   string   `json:"title,omitempty"`
	Changes []string `json:"changes,omitempty"`
}

type agentEdit struct {
	Op       string           `json:"op"`
	Document agentDoc         `json:"document"`
	Written  bool             `json:"written"`
	Summary  core.DiffSummary `json:"summary"`
	Changes  []agentChange    `json:"changes"`
	Sections []agentSection   `json:"sections"`
	// Diagnostics and LinkCheck report broken internal links and heading
	// anchors after the edit, including a targeted scan of nearby Markdown
	// files, so a caller can catch stale references without another round-trip.
	Diagnostics []agentDiagnostic `json:"diagnostics"`
	LinkCheck   agentLinkCheck    `json:"link_check"`
	// Source carries the complete edited document when --emit-source is set, so
	// a caller can perform the write itself instead of having this process do it.
	Source string `json:"source,omitempty"`
}

func agentDocFrom(m *core.MirrorJSON) agentDoc {
	return agentDoc{
		ID:          m.Document.ID,
		Path:        m.Document.Path,
		Title:       m.Document.Title,
		ContentHash: m.Document.ContentHash,
		Size:        m.Document.Size,
	}
}

func agentSectionFrom(s *core.Section) agentSection {
	return agentSection{
		ID:       s.ID,
		Level:    s.Level,
		Number:   s.Number,
		Title:    s.Title,
		ParentID: s.ParentID,
		ChildIDs: s.ChildIDs,
	}
}

func findAgentSection(m *core.MirrorJSON, id string) *core.Section {
	for i := range m.Sections {
		if m.Sections[i].ID == id {
			return &m.Sections[i]
		}
	}
	return nil
}

func agentOutlineFrom(m *core.MirrorJSON) agentOutline {
	sections := make([]agentSection, 0, len(m.Sections))
	for i := range m.Sections {
		sections = append(sections, agentSectionFrom(&m.Sections[i]))
	}
	counts := make(map[string]int)
	countBlocks(m.Blocks, counts)
	blocks := 0
	for _, c := range counts {
		blocks += c
	}
	return agentOutline{
		Op:       "outline",
		Document: agentDocFrom(m),
		Sections: sections,
		Summary: agentSummary{
			Sections:    len(m.Sections),
			Blocks:      blocks,
			Links:       len(m.Links),
			Diagnostics: len(m.Diagnostics),
		},
	}
}

func agentReadFrom(m *core.MirrorJSON, source []byte, sectionID string) (agentRead, error) {
	doc := agentDocFrom(m)
	if sectionID == "" {
		return agentRead{
			Op:       "read",
			Document: doc,
			Markdown: string(source),
			Blocks:   agentBlocksFrom(m, source, ""),
		}, nil
	}
	sec := findAgentSection(m, sectionID)
	if sec == nil {
		return agentRead{}, fmt.Errorf("section not found: %s", sectionID)
	}
	// SectionSpan starts at the heading LINE (so "## " survives) and stops at the
	// start of the first child's heading line, so the slice never carries a
	// fragment of a neighboring heading.
	start, end := core.SectionSpan(source, m, sec, false)
	markdown := strings.TrimRight(string(source[start:end]), "\r\n")
	section := agentSectionFrom(sec)
	return agentRead{
		Op:       "read",
		Document: doc,
		Section:  &section,
		Markdown: markdown,
		Blocks:   agentBlocksFrom(m, source, sec.ID),
	}, nil
}

// agentBlocksFrom lists addressable block ids — the only way a caller can learn
// the ids that block.insert/block.replace/block.delete require. An empty
// sectionID lists every block in the document.
func agentBlocksFrom(m *core.MirrorJSON, source []byte, sectionID string) []agentBlock {
	var out []agentBlock
	var walk func(blocks []core.Block)
	walk = func(blocks []core.Block) {
		for i := range blocks {
			b := &blocks[i]
			if sectionID == "" || b.SectionID == sectionID {
				out = append(out, agentBlock{
					ID:        b.ID,
					Type:      b.Type,
					StartLine: b.Range.StartLine,
					Preview:   blockPreview(source, b),
				})
			}
			walk(b.Children)
		}
	}
	walk(m.Blocks)
	return out
}

const blockPreviewMaxRunes = 60

func blockPreview(source []byte, block *core.Block) string {
	start, end := block.Range.StartByte, block.Range.EndByte
	if start < 0 || end > len(source) || start >= end {
		return ""
	}
	text := strings.TrimSpace(string(source[start:end]))
	if idx := strings.IndexByte(text, '\n'); idx >= 0 {
		text = strings.TrimSpace(text[:idx])
	}
	runes := []rune(text)
	if len(runes) > blockPreviewMaxRunes {
		return string(runes[:blockPreviewMaxRunes]) + "…"
	}
	return text
}

func agentLinksFrom(m *core.MirrorJSON) agentLinks {
	out := agentLinks{Op: "links", Document: agentDocFrom(m)}
	for _, l := range m.Links {
		al := agentLink{
			ID:              l.ID,
			Text:            l.Text,
			Href:            l.Href,
			Kind:            l.Kind,
			Status:          l.Status,
			SourceSectionID: l.SourceSectionID,
		}
		if l.Target == nil {
			out.Summary.Broken++
		} else {
			al.TargetKind = l.Target.Kind
			al.TargetSectionID = l.Target.SectionID
			if l.Target.Kind == core.TargetKindExternal {
				out.Summary.External++
			} else {
				out.Summary.Internal++
			}
		}
		out.Links = append(out.Links, al)
	}
	out.Summary.Total = len(out.Links)
	return out
}

func agentDiagnosticsFrom(m *core.MirrorJSON) agentDiagnostics {
	out := agentDiagnostics{Op: "diagnostics", Document: agentDocFrom(m)}
	for _, d := range m.Diagnostics {
		out.Diagnostics = append(out.Diagnostics, agentDiagnostic{
			ID:                d.ID,
			Severity:          d.Severity,
			Code:              d.Code,
			Message:           d.Message,
			StartLine:         d.Range.StartLine,
			RelatedSectionIDs: d.RelatedSectionIDs,
		})
		switch d.Severity {
		case core.SeverityError:
			out.Summary.Errors++
		case core.SeverityWarning:
			out.Summary.Warnings++
		case core.SeverityInfo:
			out.Summary.Info++
		}
	}
	return out
}

func agentEditFrom(source []byte, absPath string, opsInput io.Reader) (agentEdit, error) {
	var ops []core.EditOperation
	if err := json.NewDecoder(opsInput).Decode(&ops); err != nil {
		return agentEdit{}, fmt.Errorf("parsing edit operations from stdin: %w", err)
	}
	if len(ops) == 0 {
		return agentEdit{}, fmt.Errorf("no edit operations provided on stdin")
	}

	// .mx files address sections by their embedded ids, while ApplyEdits works
	// in derived-id space over the stripped source. Map ids both ways: ops go
	// embedded->derived before the edit, and afterwards the mirror is reconciled
	// back to embedded ids so the written markers and the returned outline keep
	// the stable embedded ids.
	isMX := isMXSource(source, absPath)
	cleanSource := core.StripMXMarkers(source)

	originalMirror, originalText, err := parseAgentDocument(source, absPath)
	if err != nil {
		return agentEdit{}, fmt.Errorf("parsing original document: %w", err)
	}

	var mxMirror *core.MirrorJSON
	var derivedToEmbedded map[string]string
	if isMX {
		mx, err := core.ParseMX(source, absPath)
		if err != nil {
			return agentEdit{}, fmt.Errorf("parsing .mx file: %w", err)
		}
		mxMirror = mx
		cleanMirror, err := core.Parse(cleanSource, absPath)
		if err != nil {
			return agentEdit{}, fmt.Errorf("parsing .mx file: %w", err)
		}
		embeddedToDerived, reverse := buildMxIDMaps(mxMirror, cleanMirror)
		derivedToEmbedded = reverse
		ops = translateEditOps(ops, embeddedToDerived)
	}

	draft, err := core.ApplyEdits(cleanSource, absPath, ops)
	if err != nil {
		return agentEdit{}, fmt.Errorf("applying edits: %w", err)
	}

	if isMX {
		// Reuse the core reconciler to restore embedded ids on the edited mirror:
		// unchanged sections match by fingerprint, renamed/moved sections by
		// title/content, and inserted sections keep their fresh derived id.
		core.Reconcile(mxMirror, draft.Mirror)
	}

	workspace := agentWorkspace
	if workspace == "" {
		workspace = core.DefaultWorkspaceRoot(absPath)
	} else if resolved, err := filepath.Abs(workspace); err == nil {
		workspace = resolved
	}
	linkReport, err := core.CheckPostEditLinks(core.PostEditLinkInput{
		Path:           absPath,
		OriginalSource: originalText,
		EditedSource:   draft.Source,
		OriginalMirror: originalMirror,
		EditedMirror:   draft.Mirror,
		WorkspaceRoot:  workspace,
	})
	if err != nil {
		return agentEdit{}, fmt.Errorf("checking links after edit: %w", err)
	}

	writeSource := draft.Source
	if isMX {
		writeSource = core.WriteMX(draft.Source, draft.Mirror)
	}

	written := false
	if agentWrite {
		if err := os.WriteFile(absPath, writeSource, 0644); err != nil {
			return agentEdit{}, fmt.Errorf("writing file: %w", err)
		}
		written = true
	}

	out := agentEdit{
		Op:          "edit",
		Document:    agentDocFrom(draft.Mirror),
		Written:     written,
		Summary:     draft.Diff.Summary,
		Diagnostics: agentLinkDiagnostics(linkReport),
		LinkCheck: agentLinkCheck{
			Broken:       linkReport.Broken,
			Introduced:   linkReport.Introduced,
			Resolved:     linkReport.Resolved,
			FilesScanned: linkReport.FilesScanned,
		},
	}
	if agentEmitSource {
		// The caller (the dsh plugin) writes these exact bytes through its own
		// filesystem seam instead of letting this process touch the file, so the
		// write stays inside the harness's sandbox, approval, and staleness rules.
		out.Source = string(writeSource)
	}
	for _, sc := range draft.Diff.Sections {
		ch := agentChange{ID: mapMXID(sc.ID, derivedToEmbedded), Status: sc.Status, Changes: sc.Changes}
		switch {
		case sc.New != nil:
			ch.Title = sc.New.Title
		case sc.Old != nil:
			ch.Title = sc.Old.Title
		}
		out.Changes = append(out.Changes, ch)
	}
	for i := range draft.Mirror.Sections {
		out.Sections = append(out.Sections, agentSectionFrom(&draft.Mirror.Sections[i]))
	}
	return out, nil
}

func agentLinkDiagnostics(report core.PostEditLinkReport) []agentDiagnostic {
	out := make([]agentDiagnostic, 0, len(report.Diagnostics))
	for _, d := range report.Diagnostics {
		out = append(out, agentDiagnostic{
			ID:                d.ID,
			Severity:          d.Severity,
			Code:              d.Code,
			Message:           d.Message,
			StartLine:         d.Range.StartLine,
			Path:              d.Path,
			Href:              d.Href,
			RelatedSectionIDs: d.RelatedSectionIDs,
		})
	}
	return out
}

// buildMxIDMaps aligns the .mx mirror (embedded ids) with the clean-source
// mirror (derived ids). Both are built from the same AST, so section i in one
// corresponds to section i in the other.
func buildMxIDMaps(mxMirror, cleanMirror *core.MirrorJSON) (map[string]string, map[string]string) {
	embeddedToDerived := make(map[string]string, len(mxMirror.Sections))
	derivedToEmbedded := make(map[string]string, len(mxMirror.Sections))
	for i := range mxMirror.Sections {
		if i >= len(cleanMirror.Sections) {
			break
		}
		embedded := mxMirror.Sections[i].ID
		derived := cleanMirror.Sections[i].ID
		embeddedToDerived[embedded] = derived
		derivedToEmbedded[derived] = embedded
	}
	return embeddedToDerived, derivedToEmbedded
}

// translateEditOps maps section-level ids in the operations from embedded to
// derived ids. Block ids are always derived (markers only annotate sections),
// so they pass through unchanged.
func translateEditOps(ops []core.EditOperation, embeddedToDerived map[string]string) []core.EditOperation {
	if len(embeddedToDerived) == 0 {
		return ops
	}
	translated := make([]core.EditOperation, len(ops))
	copy(translated, ops)
	for i := range translated {
		translated[i].SectionID = mapMXID(translated[i].SectionID, embeddedToDerived)
		translated[i].ParentID = mapMXID(translated[i].ParentID, embeddedToDerived)
		translated[i].AfterSectionID = mapMXID(translated[i].AfterSectionID, embeddedToDerived)
	}
	return translated
}

// mapMXID returns the mapped id, or the original when there is no mapping (or
// the id is empty, or the map is nil for plain .md edits).
func mapMXID(id string, idMap map[string]string) string {
	if id == "" || idMap == nil {
		return id
	}
	if mapped, ok := idMap[id]; ok {
		return mapped
	}
	return id
}

func init() {
	// A failed tool call must surface one actionable line, not the whole flag
	// reference: this command's caller is a program (the dsh plugin), and it
	// forwards the captured stderr tail to the model as the error message.
	// main() already prints the error, so cobra must not print it a second time.
	agentCmd.SilenceUsage = true
	agentCmd.SilenceErrors = true
	agentCmd.Flags().StringVar(&agentOp, "op", "", "operation: outline|read|links|diagnostics|edit")
	agentCmd.Flags().StringVar(&agentPath, "path", "", "target Markdown file")
	agentCmd.Flags().StringVar(&agentSectionID, "section", "", "section id (--op read)")
	agentCmd.Flags().StringVar(&agentWorkspace, "workspace", "", "folder to scan for cross-file links after --op edit (default: cwd when the file is inside it, otherwise the file's directory)")
	agentCmd.Flags().BoolVar(&agentWrite, "write", false, "write the edited draft back to the file (--op edit)")
	agentCmd.Flags().BoolVar(&agentEmitSource, "emit-source", false, "include the complete edited document in the JSON result (--op edit)")
	rootCmd.AddCommand(agentCmd)
}
