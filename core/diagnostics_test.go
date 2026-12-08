package core

import (
	"bytes"
	"strings"
	"testing"
)

func TestDiagnosticFixesAreDeterministic(t *testing.T) {
	source := []byte("# Title\n\n### Jump\n\n## Second\n\nSee section 1.2 for details.\n\n[1.1 Second](#second)\n\n[gone](#seco)\n")
	mirror, err := Parse(source, "doc.md")
	if err != nil {
		t.Fatal(err)
	}

	fixes := map[string]DiagnosticFix{}
	for _, diag := range mirror.Diagnostics {
		if diag.Code == DiagDuplicateHeading || diag.Code == DiagMissingHeadingText {
			if diag.Fix != nil {
				t.Fatalf("%s should not invent a fix", diag.Code)
			}
		}
		if diag.Fix != nil {
			fixes[diag.Code] = *diag.Fix
		}
	}
	for _, code := range []string{DiagHeadingLevelJump, DiagLinkLabelOutOfSync, DiagHardCodedSectionNumber, DiagBrokenLink} {
		if _, ok := fixes[code]; !ok {
			t.Fatalf("missing fix for %s", code)
		}
	}

	next := applyDiagnosticFix(source, fixes[DiagHeadingLevelJump])
	if !bytes.Contains(next, []byte("## Jump\n")) || bytes.Contains(next, []byte("### Jump")) {
		t.Fatalf("level fix = %q", next)
	}
	next = applyDiagnosticFix(next, mustRefix(t, next, DiagLinkLabelOutOfSync))
	if !bytes.Contains(next, []byte("[1.2 Second](#second)")) {
		t.Fatalf("label fix = %q", next)
	}
	next = applyDiagnosticFix(next, mustRefix(t, next, DiagHardCodedSectionNumber))
	if !bytes.Contains(next, []byte("[section 1.2](#second)")) {
		t.Fatalf("number fix = %q", next)
	}
	next = applyDiagnosticFix(next, mustRefix(t, next, DiagBrokenLink))
	if !bytes.Contains(next, []byte("[gone](#second)")) {
		t.Fatalf("link fix = %q", next)
	}
}

func TestAmbiguousBrokenLinkHasNoFix(t *testing.T) {
	source := []byte("## Alpha\n\n## Alpine\n\n[gone](#alp)\n")
	mirror, err := Parse(source, "doc.md")
	if err != nil {
		t.Fatal(err)
	}
	for _, diag := range mirror.Diagnostics {
		if diag.Code == DiagBrokenLink && diag.Fix != nil {
			t.Fatal("tied targets should not produce a fix")
		}
	}
}

func mustRefix(t *testing.T, source []byte, code string) DiagnosticFix {
	t.Helper()
	mirror, err := Parse(source, "doc.md")
	if err != nil {
		t.Fatal(err)
	}
	for _, diag := range mirror.Diagnostics {
		if diag.Code == code && diag.Fix != nil {
			return *diag.Fix
		}
	}
	t.Fatalf("fix %s missing from %q", code, source)
	return DiagnosticFix{}
}

func applyDiagnosticFix(source []byte, fix DiagnosticFix) []byte {
	start, end := fix.Range.StartByte, fix.Range.EndByte
	var out bytes.Buffer
	out.Write(source[:start])
	out.WriteString(fix.Replacement)
	out.Write(source[end:])
	return out.Bytes()
}

func TestEmptyHeadingHasNoFix(t *testing.T) {
	source := []byte("# Title\n\n##\n")
	mirror, err := Parse(source, "doc.md")
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, diag := range mirror.Diagnostics {
		if diag.Code != DiagMissingHeadingText {
			continue
		}
		found = true
		if diag.Fix != nil || !strings.Contains(diag.Message, "no text") {
			t.Fatalf("empty heading diagnostic = %+v", diag)
		}
	}
	if !found {
		t.Fatal("missing empty heading diagnostic")
	}
}
