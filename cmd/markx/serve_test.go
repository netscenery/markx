package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestResolveServePathWithinRoot(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "doc.md")
	if err := os.WriteFile(path, []byte("# Doc\n"), 0644); err != nil {
		t.Fatal(err)
	}

	got, err := resolveServePath(path, root)
	if err != nil {
		t.Fatalf("resolveServePath returned error: %v", err)
	}
	want, err := filepath.EvalSymlinks(path)
	if err != nil {
		t.Fatal(err)
	}
	if got != want {
		t.Fatalf("resolveServePath = %q, want %q", got, want)
	}
}

func TestResolveServePathRejectsOutsideRoot(t *testing.T) {
	root := t.TempDir()
	outside := filepath.Join(t.TempDir(), "secret.md")
	if err := os.WriteFile(outside, []byte("# Secret\n"), 0644); err != nil {
		t.Fatal(err)
	}

	if _, err := resolveServePath(outside, root); err == nil {
		t.Fatal("resolveServePath should reject paths outside root")
	}
}

func TestResolveServePathRejectsSymlinkOutsideRoot(t *testing.T) {
	root := t.TempDir()
	outside := filepath.Join(t.TempDir(), "secret.md")
	if err := os.WriteFile(outside, []byte("# Secret\n"), 0644); err != nil {
		t.Fatal(err)
	}

	link := filepath.Join(root, "linked.md")
	if err := os.Symlink(outside, link); err != nil {
		t.Fatal(err)
	}

	if _, err := resolveServePath(link, root); err == nil {
		t.Fatal("resolveServePath should reject symlinks outside root")
	}
}
