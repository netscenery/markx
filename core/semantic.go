package core

import (
	"context"
	"fmt"
	"regexp"
	"sort"
	"strings"
)

const (
	SemanticReferenceKindRelative = "relative_reference"

	SemanticDecisionLinked      = "linked"
	SemanticDecisionNeedsReview = "needs_review"
	SemanticDecisionNoDecision  = "no_decision"

	SemanticDriftUnchanged = "unchanged"
	SemanticDriftChanged   = "changed"
	SemanticDriftMissing   = "missing"
)

type SemanticGraph struct {
	SchemaVersion int                 `json:"schema_version"`
	Engine        string              `json:"engine"`
	EngineVersion string              `json:"engine_version"`
	Document      Document            `json:"document"`
	References    []SemanticReference `json:"references"`
}

type SemanticReference struct {
	ID              string              `json:"id"`
	Kind            string              `json:"kind"`
	SourceBlockID   string              `json:"source_block_id"`
	SourceSectionID string              `json:"source_section_id"`
	Range           SourceRange         `json:"range"`
	Text            string              `json:"text"`
	Context         string              `json:"context"`
	Candidates      []SemanticCandidate `json:"candidates"`
	Decision        *SemanticDecision   `json:"decision,omitempty"`
}

type SemanticCandidate struct {
	SectionID   string   `json:"section_id"`
	Title       string   `json:"title"`
	Score       float64  `json:"score"`
	Signals     []string `json:"signals"`
	ContentHash string   `json:"content_hash"`
}

type SemanticDecision struct {
	Status            string  `json:"status"`
	TargetSectionID   string  `json:"target_section_id,omitempty"`
	Confidence        float64 `json:"confidence"`
	Rationale         string  `json:"rationale,omitempty"`
	TargetContentHash string  `json:"target_content_hash,omitempty"`
}

type SemanticLinkRequest struct {
	Reference  SemanticReference   `json:"reference"`
	Candidates []SemanticCandidate `json:"candidates"`
}

type SemanticLinker interface {
	LinkSemanticReference(ctx context.Context, req SemanticLinkRequest) (*SemanticDecision, error)
}

type SemanticOptions struct {
	Linker        SemanticLinker
	MaxCandidates int
}

type SemanticDriftResult struct {
	ReferenceID     string `json:"reference_id"`
	Status          string `json:"status"`
	TargetSectionID string `json:"target_section_id,omitempty"`
	PreviousHash    string `json:"previous_hash,omitempty"`
	CurrentHash     string `json:"current_hash,omitempty"`
	Message         string `json:"message,omitempty"`
}

func BuildSemanticGraph(ctx context.Context, source []byte, mirror *MirrorJSON, opts SemanticOptions) (*SemanticGraph, error) {
	if mirror == nil {
		return nil, fmt.Errorf("mirror is required")
	}
	maxCandidates := opts.MaxCandidates
	if maxCandidates <= 0 {
		maxCandidates = 5
	}

	refs := DetectSemanticReferences(source, mirror)
	for i := range refs {
		refs[i].Candidates = GenerateSemanticCandidates(refs[i], mirror, maxCandidates)
		if opts.Linker != nil {
			decision, err := opts.Linker.LinkSemanticReference(ctx, SemanticLinkRequest{
				Reference:  refs[i],
				Candidates: refs[i].Candidates,
			})
			if err != nil {
				return nil, err
			}
			refs[i].Decision = decision
		}
	}

	return &SemanticGraph{
		SchemaVersion: SchemaVersion,
		Engine:        EngineName,
		EngineVersion: EngineVersion,
		Document:      mirror.Document,
		References:    refs,
	}, nil
}

var semanticCuePattern = regexp.MustCompile(`(?i)\b(the\s+)?(above|below|previous|next|earlier|later|preceding|following)\s+(section|design|approach|proposal|architecture|plan|content|discussion)\b`)

func DetectSemanticReferences(source []byte, mirror *MirrorJSON) []SemanticReference {
	var refs []SemanticReference
	for _, block := range allBlocks(mirror.Blocks) {
		if block.Type != "paragraph" {
			continue
		}
		if block.Range.StartByte < 0 || block.Range.EndByte > len(source) || block.Range.StartByte >= block.Range.EndByte {
			continue
		}
		text := string(source[block.Range.StartByte:block.Range.EndByte])
		matches := semanticCuePattern.FindAllStringIndex(text, -1)
		for _, match := range matches {
			absStart := block.Range.StartByte + match[0]
			absEnd := block.Range.StartByte + match[1]
			ref := SemanticReference{
				ID:              DeriveSemanticRefID(mirror.Document.Path, block.ID, absStart),
				Kind:            SemanticReferenceKindRelative,
				SourceBlockID:   block.ID,
				SourceSectionID: block.SectionID,
				Range:           computeRange(source, absStart, absEnd),
				Text:            strings.TrimSpace(string(source[absStart:absEnd])),
				Context:         sentenceAround(source, block.Range.StartByte, block.Range.EndByte, absStart, absEnd),
			}
			refs = append(refs, ref)
		}
	}
	return refs
}

func GenerateSemanticCandidates(ref SemanticReference, mirror *MirrorJSON, max int) []SemanticCandidate {
	if max <= 0 {
		max = 5
	}
	source := findSectionByID(mirror.Sections, ref.SourceSectionID)
	if source == nil {
		return nil
	}

	var candidates []SemanticCandidate
	addCandidate := func(sectionID string, score float64, signals ...string) {
		if sectionID == "" || sectionID == ref.SourceSectionID {
			return
		}
		section := findSectionByID(mirror.Sections, sectionID)
		if section == nil {
			return
		}
		for i := range candidates {
			if candidates[i].SectionID == sectionID {
				if score > candidates[i].Score {
					candidates[i].Score = score
				}
				candidates[i].Signals = appendUnique(candidates[i].Signals, signals...)
				return
			}
		}
		candidates = append(candidates, SemanticCandidate{
			SectionID:   section.ID,
			Title:       section.Title,
			Score:       score,
			Signals:     append([]string(nil), signals...),
			ContentHash: section.ContentHash,
		})
	}

	text := strings.ToLower(ref.Text + " " + ref.Context)
	if containsAny(text, "above", "previous", "earlier", "preceding") {
		addCandidate(source.PrevID, 0.95, "relative_previous")
		addCandidate(source.ParentID, 0.65, "parent_context")
	}
	if containsAny(text, "below", "next", "later", "following") {
		addCandidate(source.NextID, 0.95, "relative_next")
	}

	contextTokens := tokenSet(ref.Context)
	for _, section := range mirror.Sections {
		if section.ID == ref.SourceSectionID {
			continue
		}
		overlap := titleOverlapScore(contextTokens, section.Title)
		if overlap > 0 {
			addCandidate(section.ID, 0.45+overlap*0.35, "title_overlap")
		}
	}

	sort.SliceStable(candidates, func(i, j int) bool {
		if candidates[i].Score == candidates[j].Score {
			return candidates[i].SectionID < candidates[j].SectionID
		}
		return candidates[i].Score > candidates[j].Score
	})
	if len(candidates) > max {
		candidates = candidates[:max]
	}
	return candidates
}

type HeuristicSemanticLinker struct {
	MinConfidence float64
}

func (h HeuristicSemanticLinker) LinkSemanticReference(ctx context.Context, req SemanticLinkRequest) (*SemanticDecision, error) {
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	default:
	}
	minConfidence := h.MinConfidence
	if minConfidence == 0 {
		minConfidence = 0.8
	}
	if len(req.Candidates) == 0 || req.Candidates[0].Score < minConfidence {
		return &SemanticDecision{
			Status:     SemanticDecisionNeedsReview,
			Confidence: 0,
			Rationale:  "No candidate passed the confidence threshold.",
		}, nil
	}
	best := req.Candidates[0]
	return &SemanticDecision{
		Status:            SemanticDecisionLinked,
		TargetSectionID:   best.SectionID,
		Confidence:        best.Score,
		Rationale:         "Selected highest-scoring deterministic candidate.",
		TargetContentHash: best.ContentHash,
	}, nil
}

func VerifySemanticDrift(graph *SemanticGraph, current *MirrorJSON) []SemanticDriftResult {
	if graph == nil || current == nil {
		return nil
	}
	var results []SemanticDriftResult
	for _, ref := range graph.References {
		if ref.Decision == nil || ref.Decision.TargetSectionID == "" {
			continue
		}
		currentSection := findSectionByID(current.Sections, ref.Decision.TargetSectionID)
		result := SemanticDriftResult{
			ReferenceID:     ref.ID,
			TargetSectionID: ref.Decision.TargetSectionID,
			PreviousHash:    ref.Decision.TargetContentHash,
		}
		if currentSection == nil {
			result.Status = SemanticDriftMissing
			result.Message = "Target section is no longer present."
		} else {
			result.CurrentHash = currentSection.ContentHash
			if ref.Decision.TargetContentHash == "" || ref.Decision.TargetContentHash == currentSection.ContentHash {
				result.Status = SemanticDriftUnchanged
			} else {
				result.Status = SemanticDriftChanged
				result.Message = "Target section content changed; semantic reference should be re-verified."
			}
		}
		results = append(results, result)
	}
	return results
}

func sentenceAround(source []byte, blockStart int, blockEnd int, refStart int, refEnd int) string {
	start := refStart
	for start > blockStart {
		if strings.ContainsRune(".!?\n", rune(source[start-1])) {
			break
		}
		start--
	}
	end := refEnd
	for end < blockEnd {
		if strings.ContainsRune(".!?\n", rune(source[end])) {
			end++
			break
		}
		end++
	}
	return strings.TrimSpace(string(source[start:end]))
}

func containsAny(text string, words ...string) bool {
	for _, word := range words {
		if strings.Contains(text, word) {
			return true
		}
	}
	return false
}

func tokenSet(text string) map[string]bool {
	tokens := make(map[string]bool)
	for _, field := range strings.FieldsFunc(strings.ToLower(text), func(r rune) bool {
		return r < 'a' || r > 'z'
	}) {
		if len(field) >= 4 {
			tokens[field] = true
		}
	}
	return tokens
}

func titleOverlapScore(tokens map[string]bool, title string) float64 {
	titleTokens := tokenSet(title)
	if len(titleTokens) == 0 {
		return 0
	}
	matches := 0
	for token := range titleTokens {
		if tokens[token] {
			matches++
		}
	}
	return float64(matches) / float64(len(titleTokens))
}

func appendUnique(values []string, more ...string) []string {
	seen := make(map[string]bool, len(values)+len(more))
	for _, value := range values {
		seen[value] = true
	}
	for _, value := range more {
		if !seen[value] {
			values = append(values, value)
			seen[value] = true
		}
	}
	return values
}
