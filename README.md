# Lux

A keyboard-first workspace for seven web tools: windows, tabs, a command palette and a dock, in the browser. Formerly Lx Workspace, imported from [datakid/Lx-Workspace](https://github.com/datakid/Lx-Workspace) at commit `6f32b33`.

## Identity

Lux is the unit for light landing on a surface, and its symbol is lx. Light means attention throughout the interface:

- The mark is an L holding a quarter of light.
- Every app icon has one part that lights up while the app is open.
- The focused window catches light on its title bar. Other windows are unlit.
- The wallpaper is light falling on a wall. Its angle follows the time of day.

## Features

- Open, move, resize, snap, tile, minimise, maximise and close windows, with undo for closing and merging.
- Drag a window onto another title bar to merge them as tabs. Form refuses to merge or detach because reloading it would lose typed input.
- Search with Ctrl+K or ⌘K. Results depend on context: other open windows first, then actions for the current window. Unavailable commands are hidden.
- `>` searches commands only and `/` searches apps only. A web address opens in the browser.
- Settings for theme, light colour, wallpaper, 12-hour clock, transparency and motion.
- Windows and settings are restored on the next visit.

## Entry paths

- `index.html` opens the workspace.
- `?open=<id>` opens an app. Ids: `form`, `dashboard`, `compare`, `files`, `protocols`, `list`, `calculator`.
- `?dev` logs window-state warnings to the console.

## Files

| Path | Role |
| --- | --- |
| `css/lux.css` | All styles and theme values |
| `js/catalog.js` | Apps, commands and shared helpers. Add or change apps here |
| `js/store.js` | Saved state and appearance |
| `js/motion.js` | Spring animations |
| `js/ui.js` | Menus, overlays, focus handling |
| `js/embed.js` | App iframes and their messages |
| `js/windows.js` | Window manager |
| `js/dock.js`, `js/palette.js`, `js/home.js`, `js/menus.js`, `js/panels.js` | Interface parts |
| `js/main.js` | Startup and keyboard shortcuts |
| `sw.js` | Offline cache. Add new files to its list |

There is no build step, framework or library. The Geist font is served from `fonts/`.

## Storage

State is kept in `localStorage` under `lxos`, the same key and format as the original, so existing layouts carry over on the same origin. There are no accounts, sync or database.

## Limits

- Each window shows the tool's own site. A site that refuses to be framed can only be opened in the browser.
- Merging or detaching a tab reloads that app.
- Lux shortcuts pause while the keyboard is inside an app.

## Status

Not deployed. No public URL yet.
