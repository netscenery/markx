package core

type MirrorJSON struct {
	SchemaVersion int          `json:"schema_version"`
	Engine        string       `json:"engine"`
	EngineVersion string       `json:"engine_version"`
	Document      Document     `json:"document"`
	Sections      []Section    `json:"sections"`
	Blocks        []Block      `json:"blocks"`
	Links         []Link       `json:"links"`
	Diagnostics   []Diagnostic `json:"diagnostics"`
}

type Document struct {
	ID          string `json:"id"`
	Path        string `json:"path"`
	Title       string `json:"title"`
	ContentHash string `json:"content_hash"`
	Size        int    `json:"size"`
	Mtime       int64  `json:"mtime"`
	IndexedAt   string `json:"indexed_at"`
}

type Section struct {
	ID           string      `json:"id"`
	Fingerprint  string      `json:"fingerprint"`
	File         string      `json:"file"`
	Level        int         `json:"level"`
	Number       string      `json:"number"`
	Title        string      `json:"title"`
	TitleNorm    string      `json:"title_norm"`
	HeadingRange SourceRange `json:"heading_range"`
	ContentRange SourceRange `json:"content_range"`
	ContentHash  string      `json:"content_hash"`
	ParentID     string      `json:"parent_id,omitempty"`
	ChildIDs     []string    `json:"child_ids"`
	PrevID       string      `json:"prev_id,omitempty"`
	NextID       string      `json:"next_id,omitempty"`
	Status       string      `json:"status"`
}

type Block struct {
	ID        string      `json:"id"`
	SectionID string      `json:"section_id"`
	Type      string      `json:"type"`
	Range     SourceRange `json:"range"`
	TextHash  string      `json:"text_hash"`
	Status    string      `json:"status"`
	Ordered   *bool       `json:"ordered,omitempty"`
	Children  []Block     `json:"children,omitempty"`
}

type Link struct {
	ID              string      `json:"id"`
	SourceBlockID   string      `json:"source_block_id"`
	SourceSectionID string      `json:"source_section_id"`
	Range           SourceRange `json:"range"`
	Text            string      `json:"text"`
	Href            string      `json:"href"`
	Target          *LinkTarget `json:"target,omitempty"`
	Kind            string      `json:"kind"`
	Status          string      `json:"status"`
}

type LinkTarget struct {
	Kind      string `json:"kind"`
	SectionID string `json:"section_id,omitempty"`
	Path      string `json:"path,omitempty"`
}

type Diagnostic struct {
	ID                string         `json:"id"`
	Severity          string         `json:"severity"`
	Code              string         `json:"code"`
	Message           string         `json:"message"`
	Range             SourceRange    `json:"range"`
	RelatedSectionIDs []string       `json:"related_section_ids,omitempty"`
	Status            string         `json:"status"`
	Fix               *DiagnosticFix `json:"fix,omitempty"`
}

type DiagnosticFix struct {
	Label       string      `json:"label"`
	Range       SourceRange `json:"range"`
	Replacement string      `json:"replacement"`
}

const (
	StatusActive = "active"
	StatusOpen   = "open"

	SeverityError   = "error"
	SeverityWarning = "warning"
	SeverityInfo    = "info"

	DiagDuplicateHeading       = "duplicate_heading"
	DiagBrokenLink             = "broken_link"
	DiagHardCodedSectionNumber = "hard_coded_section_number"
	DiagMissingHeadingText     = "missing_heading_text"
	DiagUnstableAnchor         = "unstable_anchor"
	DiagHeadingLevelJump       = "heading_level_jump"
	DiagLinkLabelOutOfSync     = "link_label_out_of_sync"
	DiagBrokenCrossFileLink    = "broken_cross_file_link"
	DiagOrphanFootnote         = "orphan_footnote"
	DiagUnsupportedMarkdown    = "unsupported_markdown"

	LinkKindMarkdown = "markdown_link"
	LinkKindAutolink = "autolink"
	LinkKindImage    = "image"

	TargetKindSection  = "section"
	TargetKindExternal = "external"
)
