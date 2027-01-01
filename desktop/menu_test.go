package main

import (
	"path/filepath"
	"testing"

	"github.com/wailsapp/wails/v2/pkg/menu"
)

func TestMenuCommandsEmitEditorEvents(t *testing.T) {
	var got []string
	original := emitMenuEvent
	emitMenuEvent = func(_ *App, event string, _ ...any) {
		got = append(got, event)
	}
	t.Cleanup(func() { emitMenuEvent = original })

	app := NewApp()
	root := appMenu(app)
	for _, label := range []string{"Import Word (.docx)...", "Save As...", "Export PDF (.pdf)", "Export Word (.docx)", "Undo", "Redo", "Cut", "Copy", "Delete", "Select All", "Find...", "Replace..."} {
		item := findMenuItem(root.Items, label)
		if item == nil || item.Click == nil {
			t.Fatalf("menu item %q is missing a callback", label)
		}
		item.Click(nil)
	}
	want := []string{
		"markx:import-docx",
		"markx:save-as",
		"markx:export-pdf",
		"markx:export-docx",
		"markx:undo",
		"markx:redo",
		"markx:cut",
		"markx:copy",
		"markx:delete",
		"markx:select-all",
		"markx:find",
		"markx:replace",
	}
	if len(got) != len(want) {
		t.Fatalf("events = %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("events = %v, want %v", got, want)
		}
	}
}

func TestRecentFileReopensFromMenu(t *testing.T) {
	var event string
	var payload []any
	original := emitMenuEvent
	emitMenuEvent = func(_ *App, name string, data ...any) {
		event = name
		payload = data
	}
	t.Cleanup(func() { emitMenuEvent = original })

	app := NewApp()
	app.SetRecentFiles([]string{"/tmp/a/notes.md", "/tmp/b/notes.md", "notes.md", "/tmp/a/notes.md"})
	if len(app.recent) != 2 || app.recent[0] != "/tmp/a/notes.md" {
		t.Fatalf("recent = %v", app.recent)
	}
	item := findMenuItem(appMenu(app).Items, filepath.Join("a", "notes.md"))
	if item == nil || item.Click == nil {
		t.Fatal("recent menu item is missing a callback")
	}
	item.Click(nil)
	if event != "markx:open-recent" || len(payload) != 1 || payload[0] != "/tmp/a/notes.md" {
		t.Fatalf("event = %s %v", event, payload)
	}

	empty := findMenuItem(appMenu(NewApp()).Items, "No Recent Files")
	if empty == nil || !empty.Disabled {
		t.Fatal("empty recent menu should be disabled")
	}
}

func findMenuItem(items []*menu.MenuItem, label string) *menu.MenuItem {
	for _, item := range items {
		if item.Label == label {
			return item
		}
		if item.SubMenu != nil {
			if found := findMenuItem(item.SubMenu.Items, label); found != nil {
				return found
			}
		}
	}
	return nil
}
