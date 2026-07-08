package core

import (
	"context"
	"testing"
)

func TestDetectSemanticReferences(t *testing.T) {
	source := []byte("# Doc\n\n## Architecture\n\nThe service is stateless.\n\n## Rollout\n\nThis depends on the above design.\n")
	mirror, err := Parse(source, "test.md")
	if err != nil {
		t.Fatal(err)
	}

	refs := DetectSemanticReferences(source, mirror)
	if len(refs) != 1 {
		t.Fatalf("refs = %d, want 1", len(refs))
	}
	if refs[0].Text != "the above design" {
		t.Fatalf("ref text = %q", refs[0].Text)
	}
	if refs[0].Context != "This depends on the above design." {
		t.Fatalf("context = %q", refs[0].Context)
	}
}

func TestGenerateSemanticCandidatesRelativePrevious(t *testing.T) {
	source := []byte("# Doc\n\n## Architecture\n\nThe service is stateless.\n\n## Rollout\n\nThis depends on the above design.\n")
	mirror, _ := Parse(source, "test.md")
	refs := DetectSemanticReferences(source, mirror)

	candidates := GenerateSemanticCandidates(refs[0], mirror, 3)
	if len(candidates) == 0 {
		t.Fatal("expected candidates")
	}
	if candidates[0].Title != "Architecture" {
		t.Fatalf("top candidate title = %q, want Architecture", candidates[0].Title)
	}
	if candidates[0].Score < 0.9 {
		t.Fatalf("top candidate score = %f, want high relative score", candidates[0].Score)
	}
}

func TestBuildSemanticGraphWithHeuristicLinker(t *testing.T) {
	source := []byte("# Doc\n\n## Architecture\n\nThe service is stateless.\n\n## Rollout\n\nThis depends on the above design.\n")
	mirror, _ := Parse(source, "test.md")

	graph, err := BuildSemanticGraph(context.Background(), source, mirror, SemanticOptions{
		Linker: HeuristicSemanticLinker{},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(graph.References) != 1 {
		t.Fatalf("references = %d, want 1", len(graph.References))
	}
	decision := graph.References[0].Decision
	if decision == nil {
		t.Fatal("decision is nil")
	}
	if decision.Status != SemanticDecisionLinked {
		t.Fatalf("decision status = %q", decision.Status)
	}
	target := findSectionByID(mirror.Sections, decision.TargetSectionID)
	if target == nil || target.Title != "Architecture" {
		t.Fatalf("target = %+v, want Architecture", target)
	}
	if decision.TargetContentHash == "" {
		t.Fatal("decision should store target content hash for drift checks")
	}
}

func TestVerifySemanticDrift(t *testing.T) {
	source := []byte("# Doc\n\n## Architecture\n\nThe service is stateless.\n\n## Rollout\n\nThis depends on the above design.\n")
	mirror, _ := Parse(source, "test.md")
	graph, err := BuildSemanticGraph(context.Background(), source, mirror, SemanticOptions{
		Linker: HeuristicSemanticLinker{},
	})
	if err != nil {
		t.Fatal(err)
	}

	unchanged := VerifySemanticDrift(graph, mirror)
	if len(unchanged) != 1 {
		t.Fatalf("unchanged results = %d, want 1", len(unchanged))
	}
	if unchanged[0].Status != SemanticDriftUnchanged {
		t.Fatalf("drift status = %q, want unchanged", unchanged[0].Status)
	}

	modifiedSource := []byte("# Doc\n\n## Architecture\n\nThe service now has durable state.\n\n## Rollout\n\nThis depends on the above design.\n")
	modifiedMirror, _ := Parse(modifiedSource, "test.md", WithPreviousMirror(mirror))
	changed := VerifySemanticDrift(graph, modifiedMirror)
	if changed[0].Status != SemanticDriftChanged {
		t.Fatalf("drift status = %q, want changed", changed[0].Status)
	}
}

type fixedSemanticLinker struct {
	decision *SemanticDecision
}

func (f fixedSemanticLinker) LinkSemanticReference(ctx context.Context, req SemanticLinkRequest) (*SemanticDecision, error) {
	return f.decision, nil
}

func TestBuildSemanticGraphUsesInjectedLinker(t *testing.T) {
	source := []byte("# Doc\n\n## A\n\nA text.\n\n## B\n\nSee the previous section.\n")
	mirror, _ := Parse(source, "test.md")

	graph, err := BuildSemanticGraph(context.Background(), source, mirror, SemanticOptions{
		Linker: fixedSemanticLinker{decision: &SemanticDecision{
			Status:          SemanticDecisionNeedsReview,
			Confidence:      0.42,
			Rationale:       "external adapter decision",
			TargetSectionID: "",
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if graph.References[0].Decision.Rationale != "external adapter decision" {
		t.Fatalf("linker decision was not used: %+v", graph.References[0].Decision)
	}
}
