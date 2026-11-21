# Side pane tabs (backlog 01a1f00e, with 01a1f010-9)

Planned 2026-11-21 by the autopilot's planner (opus, high), from your
answers of 2026-11-20, which settle what earns a tab, the lone bar and the
closing. This plan settles the rest: the model, the strip, the keys, the
states and the tests. Paths are relative to the repo root.

## 1. Goal and non-goals

**Goal.** The window's right side holds one pane with a tab per feature:

- **The Page tab**: Open to the side, Shift+click, Shift+Enter in Cmd+F.
- **The Map tab**: a pin's location.
- **One tab per tool**, Connect… the first.

With one thing in the pane, the bar is today's. From the second thing on,
the bar shows Back, Forward and a strip of tabs. Each tab closes on its own
×. Cmd+W closes the tab in front, and the pane closes with its last tab.
Nothing in the pane hides another thing any more.

Connect's bar drops the row's text and its × keeps its 32 px, which fixes
01a1f010-9.

**Non-goals:**

- Tabs don't last past the session. The side pane doesn't today.
- No + button and no "new side tab" command.
- Ctrl+Tab still steps through the window's tabs and leaves the pane's alone.
- No second Page or Map tab. A second Connect… replaces the open one.
- No change to what a page, the Map or Connect shows inside its tab.
- No phone change. The phone has no side pane, so `App` is Desktop.
- No version bump. This is a backlog item, and the bump comes only with a
  roadmap stage.

## 2. Decisions already made

1. **One pane, one context.** `SidePaneContext.tsx` holds every tab: the
   page, the location and the tool.
   - `HelperPaneProvider`, `useHelperPane` and `focusInHelperPane` are
     deleted.
   - `HelperPaneContext.tsx` keeps three things: `HelperTool`,
     `InHelperPane` and `useInHelperPane`. It also gains
     `TOOL_NAMES: Record<HelperTool['kind'], string> = { connect: 'Connect' }`.
   - Reason: one owner for what the pane shows is what makes "none hides
     another" hold (rule §1: a context, no data access).
2. **A tab's id is its feature**: `'page' | 'map' | HelperTool['kind']`, so
   `'connect'`. There is at most one tab of each. Reason: your answer gives
   one tab per feature, and a fixed id makes "walk it" and "replace it" a
   lookup.
3. **The tab list lives in a pure module, `src/lib/side-tabs.ts`, with unit
   tests.** Its functions:
   - `putTab(s, tab)` replaces the tab in place, or adds it at the end, and
     makes it active.
   - `showTab(s, id)` makes an existing tab active.
   - `dropTab(s, id)` removes a tab. If it was active, the most recently
     active tab left takes its place.
   - `orderTabs(s, ids)` sets a new order, and returns `s` unchanged unless
     `ids` holds exactly the same ids.

   The state is `{ tabs, activeId, recent }`, where `recent` lists the ids
   in the order they were last active, the most recent last. Reason: the
   rules can be tested without the DOM, and the context stays a thin shell.
4. **Page tab.** `openToSide(blockId)` brings the Page tab in front and
   walks it through its handle (`jumpToBlock(id)` with via `'link'`, as
   today), so Back returns. With no Page tab, it adds one at the strip's
   end. Reason: your answer, "walks it as today, with Back".
5. **Map tab.** `MapSection`'s `select` calls a new `openFromMap(blockId)`.
   - With no Map tab, it adds one.
   - With a Map tab, it brings it in front and jumps with `{ fresh: true }`.
     This new option on `NavigationContext.jumpToBlock` clears Back and
     Forward, so the next pin replaces the location and leaves no way back
     to it.
   - Reason: your answer, "a click on another pin replaces its location". A
     fresh jump keeps the page's prefetch, so no blank frame shows.
     Remounting the tab would show one.
6. **Tool tab.** `showTool(tool)` uses `putTab` with a new `key`: the tool's
   body remounts, keeps its place in the strip and comes in front. Reason:
   today "opening one closes the one before", now inside its own tab.
7. **Order and closing.**
   - A new tab goes at the strip's end and comes in front.
   - Closing the tab in front shows the one shown before it (`recent`). Its
     left neighbour doesn't count.
   - Closing a tab behind changes nothing else.
   - The last tab closes the pane.
   - Reason: the "taken as" answer, "closing one returns to the tab before
     it". This matches the old Connect-over-a-page behaviour in the common
     case.
8. **Every tab stays mounted.** The tabs behind keep their layout under the
   one in front, moved one window-width to the right and made invisible:

   ```css
   .side-pane-tab:not(.is-active) { visibility: hidden; transform: translateX(100vw); pointer-events: none; }
   ```

   Reason:
   - A page keeps its history, scroll and virtual window. Connect keeps its
     answer.
   - Moved out of the window, the hidden rows answer no box-based hit test.
     The drop line (`pointerOverCanvas` in `useOutlinerDnD.tsx`) and a
     sweep's rows read boxes, and two stacked outlines would both take a
     drop.
   - Today a page under Connect does take drops. Section 4's drop test holds
     the fix.
9. **The bar.**
   - **One tab, a page or a location:** today's bar. Back, Forward, the
     section's name (empty for a page, which names itself under the bar),
     and × labelled "Close the side pane".
   - **One tab, Connect:** the name "Connect" and × labelled "Close
     Connect". The row's text is gone.
   - **Two tabs or more:** Back and Forward, then the strip. There is no
     pane-wide ×.
   - Back and Forward act on the tab in front, and are disabled while a tool
     is in front.
   - Reason: your answer, "today's bar" alone. Back and Forward stay put so
     the strip never shifts as you switch, the main titlebar's tabs sit
     after Back and Forward too, and a strip of at most three tabs fits a
     320 px pane on one line (step 9).
10. **Rule §10: the strip is the window's tab component.**
    - `TabBar.tsx` gains an exported `TabStrip` (the tablist, its `Tab`s,
      `Reorder`, `AnimatePresence`), and `TabBar` becomes `TabStrip` fed the
      window's tabs, with the + as its child.
    - The side pane uses `TabStrip` with no +. Same classes, motion and drag.
    - Reason: the "taken as" answer, "the tabs take the main view's look",
      and one tab primitive in the app.
11. **Titles and the bar's state come up by report.** Each Page or Map tab
    body reports `{ title, showsPage, canGoBack, canGoForward }` in a
    `useLayoutEffect`, into a second context, `SidePaneInfoContext`. Only
    the pane's bar reads it. Reason:
    - The bar sits outside each tab's own `NavigationProvider`.
    - A layout effect lands before paint, so no frame shows an empty name.
    - A second context keeps every row that calls `useSidePane()` (through
      `useOpenElsewhere` and `BlockMenu`) from rendering again on each walk
      in the pane.
12. **Keys.**
    - **Cmd+[ and Cmd+]** act on the tab in front, while the focus is in the
      pane and that tab is a page or a location (`focusedPane()`). With
      Connect in front, they act on the main view, as today.
    - **Cmd+W** with the focus in the pane closes the tab in front.
      Connect's body now sits inside `.side-pane`, so it counts. The focus
      then moves to the new front tab (its `.helper-pane` for a tool, else
      its frame), so a second Cmd+W closes the next tab and never the
      window.
    - **Escape** in Connect closes Connect's tab.
    - **Ctrl+Tab** is the window's.
    - Reason: your answer, "Cmd+W closes the active tab", made safe to
      repeat.
13. **Shift inside Connect opens in the main view, unchanged.** Connect now
    sits in the side pane, where Shift means the other pane (your answer of
    2026-11-18), so the existing `InHelperPane` rule keeps its meaning.
14. **Switching tabs shows the new body at once.** Reason: the side pane
    opens, closes and walks with no cross-fade (D75, its
    `NavigationProvider` has `fade={false}`). The cross-fade belongs to the
    main column alone.
15. **One row layout group per view tab.** The page keeps
    `SIDE_ROW_LAYOUT_GROUP` (id `'side-pane'`). The Map tab takes a new
    `SIDE_MAP_ROW_LAYOUT_GROUP` (id `'side-map'`) in
    `lib/row-layout-group.ts`. Reason: a node open in both tabs has the same
    row `layoutId`s, and motion shares an element between two mounted
    members of one id space. That is the reason the side pane got its own
    group on 2026-10-14.
16. **The squeezed ×.** Add `flex: none` to `.side-pane-bar .titlebar-btn`,
    and remove `subject` from `HelperPane` and `ConnectTool`. Reason: a flex
    item with `width: 32px` and no `flex: none` shrinks to its icon beside a
    long sibling.
17. **Names kept.** The `HelperPane` component and its `.helper-pane` class
    stay as the frame of a tool's tab. Reason: D106, `keep-trail.spec.ts`
    and `connect-trail.spec.ts` use them, and a rename changes nothing you
    see.
18. **No shared types.** This is the renderer alone and nothing crosses
    packages (CLAUDE.md step 4 has nothing to define).
19. **Work in a git worktree** (`docs/testing.md`, Working in a worktree).
    Reason: other agents run beside it at night. The rule holds whenever two
    agents work at once, and costs nothing otherwise.

## 3. Ordered steps

Run every command from the worktree's `packages/desktop` unless it says
otherwise.

**Step 0. Worktree.**

- `git worktree add $SCRATCH/wt-side-tabs -b side-pane-tabs`, then
  `git merge --ff-only main` in it, then
  `bash packages/desktop/scripts/worktree-deps.sh` from its root.
- Check: `pnpm typecheck` passes, as it did on main 6a1e4e88. The renderer
  half takes about 4 s and 0.8 GB.

**Step 1. `src/lib/side-tabs.ts` and `src/lib/side-tabs.test.ts`.**

Export:

```ts
import type { AppView } from '../contexts/NavigationContext.js'
import type { HelperTool } from '../contexts/HelperPaneContext.js'
export type SideViewId = 'page' | 'map'
export type SideTabId = SideViewId | HelperTool['kind']
export type SideTab =
  | { kind: 'view'; id: SideViewId; key: number; view: AppView }
  | { kind: 'tool'; id: HelperTool['kind']; key: number; tool: HelperTool }
export interface SideTabs { tabs: readonly SideTab[]; activeId: SideTabId | null; recent: readonly SideTabId[] }
export const NO_TABS: SideTabs = { tabs: [], activeId: null, recent: [] }
export function putTab(s: SideTabs, tab: SideTab): SideTabs
export function showTab(s: SideTabs, id: SideTabId): SideTabs   // s unchanged when absent or already active
export function dropTab(s: SideTabs, id: SideTabId): SideTabs   // s unchanged when absent
export function orderTabs(s: SideTabs, ids: readonly SideTabId[]): SideTabs
```

Making a tab active moves its id to the end of `recent`. `dropTab` removes
the id from `recent`. When the dropped tab was active, the new `activeId`
is `recent`'s last id, or null.

Write the tests first. One test each:

1. `putTab` into nothing gives one tab, active.
2. A second `putTab` adds the tab at the end, makes it active, and leaves
   `recent` as `[first, second]`.
3. `putTab` with an existing id keeps its index, takes the new key and
   view, and makes it active.
4. With tabs page, map and connect, show page, then show connect, then
   `dropTab('connect')`: page comes in front, and map, its left neighbour,
   doesn't.
5. Dropping a tab behind keeps `activeId`.
6. Dropping the last tab gives `NO_TABS`' shape.
7. `orderTabs` with a missing or extra id returns `s`.

Check: `vm_stat` first, then `pnpm test:guarded src/lib/side-tabs.test.ts`.
It fails before the module exists and passes after, in seconds.

**Step 2. `src/contexts/NavigationContext.tsx`: the fresh jump.**

- `pushView(next, via, opts?: { fade?: boolean; fresh?: boolean })`. In
  `apply`, `setBack(b => opts?.fresh ? [] : [...b, current])`.
- `jumpToBlock(blockId, via, opts?: { fresh?: boolean })`. In the type at
  about line 66 and in the body at about lines 474–488, replace the two
  `navigateToBlock` calls with:

  ```ts
  const next = blockView(blockId, place.stack, place.stack.length === 0 ? 0 : place.pathFrom)
  if (next !== null) pushView(next, via, { fresh: opts?.fresh })
  ```

  `navigateToBlock` is exactly `blockView` plus `pushView`, so callers with
  no option behave as before.
- Check: `pnpm typecheck` passes.

**Step 3. `src/contexts/HelperPaneContext.tsx`, then
`src/contexts/SidePaneContext.tsx`.**

`HelperPaneContext.tsx`:

- Delete `HelperPaneValue`, `NONE`, the context, `HelperPaneProvider`,
  `useHelperPane` and `focusInHelperPane`.
- Add `TOOL_NAMES`.
- Rewrite the header comment: a tool now takes a tab in the side pane
  (side-pane-tabs).

`SidePaneContext.tsx`:

- `SidePaneHandle.jumpToBlock: (blockId: string, opts?: { fresh?: boolean }) => Promise<void>`.
- `SidePaneValue` becomes `{ available, tabs, activeId, openToSide,
  openFromMap, showTool, switchTab, closeTab(id?), reorderTabs(ids),
  register(id, handle | null), report(id, info | null), back(), forward(),
  takeRefocus(): boolean, focusedPane, openInMainTab, openInMainView }`.
  `pane` and `close` go.
- Export `SideTabInfo = { title: string; showsPage: boolean; canGoBack:
  boolean; canGoForward: boolean }` and
  `useSidePaneInfo(): Partial<Record<SideViewId, SideTabInfo>>`, read from
  a second context.

In the provider:

- **State.** Hold `SideTabs` in `useState`, mirrored in `stateRef`. Every
  change goes through `commit(next)`, which sets both. Hold `handles` in
  `useRef(new Map())`, `opens` as today, `refocus = useRef(false)`, and
  `infos` in its own `useState`.
- **`viewOf(blockId)`** is today's `jumpPlace` plus `blockView` code from
  `openToSide`, returning `AppView | null`.
- **`openToSide`.** If a Page tab exists and has a handle, commit
  `showTab('page')`, then `await handle.jumpToBlock(id)`. Otherwise get
  `viewOf`, and if it isn't null,
  `putTab({ kind: 'view', id: 'page', key: ++opens, view })`.
- **`openFromMap`** is the same with `'map'` and `{ fresh: true }`.
- **`showTool(tool)`** puts `{ kind: 'tool', id: tool.kind, key: ++opens, tool }`.
- **`closeTab(id = activeId)`.** If `id === activeId`, set
  `refocus.current = focusInSidePane()` first, then commit `dropTab`.
- **`takeRefocus()`** returns `refocus.current` and resets it.
- **`back()` and `forward()`** call the active tab's handle.
- **`focusedPane()`** returns the active tab's handle when
  `focusInSidePane()`. For a tool or no tab, it returns null.
- **`report(id, info)`** uses a functional `setInfos` that returns `prev`
  when the values are equal, and deletes the key on null.
- **The memoised `value`** leaves `infos` out.

Check: `pnpm typecheck`. The errors left should be the callers handled in
steps 4–6.

**Step 4. `src/components/TabBar.tsx`.**

- Move the tablist into `export function TabStrip<T extends { id: string }>({
  tabs, activeId, useTitle, onSwitch, onClose, onReorder, label, children })`.
  - `useTitle: (tab: T) => string` is called inside `Tab` as a hook, the
    same function for every tab of a strip.
  - `useRef` comes before `if (tabs.length < 2) return null`.
  - Pass `label` to the tablist's `aria-label`, and render `children` after
    the `Reorder.Group`.
- `Tab` takes `tab: { id: string }` and `useTitle`, cast once at the call.
  Everything else in it is unchanged.
- `TabBar` becomes `<TabStrip tabs={tabs} activeId={shownTabId}
  useTitle={useViewTabTitle} onSwitch={switchTab} onClose={(id) =>
  closeTab(id)} onReorder={reorderTabs} label="Tabs">` with today's
  `motion.button` + as its child. `useViewTabTitle` is a module-level
  function, `(tab: TabSummary) => useViewTitle(tab.view)`.
- Update the header comment: the strip serves the window and the side pane
  (rule §10).
- Check: `pnpm typecheck`. In step 11, `e2e/tabs-and-windows.spec.ts`
  passes unchanged.

**Step 5. `src/components/HelperPane.tsx` and
`src/components/ConnectTool.tsx`.**

- `HelperPane({ title, onClose, children })` renders `<section
  className="helper-pane" aria-label={title} tabIndex={-1}
  onKeyDown={…Escape as today…}>` holding `<div
  className="helper-pane-body"><InHelperPane.Provider
  value>{children}</InHelperPane.Provider></div>`. No bar, no `subject`.
- Update the comment: the frame of a tool's tab in the side pane. Its bar
  is the pane's.
- `ConnectTool`: `<HelperPane title={TOOL_NAMES.connect}
  onClose={onClose}>`. `fromTitle` stays for the question line.
- Check: `pnpm typecheck`.

**Step 6. Callers.**

- **`BlockMenu.tsx`:** drop `useHelperPane`. `onConnect` reads
  `!sidePane.available` and runs
  `() => sidePane.showTool({ kind: 'connect', from: blockId })`.
- **`map/MapSection.tsx`:** `const { openFromMap, tabs } = useSidePane()`.
  `select` calls `openFromMap(id)`, and `paneOpen = tabs.length > 0`.
- **`hooks/useOpenElsewhere.ts`:** no code change. Its comment's "where the
  helper pane covers it (TQ5)" becomes "in a tool's tab, where Shift opens
  the main view as in the side pane".
- **`lib/row-layout-group.ts`:** add `SIDE_MAP_ROW_LAYOUT_GROUP = { group:
  rowLayoutGroup, id: 'side-map' }`, with a comment giving decision 15's
  reason.
- Check: `pnpm typecheck`.

**Step 7. `src/App.tsx`.**

- **Providers (about line 1332):** remove `<HelperPaneProvider>` and its
  closing tag. Remove `<HelperPaneSlot />` (about line 1384) and the
  `HelperPaneSlot` function (about lines 999–1009). Fix the imports.
- **`MainTitlebar` (about lines 111–143):** drop `helperPane`. The Close
  Tab handler becomes:

  ```ts
  if (focusInSidePane() && sidePane.activeId !== null) sidePane.closeTab()
  else closeTab()
  ```

  Keep the comment's history and add the new rule.
- **`SidePaneSlot`** returns `null` when `tabs.length === 0`, else
  `<SidePane />`.
- **`SidePane`** keeps the width code as is (the layout effect,
  `startResize`, the handle) and renders:

  ```tsx
  <aside className="side-pane" aria-label="Side pane" ref={paneRef}>
    <div className="side-pane-resize-handle" … />
    <SidePaneBar />
    <div className="side-pane-tabs-body">
      {tabs.map((tab) => <SideTabFrame key={tab.id} tab={tab} active={tab.id === activeId} />)}
    </div>
  </aside>
  ```

- **`SideTabFrame({ tab, active })`:**
  - A `div` with `ref`, `className={active ? 'side-pane-tab is-active' :
    'side-pane-tab'}`, `data-tab={tab.id}` and `tabIndex={-1}`.
  - `useLayoutEffect(() => { if (active && takeRefocus())
    (ref.current?.querySelector<HTMLElement>('.helper-pane') ??
    ref.current)?.focus() }, [active])`.
  - A view tab renders `<NavigationProvider key={tab.key}
    initialView={tab.view} initialVia="link"
    fade={false}><InsideSidePaneProvider><SideView id={tab.id}
    /></InsideSidePaneProvider></NavigationProvider>`.
  - A tool tab renders `<SideTool key={tab.key} tool={tab.tool} />`, which
    renders `<ConnectTool from={tool.from} onClose={() =>
    closeTab('connect')} />`.
- **`SideView({ id })`** is today's `SidePane` body (about lines 1057–1066
  and 1083–1090):
  - `register(id, { jumpToBlock: async (b, opts) => { await jumpToBlock(b,
    'link', opts) }, back, forward })`, with the cleanup
    `register(id, null)`.
  - `useLayoutEffect(() => report(id, { title, showsPage: view.type ===
    'block', canGoBack, canGoForward }), […])`, with the cleanup
    `report(id, null)`.
  - The `main.app-main.app-main--side` with `RowLayoutScope.Provider
    value={id === 'map' ? SIDE_MAP_ROW_LAYOUT_GROUP :
    SIDE_ROW_LAYOUT_GROUP}`.
- **`SidePaneBar`.** Put every hook at its top: `useSidePane()`,
  `useSidePaneInfo()`, and the strip tabs as `useMemo(() => tabs.map((t)
  => ({ id: t.id, title: t.kind === 'tool' ? TOOL_NAMES[t.tool.kind] :
  infos[t.id]?.title ?? '' })), [tabs, infos])`. Then:
  - **One tool tab:** `<div className="side-pane-bar
    side-pane-bar--tool"><span
    className="helper-pane-title">{name}</span><button
    className="titlebar-btn" onClick={() => closeTab(id)}
    aria-label={`Close ${name}`} data-tip="Close"><Icon name="dismiss"
    size={16} /></button></div>`.
  - **One view tab:** today's markup from about lines 1070–1082. Back and
    Forward call `back`/`forward` and are disabled from
    `info?.canGoBack`/`info?.canGoForward`, with their labels as today.
    Show the title span empty and `aria-hidden` when
    `info?.showsPage !== false`, else `info.title`. × keeps "Close the side
    pane" and calls `closeTab()`.
  - **Two tabs or more:** the same Back and Forward, disabled when the
    front tab is a tool, then `<TabStrip tabs={stripTabs}
    activeId={activeId} useTitle={sideTabTitle} onSwitch={switchTab}
    onClose={closeTab} onReorder={reorderTabs} label="Side pane tabs" />`,
    where `sideTabTitle = (t: { id: string; title: string }) => t.title`.
- Check: `pnpm typecheck`.

**Step 8. `src/styles/outliner.css`, the side pane block (about lines
7237–7400).**

- Delete the three `.app-layout:has(.helper-pane) …` rules,
  `.helper-pane-bar`, `.helper-pane-bar .titlebar-btn` and
  `.helper-pane-subject`.
- Rewrite `.helper-pane` as `flex: 1; min-height: 0; display: flex;
  flex-direction: column; outline: none;` with no fixed position, width,
  border or z-index. Keep `.helper-pane-title` and `.helper-pane-body`.
- Add `flex: none` to `.side-pane-bar .titlebar-btn`. This fixes
  01a1f010-9.
- Add:

  ```css
  .side-pane-bar--tool { padding-left: var(--space-6); }
  .side-pane-bar--tool .titlebar-btn { margin-left: auto; }
  .side-pane-tabs-body { position: relative; flex: 1; min-height: 0; overflow: hidden; }
  .side-pane-tab { position: absolute; inset: 0; display: flex; flex-direction: column; outline: none; }
  .side-pane-tab:not(.is-active) { visibility: hidden; transform: translateX(100vw); pointer-events: none; }
  ```

  Comment each with decisions 8 and 9.
- Update the header comments of the side pane block (D75) and the helper
  pane block (D106, D135).
- Check: nothing to run yet. Step 11's specs check it.

**Step 9. A new spec, `e2e/side-pane-tabs.spec.ts`.**

Fixture: Root, then Home holding:

- `Project` (id `st…01`), with `A step` under it and `A detail` under that.
- `Notes` (`st…04`).
- `When two features require the side pane, display them as tabs, each
  closing on its own` (`st…05`).

Use the same drawer shape as `split-view.spec.ts`.

Helpers:

```ts
const side = (page) => page.locator('.side-pane')
const strip = (page) => side(page).locator('.titlebar-tab .titlebar-tab-title')
const front = (page) => side(page).locator('.titlebar-tab.is-active .titlebar-tab-title')
const closeTabByIpc = (app) => app.evaluate(({ BrowserWindow }) => {
  for (const w of BrowserWindow.getAllWindows()) if (!w.webContents.getURL().endsWith('#capture')) w.webContents.send('aleph:close-tab')
})
```

There is no menu click: the suite's window isn't focused, so
`getFocusedWindow()` is null. The message is what the menu sends.

Tests:

1. **"one thing alone shows today's bar; Connect's names the tool alone,
   its × whole"**
   - Open Project to the side. Expect `side.locator('.titlebar-tabs')` to
     have count 0, `getByLabel('Close the side pane')` and
     `getByLabel('Back in the side pane')` to be visible, and
     `.side-pane-title` to have text `''`.
   - Close it. Right-click the long row, then Connect…, then Escape the
     picker.
   - Expect `side.locator('.side-pane-bar')` to have text exactly
     `'Connect'`, `.titlebar-tabs` to have count 0, and the box of
     `getByRole('button', { name: 'Close Connect' })` to have width ≥ 31.5.
   - This fails before the fix: the bar holds the row's text, and the × is
     narrower.
2. **"a page to the side, then Connect…: two tabs, the page first; each
   keeps its place; closing Connect returns to the page"**
   - Open Project to the side, and walk it to A step by a bullet
     double-click in the pane, as `split-view.spec.ts` does.
   - Right-click Notes in the main view, then Connect…, then Escape.
   - Expect `strip` to be `['A step', 'Connect']` and `front` to be
     `'Connect'`.
   - Expect `side.getByLabel('Back in the side pane')` to be disabled and
     `side.locator('.hoist-title', { hasText: 'A step' })` to be hidden.
   - Click the `A step` tab's title. Expect the `.hoist-title` A step to be
     visible, `.helper-pane` to be hidden with count 1, and Back to be
     enabled.
   - Click the `Connect` tab. Expect `.helper-pane .connect-question` to
     have text `'Notes → Connect to…'`.
   - Hover the Connect tab and click
     `getByRole('button', { name: 'Close Connect' })`.
   - Expect `.titlebar-tabs` to have count 0,
     `getByLabel('Close the side pane')` to be visible, and A step to be
     visible.
3. **"Cmd+W in the pane closes the tab in front, then the next, and the
   pane goes with its last"**
   - Project to the side, then Connect… on Notes, then Escape. The focus is
     now on the question's field, inside the pane.
   - `closeTabByIpc`. Expect `.helper-pane` to have count 0 and
     `.side-pane` to be visible. The focus is still in the pane:
     `page.evaluate(() => document.activeElement?.closest('.side-pane') !=
     null)` is true.
   - `closeTabByIpc` again. Expect `.side-pane` to have count 0 and the
     main view's Project row to be visible. The window is still open, and
     `.titlebar-tabs` has count 0.
4. **"a tab behind takes no drop: a row dragged over Connect leaves the
   page under it as it was"**
   - Project to the side, then Connect… on Notes, then Escape.
   - Press the main view's Notes bullet and move to the pane's centre in
     12 steps. Expect `.outliner-dnd-indicator` to have count 0. Release.
   - `workspaceText` still has `*** Notes` under Home, and Project's
     children are only `A step`.
   - This fails on main today: the page under the helper pane takes the
     drop.
5. **"a long name ends in an ellipsis in a 320 px pane, whole on hover"**
   - Set the width with `page.evaluate(() =>
     document.documentElement.style.setProperty('--side-pane-width',
     '320px'))`.
   - Open the long row to the side, then Connect… on Notes, then Escape.
   - The first tab's `.titlebar-tab-title` has `scrollWidth >
     clientWidth`, and its `title` attribute is the full text.
   - Every `.titlebar-tab` has width ≥ 64, and its right edge ≤ the pane's
     right edge.
6. **"the × and the names sit on their marks, in both themes"**
   - For `light` and `dark`: set `data-theme` as `active-path.spec.ts` does
     and wait 400 ms.
   - **Lone Connect bar:** `centreBelow(elementInk(page, closeButton, 0),
     textInk(page, side.locator('.helper-pane-title'), 'C'))`. Its absolute
     value is ≤ 0.75.
   - **Strip** (Project and Connect): hover the Project tab. `elementInk`
     of its `.titlebar-tab-close` against `textInk(title, 'P')` is ≤ 0.75.
     `elementInk` of the Forward button's icon against the same `'P'` is
     ≤ 0.75.
   - If an ink read returns null on a faint mark, use `inkIn` with
     threshold 25, as `open-elsewhere.spec.ts` does.

**Step 10. Changes to existing specs.**

`e2e/connect-trail.spec.ts`:

- Header comment: "Escape and × close the pane; a page open to the side
  waits under it." becomes "Escape and × close its tab; a page opened to
  the side takes a tab of its own, in front, and Connect's waits behind it
  with its answer."
- Delete `paneOnTop` (lines 61–65).
- Line 86 becomes
  `await expect(page.locator('.side-pane-bar .helper-pane-title')).toHaveText('Connect')`.
- Line 87 becomes
  `await expect(page.locator('.side-pane-bar')).toHaveText('Connect')`.
- Line 95 becomes
  `await page.locator('.side-pane').getByRole('button', { name: 'Close Connect' }).click()`.
- Lines 120–128 become:

  ```ts
  const side = page.locator('.side-pane')
  await rowOf(page, 'Duarte Vaz').click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
  await expect(side.locator('.titlebar-tab .titlebar-tab-title')).toHaveText(['Connect', 'Duarte Vaz'])
  await expect(side.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Duarte Vaz')
  await expect(side.locator('.hoist-title', { hasText: 'Duarte Vaz' }).last()).toBeVisible()
  await expect(pane(page)).toBeHidden()
  await side.locator('.titlebar-tab', { hasText: 'Connect' }).locator('.titlebar-tab-title').click()
  await expect(pane(page).locator('.connect-result')).toHaveCount(1)
  await side.locator('.titlebar-tab', { hasText: 'Connect' }).hover()
  await side.getByRole('button', { name: 'Close Connect' }).click()
  await expect(pane(page)).toHaveCount(0)
  await expect(side.locator('.titlebar-tabs')).toHaveCount(0)
  await expect(side.locator('.hoist-title').last()).toHaveText('Duarte Vaz')
  ```

`e2e/map.spec.ts`: add a test after the pins test (line 384), on `PLACES`,
named "a pin with a page open to the side takes a tab of its own; the next
pin replaces it; a third tab fades in; closing returns to the tab shown
before". Steps:

- `gotoSection(page, 'Home')`. Right-click `Coffee at Casa`, then Open to
  the side.
- `gotoSection(page, 'Map')`, `settled`, then Keep it offline.
- Click `pin(page, PORTUGAL)`. Expect the strip
  `['Coffee at Casa', 'Portugal']` and front `'Portugal'`.
- `jumpTo(page, -8.61, 41.15, 12)`, then click `pin(page, PORTO)`. Expect
  the strip `['Coffee at Casa', 'Porto']`, front `'Porto'`, and
  `Back in the side pane` disabled. This is the fresh jump.
- Start a frame sampler over `.side-pane .titlebar-tab` opacities, as
  `tabs-and-windows.spec.ts` line 280 does. Right-click the Map tab's
  `.hoist-title` in `.side-pane .side-pane-tab.is-active`, then Connect…,
  then Escape.
- Some frame has 3 tabs with the third's opacity between 0.05 and 0.95.
  The strip is `['Coffee at Casa', 'Porto', 'Connect']`.
- Click the `Coffee at Casa` tab, then the `Connect` tab. Hover Connect and
  click `Close Connect`. Expect front `'Coffee at Casa'`, the tab shown
  before Connect. Porto, its neighbour in the strip, stays behind.

The existing pins test (lines 281–384) and the search test (around line
500) pass unchanged, since one Map tab alone shows today's bar.

These need no change: `e2e/split-view.spec.ts`,
`e2e/open-elsewhere.spec.ts`, `e2e/keep-trail.spec.ts` (`.helper-pane` is
Connect's frame, visible when alone) and `e2e/tabs-and-windows.spec.ts`.
They run in step 11 as regressions.

**Step 11. Scratch build and specs.** Run the commands in section 4.

**Step 12. Docs, in the same commit.**

`docs/spec.md`:

- **Map, about line 4098:** "and opens its page in the side pane;" becomes
  "and opens its page in the side pane's Map tab, whose page the next pin
  replaces;".
- **Split view, about lines 4165–4179:**
  - "opened again from the page, the pane walks to the new node" becomes
    "opened again from the page, its Page tab walks to the new node".
  - "and Cmd+W closes it" becomes "and Cmd+W closes the tab in front".
- **The helper pane paragraph (lines 4181–4189)** is replaced by:

  "**The side pane's tabs** (2026-11-21, backlog 01a1f00e). The side pane
  holds a tab per feature: the Page tab (Open to the side), the Map tab (a
  pin's location) and a tab per tool, Connect… the first (§11.15). With
  one, its bar is as above: Connect's names the tool and has ×. From the
  second, Back and Forward, which walk the tab in front, then the tabs, as
  the window's look, each closing on its own ×. A page opened to the side
  walks the Page tab, and Back returns; a pin replaces the Map tab's
  location; Connect… again replaces the question. A new tab opens in front
  at the end; closing the one in front shows the one shown before it, and
  the pane closes with its last. A tab behind keeps its page, scroll and
  answer. Cmd+W with the focus in the pane closes the tab in front, and
  Escape closes Connect's. A link in Connect opens its node in the main
  view and Connect stays; a Shift+click does the same, Shift meaning the
  other pane."
- **Line 3616:** "Connect… opens in the helper pane (TQ5, 2026-10-20; Split
  view, below)" becomes "Connect… opens in a tab of the side pane (TQ5,
  2026-10-20; The side pane's tabs, below)".

`docs/design-system.md`: add a row after D134.

"| **D135**. The side pane's tabs | ✅ shipped <date> | Backlog 01a1f00e,
your answers of 2026-11-20; [`plans/side-pane-tabs.md`](./plans/side-pane-tabs.md).
No new primitive and no new token: the window's tab strip (D73, `TabStrip`
in `TabBar.tsx`) in the side pane's bar (D75). **What**: one pane on the
right with a tab per feature, the Page tab, the Map tab and a tab per tool;
D106's pane is now a tool's tab (`.helper-pane` its frame). **Look**: with
one tab, the bar as before; Connect's holds its name and ×, the row's text
gone (01a1f010-9). From the second, Back and Forward then the tabs, D73's
look: 64–200px, the name ellipsised, whole on hover; no pane-wide ×. The
bar's buttons keep 32px (`flex: none`). **States and motion**: D73's: a tab
arrives over `base` at the end, leaves over `quick` popped out, the others
move on the row spring, its fill tweens over `quick`; the strip's first two
tabs appear with it at once, and it leaves at once when one is left. The
body in front changes at once, as the pane opens and closes (D75). A tab
behind keeps its layout out of the window, invisible. Reduced motion: the
fades at `quick`, no travel. **Keys**: Cmd+[ and Cmd+] walk the tab in
front; Cmd+W closes it and the focus moves to the next; Escape closes
Connect's. Checked from pixels in both themes;
`e2e/side-pane-tabs.spec.ts`, `e2e/map.spec.ts`. |"

At the end of D75's sketch, add "Revised by D135: a tab per feature." At
the end of D106's, add "Revised by D135: a tool takes a tab in the side
pane; its bar names the tool alone."

**Step 13. Commit on the worktree's branch.**

- Message: `feat(side-pane): a tab per feature in the side pane; Connect's
  bar names the tool alone`. The body lists the decisions in one paragraph
  and names 01a1f00e and 01a1f010-9.
- End with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Don't push. Don't run `pnpm backlog apply`. Don't relaunch the user's
  Aleph. The main session carries the commit over, ticks the items and
  relaunches.

## States and motion

| State | What shows | Motion (design system rule, token) |
|---|---|---|
| No tab | No pane | — |
| One tab: a page or a location | Today's bar: Back, Forward, a section's name (none for a page), × | The pane opens and closes at once (D75) |
| One tab: Connect | "Connect" and ×, 32 px | At once (D106) |
| A second tab arrives | Back and Forward stay put; the strip replaces the name and ×; the new tab is in front | The strip and its two tabs appear at once (D73) |
| A third tab arrives | It joins at the end, in front | Fades in over `base` (rule 4); nothing after it moves |
| A tab under the pointer | Hover wash; its × shows | Over `quick` (rule 6) |
| A tab comes in front | Selected fill and full ink; its body shows | The fill over `quick` (rule 6); the body at once (rule 2, D75) |
| A tab behind closes, three to two | The tab fades; the ones after it close up | Fade over `quick`, popped out (rule 4); the others on the row spring (rule 5) |
| The tab in front closes | The one shown before it comes in front; the focus moves there | As above; the body at once |
| Two tabs to one | Today's bar for the one left | At once (D73) |
| The last tab closes | The pane goes | At once (D75) |
| A pin with a Map tab open | Its page replaced; the tab renamed; Back off | At once |
| A page to the side with a Page tab open | It walks; Back returns | At once |
| A tab dragged | It follows the pointer inside the strip | Row spring (D73) |
| A tool in front | Back and Forward disabled | At once |
| Reduced motion | Same states | Fades at `quick`, no travel (rule 7, `MotionConfig` and `tween()`) |

## Strings

Nothing new shows on screen. Labels and `aria-label`s sit outside
`docs/copy-audit.md`'s scope, so it doesn't change.

- **New, read by screen readers only:** the side strip's tablist label,
  "Side pane tabs" (sentence case, a label, no full stop).
- **Existing, reused:**
  - A tab's name: a page's or location's title from `useViewTitle`, or
    "Connect".
  - "Close {name}" on a tab's × (the window's pattern).
  - "Close the side pane" and "Close Connect" on the lone bar.
  - "Back in the side pane", "Forward in the side pane", and the "Close"
    tooltip.
- **Removed:** the row's text after "Connect" in its bar.

## 4. Verification

Tests written with the change:

- `src/lib/side-tabs.test.ts`. Unit, 7 cases.
- `e2e/side-pane-tabs.spec.ts`. 6 tests. Tests 1 and 4 fail on main, for
  the bug and the hidden drop.
- `map.spec.ts` gains one test, and `connect-trail.spec.ts` its edited
  assertions.

Commands, in `packages/desktop` of the worktree:

1. `pnpm typecheck`. Expect exit 0. The renderer half measured 4 s and
   0.8 GB on main.
2. `vm_stat` (Pages free plus inactive above about 2 GB), then
   `pnpm test:guarded src/lib/side-tabs.test.ts`. Expect 7 passed, in
   seconds.
3. The scratch build (`docs/testing.md`, about 1 min):

   ```
   node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
   ```

   Never package into `release/`.
4. Run with `env -u ELECTRON_RUN_AS_NODE
   E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph
   node_modules/.bin/playwright test <spec> --workers=1`, for each of:
   - `e2e/side-pane-tabs.spec.ts`: 6 passed, about 30–60 s.
   - `e2e/connect-trail.spec.ts`: 4 passed, up to about 6 min, because two
     tests wait for the real model to index.
   - `e2e/keep-trail.spec.ts`, `e2e/split-view.spec.ts`,
     `e2e/open-elsewhere.spec.ts`, `e2e/tabs-and-windows.spec.ts` and
     `e2e/row-menu-groups.spec.ts`: all passed, about 3 min together.
   - `e2e/map.spec.ts`: all passed, the new test included, about 1–2 min.

   Total is about 12 min. These figures come from `docs/testing.md`'s
   table; the planner didn't run them.
5. Stop each test app by its pid if a run hangs. Never quit by bundle id.

The full unit suite and the full e2e suite don't run. They run once a
stage, after asking the user.

## 5. Risks and stop conditions

Stop and report, with what you measured, when:

- **A hidden tab answers a gesture:** a drop line, a drop, a sweep's
  selection or a caret in a tab behind. Step 9 test 4 and a manual sweep in
  the visible tab are the checks. Don't add a second hiding mechanism.
- **An ink check is off by more than 0.75 px.** Derive one fix from the
  line's metrics: caption size times leading, against the 18 px close box
  or the 32 px button. The tab's CSS is shared with the window's tabs, so
  rerun `tabs-and-windows.spec.ts`. If the second measurement still fails,
  stop with both numbers.
- **The name or Back/Forward state is wrong for a frame** on opening a
  tab, or a row jumps between the Page and Map tabs on an edit. The layout
  effect and the separate layout group are the planned answers. Don't add
  timers.
- **Any existing spec in the list fails.** Check on HEAD in a second
  worktree (`docs/testing.md`, "To tell whether a failure is older than a
  change"). Report a failure that is older and leave it alone.
- **`useSidePane()` consumers render on each walk.** A Profiler or a render
  count in a row would show it. `infos` has leaked into the main value.
- **The code differs from this plan's line numbers or names beyond moved
  lines**, for example `openToSide` gained callers or `jumpToBlock`'s body
  changed. Re-read, then stop if the decision no longer fits.
- **Never:** package into `release/`, touch the user's running Aleph or
  his workspace folder, run `pnpm backlog apply`, push, or run the full
  suites.

## 6. Open questions

None.

## Notes from planning

- D73 says a tab's × shows on the active tab too. The CSS (`outliner.css`
  around line 7140) shows it on hover only, per your answer of 2026-11-17.
  The plan follows the CSS, and test 6 hovers before measuring.
- The squeezed × is the flex rule: `.titlebar-btn` has `width: 32px` and no
  `flex: none`. The side pane's bar has the same latent shape, hidden so
  far by its title's `flex: 1; min-width: 0`.
- A page open to the side under Connect takes drops today.
  `pointerOverCanvas` in `useOutlinerDnD.tsx` (around line 918) reads the
  canvas box, and the helper pane only covers it. The plan's hiding fixes
  it, and test 4 fails before the change.
- `lib/map/chrome-insets.ts` reads `.side-pane` alone, so Connect over the
  Map left the map's padding short. The merged pane fixes this with no code
  change.
- Size at Claude Code's pace: about 3–4 hours, roughly an hour of code
  across 11 files, an hour and a half of specs with the pixel checks, half
  an hour of builds and runs, and a quarter of an hour of docs.
- The planner recommends the executor at Sonnet, high effort: the
  `App.tsx` restructure, the generic `TabStrip` and the pixel checks reward
  the extra care, and every decision is written down.
