package main

import (
	"embed"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/menu/keys"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	app := NewApp()

	wails.Run(&options.App{
		Title:     "MarkX",
		Width:     1200,
		Height:    800,
		MinWidth:  800,
		MinHeight: 500,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		Menu:       appMenu(app),
		OnStartup:  app.startup,
		OnShutdown: app.shutdown,
		Bind:       []any{app},
		Mac: &mac.Options{
			TitleBar: mac.TitleBarDefault(),
			About: &mac.AboutInfo{
				Title:   "MarkX",
				Message: "Deterministic Markdown Document Viewer",
			},
		},
	})
}

func appMenu(app *App) *menu.Menu {
	mainMenu := menu.NewMenu()
	mainMenu.Append(menu.AppMenu())

	fileMenu := menu.NewMenu()
	fileMenu.AddText("New Document", keys.CmdOrCtrl("n"), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:new-document")
	})
	fileMenu.AddText("Open...", keys.CmdOrCtrl("o"), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:open-document")
	})
	fileMenu.AddText("Import Word (.docx)...", nil, func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:import-docx")
	})
	recent := fileMenu.AddSubmenu("Open Recent")
	if len(app.recent) == 0 {
		empty := recent.AddText("No Recent Files", nil, nil)
		empty.Disabled = true
	} else {
		for _, path := range app.recent {
			path := path
			recent.AddText(recentLabel(path, app.recent), nil, func(_ *menu.CallbackData) {
				emitMenuEvent(app, "markx:open-recent", path)
			})
		}
	}
	fileMenu.AddSeparator()
	fileMenu.AddText("Save", keys.CmdOrCtrl("s"), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:save")
	})
	fileMenu.AddText("Save As...", keys.Combo("s", keys.CmdOrCtrlKey, keys.ShiftKey), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:save-as")
	})
	fileMenu.AddSeparator()
	fileMenu.AddText("Export PDF (.pdf)", nil, func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:export-pdf")
	})
	fileMenu.AddText("Export Word (.docx)", nil, func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:export-docx")
	})
	mainMenu.Append(menu.SubMenu("File", fileMenu))
	mainMenu.Append(menu.SubMenu("Edit", editorMenu(app)))
	mainMenu.Append(menu.WindowMenu())
	return mainMenu
}

func editorMenu(app *App) *menu.Menu {
	edit := menu.NewMenu()
	edit.AddText("Undo", keys.CmdOrCtrl("z"), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:undo")
	})
	edit.AddText("Redo", keys.Combo("z", keys.CmdOrCtrlKey, keys.ShiftKey), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:redo")
	})
	edit.AddSeparator()
	edit.AddText("Cut", nil, func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:cut")
	})
	edit.AddText("Copy", nil, func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:copy")
	})
	edit.AddText("Paste", nil, func(_ *menu.CallbackData) {
		if app.ctx == nil {
			return
		}
		text, err := runtime.ClipboardGetText(app.ctx)
		if err != nil || text == "" {
			return
		}
		emitMenuEvent(app, "markx:paste-text", text)
	})
	edit.AddText("Delete", nil, func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:delete")
	})
	edit.AddText("Select All", keys.CmdOrCtrl("a"), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:select-all")
	})
	edit.AddSeparator()
	edit.AddText("Find...", keys.CmdOrCtrl("f"), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:find")
	})
	edit.AddText("Replace...", keys.Combo("f", keys.CmdOrCtrlKey, keys.ShiftKey), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:replace")
	})
	return edit
}

var emitMenuEvent = func(app *App, event string, data ...any) {
	if app.ctx == nil {
		return
	}
	runtime.EventsEmit(app.ctx, event, data...)
}
