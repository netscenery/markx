package main

import (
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
	for _, label := range []string{"Save As...", "Undo", "Redo", "Cut", "Copy", "Delete", "Select All", "Find...", "Replace..."} {
		item := findMenuItem(root.Items, label)
		if item == nil || item.Click == nil {
			t.Fatalf("menu item %q is missing a callback", label)
		}
		item.Click(nil)
	}
	want := []string{
		"markx:save-as",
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
