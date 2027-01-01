package main

import (
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/spf13/cobra"
	"github.com/spf13/pflag"
)

func resetCLI() {
	agentOp = ""
	agentPath = ""
	agentSectionID = ""
	agentWorkspace = ""
	agentWrite = false
	agentEmitSource = false
	editOpsPath = ""
	editOutPath = ""
	editDiffPath = ""
	editMirrorPath = ""
	editInPlace = false
	convertTo = ""
	convertOut = ""
	convertBackend = "builtin"
	convertNumbered = false

	resetCommandTree(rootCmd)
	rootCmd.SetArgs(nil)
	rootCmd.SetOut(nil)
	rootCmd.SetErr(nil)
	rootCmd.SetIn(nil)
}

func resetCommandTree(cmd *cobra.Command) {
	resetFlagSet(cmd.Flags())
	resetFlagSet(cmd.PersistentFlags())
	for _, child := range cmd.Commands() {
		resetCommandTree(child)
	}
}

func resetFlagSet(flags *pflag.FlagSet) {
	flags.VisitAll(func(f *pflag.Flag) {
		_ = f.Value.Set(f.DefValue)
		f.Changed = false
	})
}

func runCLI(t *testing.T, stdin string, args ...string) (string, string, error) {
	t.Helper()
	resetCLI()
	t.Cleanup(resetCLI)

	stdoutR, stdoutW, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	stderrR, stderrW, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	oldStdout, oldStderr, oldStdin := os.Stdout, os.Stderr, os.Stdin
	os.Stdout, os.Stderr = stdoutW, stderrW

	if stdin != "" {
		stdinR, stdinW, err := os.Pipe()
		if err != nil {
			t.Fatal(err)
		}
		os.Stdin = stdinR
		go func() {
			_, _ = io.WriteString(stdinW, stdin)
			_ = stdinW.Close()
		}()
	}

	rootCmd.SetArgs(args)
	execErr := rootCmd.Execute()

	_ = stdoutW.Close()
	_ = stderrW.Close()
	os.Stdout, os.Stderr, os.Stdin = oldStdout, oldStderr, oldStdin

	stdout, _ := io.ReadAll(stdoutR)
	stderr, _ := io.ReadAll(stderrR)
	_ = stdoutR.Close()
	_ = stderrR.Close()
	return string(stdout), string(stderr), execErr
}

func TestTopLevelOutlineMatchesAgentOp(t *testing.T) {
	path := writeTempDoc(t, "doc.md", agentSampleDoc)

	aliasOut, aliasErr, err := runCLI(t, "", "outline", path)
	if err != nil {
		t.Fatalf("markx outline failed: %v\nstderr: %s", err, aliasErr)
	}
	agentOut, agentErr, err := runCLI(t, "", "agent", "--op", "outline", "--path", path)
	if err != nil {
		t.Fatalf("markx agent --op outline failed: %v\nstderr: %s", err, agentErr)
	}
	if aliasOut != agentOut {
		t.Fatalf("outline alias output drifted from agent --op\nalias:\n%s\nagent:\n%s", aliasOut, agentOut)
	}

	var payload map[string]any
	if err := json.Unmarshal([]byte(aliasOut), &payload); err != nil {
		t.Fatalf("outline output is not JSON: %v\n%s", err, aliasOut)
	}
	if payload["op"] != "outline" {
		t.Fatalf("outline op = %v", payload["op"])
	}
}

func TestTopLevelReadLinksDiagnosticsMatchAgentOp(t *testing.T) {
	path := writeTempDoc(t, "doc.md", agentSampleDoc)
	source, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	mirror, _, err := parseAgentDocument(source, path)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := ""
	for i := range mirror.Sections {
		if mirror.Sections[i].Title == "Architecture" {
			sectionID = mirror.Sections[i].ID
		}
	}
	if sectionID == "" {
		t.Fatal("Architecture section id missing")
	}

	cases := []struct {
		alias []string
		agent []string
	}{
		{[]string{"read", path, "--section", sectionID}, []string{"agent", "--op", "read", "--path", path, "--section", sectionID}},
		{[]string{"read", "--path", path}, []string{"agent", "--op", "read", "--path", path}},
		{[]string{"links", path}, []string{"agent", "--op", "links", "--path", path}},
		{[]string{"diagnostics", "--path", path}, []string{"agent", "--op", "diagnostics", "--path", path}},
	}
	for _, tc := range cases {
		aliasOut, aliasErr, err := runCLI(t, "", tc.alias...)
		if err != nil {
			t.Fatalf("markx %s failed: %v\nstderr: %s", strings.Join(tc.alias, " "), err, aliasErr)
		}
		agentOut, agentErr, err := runCLI(t, "", tc.agent...)
		if err != nil {
			t.Fatalf("markx %s failed: %v\nstderr: %s", strings.Join(tc.agent, " "), err, agentErr)
		}
		if aliasOut != agentOut {
			t.Fatalf("%s output drifted from %s\nalias:\n%s\nagent:\n%s", strings.Join(tc.alias, " "), strings.Join(tc.agent, " "), aliasOut, agentOut)
		}
	}
}

func TestTopLevelAliasHelpAndPathErrors(t *testing.T) {
	helpOut, helpErr, err := runCLI(t, "", "outline", "--help")
	if err != nil {
		t.Fatalf("outline --help failed: %v\nstderr: %s", err, helpErr)
	}
	if !strings.Contains(helpOut, "markx agent --op outline") {
		t.Fatalf("outline --help missing agent equivalence:\n%s", helpOut)
	}
	if !strings.Contains(helpOut, "--path") {
		t.Fatalf("outline --help missing --path:\n%s", helpOut)
	}

	_, stderr, err := runCLI(t, "", "outline")
	if err == nil {
		t.Fatal("outline without a file must fail")
	}
	if !strings.Contains(err.Error()+stderr, "file path is required") {
		t.Fatalf("missing path error = %v stderr=%s", err, stderr)
	}

	path := writeTempDoc(t, "doc.md", agentSampleDoc)
	_, _, err = runCLI(t, "", "links", path, "--path", path+".other")
	if err == nil {
		t.Fatal("conflicting positional path and --path must fail")
	}
}

func TestAgentOpInvocationsStillWork(t *testing.T) {
	path := writeTempDoc(t, "doc.md", agentSampleDoc)
	for _, op := range []string{"outline", "links", "diagnostics"} {
		out, stderr, err := runCLI(t, "", "agent", "--op", op, "--path", path)
		if err != nil {
			t.Fatalf("markx agent --op %s failed: %v\nstderr: %s", op, err, stderr)
		}
		if !strings.Contains(out, `"op":"`+op+`"`) && !strings.Contains(out, `"op": "`+op+`"`) {
			t.Fatalf("agent --op %s output missing op field:\n%s", op, out)
		}
	}

	_, stderr, err := runCLI(t, "", "agent", "--op", "outline")
	if err == nil {
		t.Fatal("agent --op outline without --path must still fail")
	}
	if !strings.Contains(err.Error()+stderr, "--path is required") {
		t.Fatalf("agent missing --path error = %v stderr=%s", err, stderr)
	}
}

func TestMarkxEditRemainsEditingAPI(t *testing.T) {
	path := writeTempDoc(t, "doc.md", agentSampleDoc)
	source, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	mirror, _, err := parseAgentDocument(source, path)
	if err != nil {
		t.Fatal(err)
	}
	sectionID := ""
	for i := range mirror.Sections {
		if mirror.Sections[i].Title == "Architecture" {
			sectionID = mirror.Sections[i].ID
		}
	}
	opsPath := filepath.Join(t.TempDir(), "ops.json")
	ops := `[{"type":"section.rename","section_id":"` + sectionID + `","title":"System Architecture"}]`
	if err := os.WriteFile(opsPath, []byte(ops), 0o644); err != nil {
		t.Fatal(err)
	}

	out, stderr, err := runCLI(t, "", "edit", path, "--ops", opsPath)
	if err != nil {
		t.Fatalf("markx edit failed: %v\nstderr: %s", err, stderr)
	}
	if !strings.Contains(out, "## System Architecture") {
		t.Fatalf("markx edit did not write draft Markdown:\n%s", out)
	}
	if strings.HasPrefix(strings.TrimSpace(out), "{") {
		t.Fatalf("markx edit unexpectedly emitted JSON:\n%s", out)
	}

	helpOut, _, err := runCLI(t, "", "edit", "--help")
	if err != nil {
		t.Fatalf("edit --help failed: %v", err)
	}
	if !strings.Contains(helpOut, "--ops") {
		t.Fatalf("edit --help lost --ops:\n%s", helpOut)
	}
	if !strings.Contains(helpOut, "markx agent --op edit") {
		t.Fatalf("edit --help should point at the agent JSON edit:\n%s", helpOut)
	}

	agentOut, agentErr, err := runCLI(t, ops, "agent", "--op", "edit", "--path", path)
	if err != nil {
		t.Fatalf("markx agent --op edit failed: %v\nstderr: %s", err, agentErr)
	}
	if !strings.Contains(agentOut, `"op":"edit"`) && !strings.Contains(agentOut, `"op": "edit"`) {
		t.Fatalf("agent edit output is not compact JSON:\n%s", agentOut)
	}
}

func TestRootHelpListsTopLevelAliases(t *testing.T) {
	out, stderr, err := runCLI(t, "", "--help")
	if err != nil {
		t.Fatalf("markx --help failed: %v\nstderr: %s", err, stderr)
	}
	for _, name := range []string{"outline", "read", "links", "diagnostics", "edit", "agent", "import"} {
		if !strings.Contains(out, name) {
			t.Fatalf("markx --help missing %s:\n%s", name, out)
		}
	}
}
