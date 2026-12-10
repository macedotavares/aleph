# W1–W3 — Tabs and a second window; quick capture; split view

From `TASKS.md`, App & settings: "Tabs, split view and a second window"
(filed 2026-10-07) and "Quick capture" (filed 2026-10-07), with your
answers of 2026-10-08. Three stages: tabs and a second window first, one
model; quick capture's window is a second window drawing one real row;
split panes follow on the tab model.

**Status: W1 planned and shipped 2026-10-09, overnight** (As built, below).
**W2 planned and shipped 2026-10-09, overnight** (W2, As built, below).
**W3 planned and shipped 2026-10-09, overnight** (W3, As built, below).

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
  page (revised 2026-10-16: the search box, below); tabs last the session (each launch opens on Today, one tab; since 2026-12-09, backlog #141, the first window opens on the tabs it had); the
  tab bar hides with one tab.

## As built (2026-10-09)

- `NavigationContext`: the active tab's state is the state it had; `tabs`
  keeps the others, refreshed on every tab change. `newTab` (until
  2026-10-16, below), `openInNewTab`, `switchTab`, `closeTab`, `cycleTab`. A tab change is a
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
- **A new tab starts at the search box** (2026-10-16, your Inbox and
  answer, revising the overnight choice of a new tab on today's page): the
  +, File › New Tab (Cmd+T) and the palette's New tab ask for one
  (`lib/new-tab.ts`, an event, so `newTab` left `NavigationContext`), and
  the page's Cmd+F box opens for it (`GlobalSearch`'s `inNewTab`): what it
  opens goes to a new tab through `openInNewTab`, beside the one showing,
  and Escape closes the box with no tab made, as Arc's empty new tab
  closes. Add tag's default became Cmd+Shift+T, the row menu's own Add tag
  run on the row's keydown (`runAddTagKeys` in `OutlineItem`), so Cmd+T
  is New tab's; a binding the person gave Add tag still wins, and one of
  Cmd+T keeps Cmd+T tagging until it is reset in Settings › Shortcuts.
- **A new tab keeps a row's path, and the bar answers at the press**
  (2026-10-17, your Inbox and recording). "Open in new tab", Cmd+click on
  a pill row and Cmd+double-click on a bullet pass the row's ancestors, so
  the tab opens the view the same gesture opens in place, the row walked to
  with its path (`openInNewTab`'s `ancestorIds`); a link and a search
  result are jumps, as a click on them is. A switch runs in the view's
  fade, which shows the old page until the new one is ready, and the bar's
  active tab waited inside it, 0.2 to 0.5 s from the press: the bar's tabs
  and the one shown are drawn before the fade starts (`shownTabId`, ahead
  of `activeTabId`), so the fade's starting picture has them.
- **A tab switched back to is as it was left** (2026-10-18, your Inbox). A
  return to a tab is a return, as Back is (`NavigationMove` `'tab'`): the
  page takes its scroll back (`useHistoryScroll`), held for 3 s or until
  you scroll, press or type, with the browser's scroll anchoring off
  meanwhile, since rows still arriving above it moved it on. What a page has
  open is kept for the session (`useRememberedState`): a row's References
  and a link's portal per outline (under the outline's collapse key), and
  under their host a References section's groups and rows, a portal's rows,
  Came by and a day's walks (`CollapseProvider`'s `rememberAs`). Two tabs
  on one section share them, as they share the rows open by their arrows.
  The whole tab takes the press, its × its own, and a Ctrl+Tab during a
  switch's fade steps on from the tab pressed (`aheadRef`).
- Review (2026-10-09), the theme across windows: a dark window and a
  second set to light left the first's page dark with its sidebar light,
  since `useTheme` kept the preference per window (`localStorage`, read
  as each opens) and only `nativeTheme`, the app's, crossed. Your answer:
  every window takes the new theme at once, sidebar and page. The
  `aleph:set_theme` handler, on a theme it doesn't have yet, sets the
  native theme and sends `aleph:theme-changed` to every window;
  `followThemeAcrossWindows` (`hooks/useTheme.ts`, installed once per
  window in `main.tsx`, so a window with no Settings open takes it too)
  hears it (`onThemeChanged`, preload and `lib/ipc.ts`) and applies it as
  the window's own switch would, cross-fade included, and tells the
  mounted hooks so a Settings radio follows. A window sending the same
  value back as it applies ends the round. The spec test sets Dark in the
  second window and Light back in the first.

### Since: tabs reorder by dragging (2026-10-18)

A tab drags to a new place along the bar (TASKS.md, App & settings, your
answer of 2026-10-18: it joins phase 1). The order is the window's, for
the session, as the tabs are: `reorderTabs` in `NavigationContext`, and
the bar's tabs are motion's `Reorder` items, held inside the bar. The
press that drags is no click. Motion in design-system D73.

## W2 — quick capture

- **The key** is Ctrl+Option+Space, a global key the main process holds,
  so it works over any app. Settings › Shortcuts lists it under App as
  "Quick capture" and records new keys as for any action. A global key
  needs Cmd, Ctrl or Option, or is an F key: Tab or an arrow alone would
  take that key from every app. Keys macOS or another app holds can't be
  had, and the row says so. The palette offers it too.
- **The window** is a small panel over the app in front, on every Space
  and over full-screen apps, centred on the pointer's screen a fifth of
  the way down. It is made on first use and kept hidden after, so the next
  press shows it at once.
- **The row** is one real row, made at the end of today's day node when
  the window opens (today is made if needed), and drawn by `OutlineItem`
  with what a row has: `#tags`, `@mentions`, a note (Option+Enter), a task
  box (Cmd+Enter), the fields its tags bring. A line above it says where
  it lands.
- **Keys in the window**: Enter files it and the window goes (an open
  `#` or `@` menu takes Enter first). Escape and Cmd+W close it too. A row
  left blank leaves nothing: it goes the way a blank row goes on blur, to
  the trash, which hides blanks. Shift+Enter does nothing: the window
  holds one row.
- **Back to where you were**: pressed over another app, that app has the
  keys again when the window goes. When showing the window brought Aleph
  forward, Aleph hides as it goes. (Changed 2026-10-11, below: the panel
  never brings Aleph forward, and Aleph never hides.)
- **Two windows, one index**: the capture window's writes reach every
  other window as W1's do.
- **Choices made overnight**, yours to change: the window stays when you
  click elsewhere, so you can copy from another app into it (changed
  2026-10-11, below); Escape keeps what you typed, since the row is already
  in today (emptying it before Escape takes it out, and so does the row's
  Delete in today); the line above the row.

### W2 as built (2026-10-09)

- Shared: `types/capture.ts`, the action's id and default keys
  (`Ctrl+Alt+Space`), `CaptureRow`, `CaptureKeyStatus`, and
  `acceleratorOf`, the keymap's keys as an Electron accelerator, or null
  for keys every app types or a character with no key of its own.
- Main: `services/quick-capture.ts` (`startCapture`, `endCapture`,
  `isBlankCapture`) behind the data channels `start_capture` and
  `end_capture`, logged as a new row and, for a blank one, its going.
  `capture-window.ts` holds the key (`globalShortcut`, again after every
  keymap save), makes the panel on first use (`type: 'panel'`, frameless,
  transparent, on every Space) and keeps it hidden after, and answers its
  calls: `aleph:open_capture`, `capture_ready`, `capture_row`,
  `capture_done`, `capture_mouse` (`setIgnoreMouseEvents` with forwarding
  over the clear part), `capture_key_status`. A blank row the panel holds
  goes at quit. Every lookup of "the app's window" in `index.ts` leaves the
  panel out (`appWindows`, `frontWindow`).
- Renderer: `main.tsx` draws `CaptureApp` at `#capture`; `useQuickCapture`
  runs a capture; the row's gestures end it on Enter and on Escape when no
  menu is open. `NavigationProvider` takes `logViews={false}` there. K2's
  key listener and the editing actions moved into `useCustomShortcuts`, so
  the panel's row answers the person's keys too. The palette's App group
  offers Quick capture. K2's recorder reads Option+Space as Space, which
  the Mac types as a no-break space.
- Tests: `services/quick-capture.test.ts`, `types/capture.test.ts`,
  `keymap.test.ts`, `e2e/quick-capture.spec.ts`.
- Not tried on a real screen (the night ran headless): the panel taking
  the keys over another app, the app getting them back as Aleph hides, and
  clicks through the clear part.
- Fixed 2026-10-09 (R1): `setVisibleOnAllWorkspaces` takes
  `skipTransformProcessType`. Its default calls `app.dock.hide()`, so the
  first capture took Aleph out of the Dock and the app switcher.
- Revised 2026-10-11, from your look at it on a real screen:
  - **A click elsewhere** puts the window away (`blur`, `putAway` in
    `capture-window.ts`) and keeps what was typed for the next press, with
    the caret back in it. Aleph doesn't hide: the app clicked has the keys.
    A dialog the window opens (Attach file…) holds it (`overCapture`).
  - **The row is a draft until Enter** (later the same day, your answer to
    the `[ASK FIRST]` item): nothing reaches the day, the index or the file
    before Enter or Add; Escape keeps the draft; a quit or a crash keeps it.
    [`capture-draft.md`](./capture-draft.md) has the design. It replaces the
    row made at the window's opening: `start_capture`, `end_capture`,
    `isBlankCapture`, `capture_row` and the blank row's going at quit are
    gone.
  - **Aleph never hides** (your report: with Aleph's window on one screen
    and the capture on another, landing the row hid Aleph). Electron 44
    shows and focuses a `panel` window without activating the app
    (`NativeWindowMac::Show` and `Focus`), so the app in front stays the
    active one and takes its keys back by itself; the `app.hide()` that
    ended a capture pressed over another app had no job, and hid every
    Aleph window. Now the Aleph window that had the keys when the key was
    pressed gets them back (`returnTo`), and a click elsewhere leaves them
    with the window clicked.
  - **An Add button** (`.capture-add`) at the end of the row's last line
    files it as Enter does.
  - **The row's menu** keeps Add tag, Add note, Add checkbox, Attach file…,
    a pill's own entries and Delete (`RowGestures.menuOffers`), in the
    palette and `/` too. Moving the row, its kind, and where else to see it
    belong to a row on a page.
  - **The shadows are the page's**: macOS's shadow for a see-through window
    traced the box and every menu with a jagged dark rim (`hasShadow:
    false`). The window keeps 32px of clear room around the box for its
    shadow (`CAPTURE_SHADOW_ROOM`), and the box stays where it was on the
    screen.
  - **The menus are opaque** there: their glass can't reach the app behind
    the window, and showed it sharp through a 50% tint.
  - **A menu taller than its window scrolls** (`ContextMenu`, every
    window): the row's whole menu ran off the capture window's bottom.

## W3 — split view

On the tab model: the split is a second view beside the page, with its own
Back and Forward, as a tab has.

- **The side pane** opens on the right of the window, the page narrowing
  to its left: "Open to the side" on a row's menu, or Shift+click on a
  pill (Cmd+click is a new tab). Opened again, the pane goes to the new
  node, and its Back returns.
- **Its bar**, at the top of the pane on the titlebar's line: Back,
  Forward, the page's name, and × to close it. Inside the pane, a crumb, a
  bullet, a pill or a reference walks the pane; "Open to the side" there
  walks it too.
- **The sidebar and the titlebar** drive the page on the left. Cmd+[ and
  Cmd+] step back and forward in the pane holding the caret; Cmd+W, with
  the caret in the pane, closes the pane.
- **Measures**: the pane takes 42% of the window, between 320 and 640px;
  the graph stays in the page.
- **Choices made overnight**, yours to change: one side pane per window,
  kept across tabs and closed with the window; Shift+click; the sidebar
  drives the left page; no drag to resize the split yet; a view switch in
  the pane is instant, without the page's cross-fade.
- **A drag across panes** (review fix, 2026-10-09): each pane's outline
  runs a DnD hook, and both hear every bullet press, so only the pane
  under the pointer takes part, with its line, its ghost and the drop; the
  other shows nothing and drops nothing. Before, both drew a line, each at
  its own row nearest the pointer's height, and both moved the row.

## W3 as built (2026-10-09)

- `contexts/SidePaneContext.tsx`: the pane's view and key, `openToSide`
  (the node's home path, as a jump opens it; the open pane walks instead),
  `close`, and the open pane's walks for the keys (`focusedPane`), with a
  no-op default where there is no pane (quick capture's window).
- `NavigationProvider` takes `initialView`, `initialVia` and `fade`: the
  pane is a navigation of its own, opened `via: 'link'`, with no
  cross-fade.
- `App.tsx`: `ViewBody`, the page a view draws, out of `AppContent`, which
  keeps the window's keys and the kept graph; `SidePaneSlot` and
  `SidePane`, its bar and its scroller (`.app-main.app-main--side`, so
  `closest('.app-main')` finds each pane's own); the titlebar's Cmd+[,
  Cmd+] and Close Tab ask `focusedPane` first. `useViewTitle` moved to
  `hooks/` for the pane's bar.
- The row menu's "Open to the side" (`BlockMenu`, `BlockContextMenu`, the
  catalog's `row.open-to-side`); Shift+click in `useLinkClickHoist`.
- CSS: the layout rules under `:has(.side-pane)`, the view fade and the
  band's stuck-trail rule scoped to the page column.
- Tests: `e2e/split-view.spec.ts`.

**Drops from the side pane into the page** (2026-10-14, Miguel's report),
three faults and the undo:
(1) the drag hook took a References entry, or a row under one, as a drop
anchor, so on an empty day the line drew in References and the row landed
beside the referencing row, in its page; only rows at their own place in
the page's tree anchor a drop now (`inPageTree`: no `data-dnd-disabled` or
`data-not-tree-position` on the row or above it). (2) A page with no rows
drew the line at its container's top, which is the breadcrumbs'; it sits on
the page's add row now, or under its title (`emptyPageTarget`). (3) A row's
`layoutId` is its placement's key, the same in both panes, and the panes
shared one layout group, so a row dropped into the page morphed in from the
pane; the caret, landing in it while it stood out there, scrolled the page
sideways by some 400 px, title and breadcrumbs with it. The side pane's
rows take ids of their own (`SIDE_ROW_LAYOUT_GROUP`, the same group, so an
edit still measures both panes). And the undo: the drop recorded while the
typing before it was still an open run, which the next undo closed on top
of the drop and took back first; the drop closes it first now
(`flushTextEdit`), as Enter and Tab do. `e2e/split-view.spec.ts`.

**Cmd and Shift on every pill, and on a bullet's double click**
(2026-10-14, from Miguel's Inbox and his test that "none of those work"):
Cmd+click and Shift+click opened a link in a row's text only; a row resting
as a pill (a sole link, a clone, a value's node) took the press as its
caret's, and the bullet's double click ignored the keys. One hook,
`useOpenElsewhere`, holds the rule (Cmd a new tab, Shift the side pane, Alt
the portal's), read by `useLinkClickHoist`, `PillWidget`
(`onOpenElsewhere`), a pill row's press in `OutlineItem` and `BlockBullet`'s
double click, and since 2026-11-18 a result in Cmd+F, by a click or by
Shift+Enter and Cmd+Shift+Enter (`GlobalSearch`). A clone's pill no longer takes Cmd or Shift for the row
selection (`keepsModifiedClick`), as a link already didn't; with either key
held, a bullet's single click waits out the double-click window before it
folds, so a double click opening elsewhere never folds the row behind it.
`e2e/open-elsewhere.spec.ts`.

**The settings across windows** (2026-10-10, autopilot, from Miguel's third look): the theme rides the main process's broadcast; the appearance, the text settings and the spellcheck switch, kept in `localStorage`, reach the other windows through the `storage` event, which fires in every other window of the same origin when one writes the store (`followAppearanceAcrossWindows`, `followTextSettingsAcrossWindows`, `followSpellcheckAcrossWindows`, installed at boot in `main.tsx`). Checked in the packaged app: the event crosses Aleph's windows. `e2e/settings-across-windows.spec.ts`.
