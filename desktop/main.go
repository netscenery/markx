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
		Menu:      appMenu(app),
		OnStartup: app.startup,
		Bind:      []any{app},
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
	fileMenu.AddSeparator()
	fileMenu.AddText("Save", keys.CmdOrCtrl("s"), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:save")
	})
	fileMenu.AddText("Save As...", keys.Combo("s", keys.CmdOrCtrlKey, keys.ShiftKey), func(_ *menu.CallbackData) {
		emitMenuEvent(app, "markx:save-as")
	})
	mainMenu.Append(menu.SubMenu("File", fileMenu))

	mainMenu.Append(menu.EditMenu())

	mainMenu.Append(menu.WindowMenu())
	return mainMenu
}

func emitMenuEvent(app *App, event string) {
	if app.ctx == nil {
		return
	}
	runtime.EventsEmit(app.ctx, event)
}
