# W1–W3 — Tabs and a second window; quick capture; split view

From `TASKS.md`, App & settings: "Tabs, split view and a second window"
(filed 2026-10-07) and "Quick capture" (filed 2026-10-07), with your
answers of 2026-10-08. Three stages: tabs and a second window first, one
model; quick capture's window is a second window drawing one real row;
split panes follow on the tab model.

**Status: W1 planned and shipped 2026-10-09, overnight** (As built, below).

## Your answers

- Tabs and a second window first, one model: a view per tab, each with
  its own Back and Forward; split panes follow on it, in phase 1 too
  (2026-10-08).
- Quick capture: the window holds one real row, drawn by the row itself
  (#tags, @mentions, a note, a task box), and it lands at the end of
  today's day node; its key is Ctrl+Opt+Space, changeable in Settings ›
  Shortcuts (2026-10-08).

## W1 — the design

- **A tab** is a view with its own Back and Forward and the places it
  remembers in each section. The window's navigation is the active tab's;
  the others wait as they were left. Switching cross-fades, as a section
  switch does.
- **The tab bar**, in the titlebar after Back and Forward, from two tabs:
  each tab named by its page, the active one with the sidebar's selected
  fill, a × on the tab under the pointer and the active one, + at the end.
- **Keys**: Cmd+T (a new tab on today's page, as the window opens), Cmd+W
  (the tab; the window with its last), Ctrl+Tab and Ctrl+Shift+Tab. Cmd+T
  and Cmd+W are File menu items, as macOS apps have them.
- **Open in new tab**: the row menu, and Cmd+click on a pill.
- **A second window**: File › New Window (Cmd+Shift+N), beside the focused
  one, with tabs of its own; only the first keeps its size and place.
- **Two windows, one index**: every write is broadcast with the window that
  made it; a window that didn't reads its lists and rows again once the
  writes pause. Undo stays each window's own.
- **Choices made overnight**, yours to change: a new tab opens on today's
  page; tabs last the session (each launch opens on Today, one tab); the
  tab bar hides with one tab.

## As built (2026-10-09)

- `NavigationContext`: the active tab's state is the state it had; `tabs`
  keeps the others, refreshed on every tab change. `newTab`,
  `openInNewTab`, `switchTab`, `closeTab`, `cycleTab`. A tab change is a
  walk-log view `via: 'tab'`.
- `TabBar` in the titlebar; the palette's tab actions; Ctrl+Tab in the
  titlebar's key listener.
- Main: File › New Tab, New Window, Close Tab (`menu.ts`); `createWindow`
  takes `primary`; `aleph:window_id`, `aleph:close_window`.
- `ipc/graph-changed.ts` names the windows whose calls wrote (`asWindow`
  around each call); the renderer, for a write named by another window,
  bumps everything once the writes pause (300 ms) and repaints the
  unfocused row editors from the index (no input event, so nothing is
  written back).
- Tests: `e2e/tabs-and-windows.spec.ts`.

## W2 and W3

Planned when they start, from the answers above.
