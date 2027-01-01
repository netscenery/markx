package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestWatcherEmitsOnExternalWrite(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "doc.md")
	if err := os.WriteFile(path, []byte("# One\n"), 0644); err != nil {
		t.Fatal(err)
	}

	events := make(chan string, 4)
	watcher := newDiskWatcher(20*time.Millisecond, 20*time.Millisecond, func(event, got string) {
		events <- event + ":" + got
	})
	if err := watcher.Watch(path); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(watcher.Stop)

	if err := os.WriteFile(path, []byte("# Two\n"), 0644); err != nil {
		t.Fatal(err)
	}

	select {
	case event := <-events:
		if event != eventChanged+":"+path && event != eventChanged+":"+watcher.CurrentPath() {
			t.Fatalf("event = %q", event)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for external change")
	}
}

func TestWatcherIgnoresOwnSave(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "doc.md")
	if err := os.WriteFile(path, []byte("# One\n"), 0644); err != nil {
		t.Fatal(err)
	}

	events := make(chan string, 4)
	watcher := newDiskWatcher(20*time.Millisecond, 20*time.Millisecond, func(event, got string) {
		events <- event + ":" + got
	})
	if err := watcher.Watch(path); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(watcher.Stop)

	next := []byte("# Saved\n")
	watcher.NoteWrite(path, next)
	if err := os.WriteFile(path, next, 0644); err != nil {
		t.Fatal(err)
	}

	select {
	case event := <-events:
		t.Fatalf("unexpected event %q", event)
	case <-time.After(200 * time.Millisecond):
	}
}

func TestWatcherDetectsAtomicReplaceAndMissingFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "doc.md")
	if err := os.WriteFile(path, []byte("# One\n"), 0644); err != nil {
		t.Fatal(err)
	}

	events := make(chan string, 4)
	watcher := newDiskWatcher(20*time.Millisecond, 20*time.Millisecond, func(event, got string) {
		events <- event
		_ = got
	})
	if err := watcher.Watch(path); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(watcher.Stop)

	tmp := filepath.Join(dir, "doc.md.tmp")
	if err := os.WriteFile(tmp, []byte("# Replaced\n"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(tmp, path); err != nil {
		t.Fatal(err)
	}

	select {
	case event := <-events:
		if event != eventChanged {
			t.Fatalf("event = %q", event)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for atomic replace")
	}

	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	select {
	case event := <-events:
		if event != eventMissing {
			t.Fatalf("event = %q", event)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for missing file")
	}
}

func TestAppWatchFileRequiresReadablePath(t *testing.T) {
	app := NewApp()
	app.ensureWatcher()
	if err := app.WatchFile(filepath.Join(t.TempDir(), "missing.md")); err == nil {
		t.Fatal("expected watch of a missing file to fail")
	}
}
