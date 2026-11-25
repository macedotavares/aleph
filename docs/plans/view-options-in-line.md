# Plan: the page's View options open in line under its title, and one pressed look for every toggle button

**Status:** planned 2026-11-24 on Opus; section 6's three questions wait for the author's next decision round before the build (the pressed wash measures under the 0.07 OKLab his rule sets for a colour that reads).

Backlog item (Styling, #improvement, filed 2026-11-22), with the user's answers of 2026-11-24. Planned 2026-11-24 on Opus at `main` c16bf18f. I changed no repo file. The measuring lock was absent the whole time.

**What I ran:**
- The two guard test files: 24 passed.
- A scratch build of HEAD, in my scratchpad (`app.asar` 119 MB).
- One throwaway probe from the scratchpad, against that build.

**What the probe measured:**
- **The View button's box against the title's capitals:** off by −0.17 px on both a section title and a hoisted title, in both themes. That is inside the 0.75 px limit, so it needs no fix today.
- **The accent wash against the page's ground:** 0.051 OKLab in light, 0.048 in dark. A fill under about 0.07 doesn't read on its own; the accent glyph shows the state (Open question 1).
- **What the long-list window watches:** the page scrolls in `.app-main`. Its first child, `.app-main-inner`, holds the title. `RowWindow`'s ResizeObserver watches that child, so a region that grows above the list makes the window measure its offset again. `overflow-anchor` is `auto`. A 250-row page mounted 32 rows.

The caller files this plan as `docs/plans/view-options-in-line.md` before the executor starts. The executor commits nothing outside the two commits below.

---

## 1. Goal and non-goals

**Goal.**
- **In line.** On a page, the View options open below the page's title, sliding open in the page's flow. The rows below move down with them. Three things open and close them:
  - the title's View button (a hoisted page's title, and the section titles: Home, the Library, Tags, Properties, a Calendar day);
  - the view's chip under the title;
  - View… on the title's own menu (and the palette's View… while the title holds the caret).
- **Stays open.** The options stay open while the user clicks in the rows. The View button again, Esc, or leaving the page closes them.
- **Pressed look.** While they are open, the View button looks pressed: the accent's wash behind an accent icon. That one pressed look comes from the shared `Button` (a `pressed` prop). Every toggle button moves onto it, and a guard test fails when new code paints a pressed state any other way.

**Non-goals.**
- A row's chip and a row's menu View… keep the floating panel, unchanged (the user's answer 1).
- No change to what the View options hold, their layout (D134) or what they save. The Library filter item (`docs/plans/library-filter.md`) changes the Filter row's condition; this item only moves the rows into a component both containers share.
- Segmented controls, switches, checkboxes, tabs, menu rows, chips, swatches and map pins keep their own state looks. The inventory below lists each one with its reason.
- No string changes (Decision 12).
- The phone and the website (its demo button, design-system line 542) are out of scope.
- No version bump: this is a backlog item, and the version tracks roadmap stages.

## 2. Decisions already made

1. **Where the options sit: in the slot the page's chip line uses today.** That is after the title and, when the page has them, its "Made in" line, its Properties and a search node's setup. It comes right after the chip line and right before the first row. *Reason:* the options act on the list, and the user wants to watch the rows re-sort. Under a long Properties table, a spot right under the title would put the rows out of view. On a page with no Properties (most pages) this slot is directly under the title. (Open question 2 lets the user move it.)
2. **One wrapper, `PageViewArea`, keyed by the page's id.** It holds the chip line (today's `PageViewLine`, moved out of `Outliner.tsx`) and the options. It sits where `PageViewLine` sits now, inside `OutlinerShell` and outside the windowed list. *Reason:* the key makes leaving the page unmount the old options at once, with no closing animation on the next page (motion rule 4). Sitting outside `RowWindow` means the window's existing re-measure (ResizeObserver on `.app-main-inner`) keeps the rows' offsets right.
3. **The section pages get it through the same code.** `SectionTitle` (Home, Library, Tags, Properties) and `CalendarTitle` (a day) already render `PageViewButton`, and the `Outliner` condition that shows `PageViewLine` already covers them. Trash (`TrashView`), a Calendar year or month, and the continuous Calendar have no View button today and get nothing. *Reason:* one path, nothing per section.
4. **The open state lives in a small context, `PageViewOptionsContext`, provided by `Outliner` for the page shown.**
   - It keeps `openFor: string | null`. The options are open when `openFor === hoistedBlockId`. An effect sets `openFor` to null when `hoistedBlockId` changes.
   - So a hoist, a Back, a crumb or a jump closes them. Coming back to the page finds them closed.
   - A section switch remounts `Outliner` (it is keyed by root), so that closes them too.
   - The side pane's `Outliner` has its own provider.
   *Reason:* the button (in the title), the chip and the options (in the area) sit in different subtrees that only `Outliner` holds. A context is the renderer's state, so rule §2 is kept.
5. **The contents become one component used by two containers.**
   - In [ViewPanel.tsx](../../packages/desktop/src/components/ViewPanel.tsx), a new exported `ViewOptions` holds every row (the Library's All/Orphans, Sort, Group, Show, Completed, Paths, Filter, Clear).
   - `ViewPanel` keeps its name and props. It becomes the floating container: `useDismiss`, `PortaledAutocomplete`, and `ViewOptions` inside.
   - The view's loading and saving move to a hook, `useBlockViewSettings`, that both containers call.
   *Reason:* rule §10 (one renderer for the options), and the Library filter plan's word that the panel's contents stay one component. Keeping both in `ViewPanel.tsx` keeps that plan's file references valid.
6. **The in-line card wears `view-panel view-panel--inline`.** It has the search node's in-line setup card's dress: `--surface-sunken`, `--radius-lg`. It is as wide as the column and starts at the list's left edge, as the chip does. *Reason:* D134's container query, the layout spec and the existing specs find the options by `.view-panel`. The sunken card is the one in-line settings surface the page already has, so no new token or primitive.
7. **The motion is `CollapsibleBody`, as is.** Its `clipAlways` keeps the card's margins inside the clip. *Reason:* design-system Motion says "A disclosure is a `CollapsibleBody`". It grows once what it shows has loaded (`RevealGate`), and pushes the rows below in the flow.
8. **Focus.**
   - **A pointer press** (button and chip already `preventDefault` on mousedown) leaves focus where it was: the caret stays in its row or title.
   - **A key press** on the button or chip (`click` with `e.detail === 0`) opens the options and moves focus to their first control once they have loaded: Sort on most pages, the All/Orphans choice on the Library.
   - **View… from the title's menu or the palette** always opens them and focuses the first control. If they are already open, it focuses it.
   - **Closing while focus is inside the options** sends focus to the page's View button (found by `aria-controls`). With no button, focus is let go (`blur`).
   - **Tab order** is the DOM's: title, View button, Made in, Properties, search setup, chip and its Clear, the options' controls, the rows.
   - Nothing makes the window inert, so no caret row needs holding (CLAUDE.md, A large write).
   *Reason:* the user clicks rows with the options open, so a pointer open must not take the caret. A keyboard user needs a way into them.
9. **Esc steps out one level at a time.**
   - While the options are open, a `keydown` listener on `window` (bubble phase) closes them on Escape. It skips a press that is already `defaultPrevented` or composing.
   - Esc in a row leaves the row first (`useBlockEditor` prevents it). Esc in an open popover closes the popover first (`useDismiss` stops it in capture). The formatting toolbar's and a drag's Esc go first too.
   - A second Esc closes the options.
   - With rows selected, the selection's Esc marks nothing, so one Esc clears the selection and closes the options together. That is accepted.
   *Reason:* Esc already means "leave this row". Taking it while the options are open would cost the user that key.
10. **The title's menu View… (and the palette's, through the same entries) opens the options in line.** `BlockMenu` gains `openView`; `HoistTitle` and `CalendarTitle` pass it. *Reason:* it is the page title's own menu, the same page's settings. Two looks for one page's options would be the duplication rule §10 forbids.
11. **The pressed look is a `Button` prop, `pressed?: boolean`.**
    - `true` adds the class `btn--pressed`.
    - It sets `aria-pressed` from the prop, except when the caller passes `aria-expanded`: a toggle that shows a panel says so by `aria-expanded` alone.
    - The look lives in [primitives.css](../../packages/desktop/src/styles/primitives.css) as `.btn.btn--pressed`: `--accent-wash` fill and `--accent` ink; on hover `--accent-wash-hover`. The variant's edge stays.
    - Two classes, so a caller's ink rule of equal weight loads earlier and loses (`.sidebar-folded-bar .titlebar-btn` in outliner.css).
    *Reason:* the user's answer 2 names the formatting toolbar's pressed look (D40's open chip). A class keyed on the prop gives the View button (aria-expanded) the look, and leaves the menu triggers that also carry `aria-expanded` alone.
12. **No string changes.**
    - The View button keeps `title="View…"` and its `aria-label`s ("View", "View, set").
    - The menu keeps "View…".
    *Reason:* `docs/voice-and-words.md` gives the ellipsis to an action that asks something before it acts, which opening the options still is. The pressed look carries the open state. `docs/plans/copy-rewrite.md` owns wording.
13. **What counts as a toggle button:** a command button whose press turns on a state that stays on until the same button is pressed again. That is a mode (Bold, Thumbnails, recording keys) or a panel that stays open beside the work (Settings, the View options). Left out:
    - triggers of a menu or picker that the next press anywhere closes;
    - disclosures whose chevron shows their state;
    - selections in a set (swatches, map pins, tabs, segmented options);
    - checkbox-likes (Switch, task checkbox, the required/optional word);
    - chips.
    *Reason:* the user's answer 2 scopes it to buttons that latch.
14. **The inventory** (every element with `aria-pressed`, `aria-expanded`, or a press that flips an open state; found by grep in `src/`):

| # | Toggle | File | Today's on look | Goes onto `pressed`? | Look changes? |
|---|---|---|---|---|---|
| 1 | Formatting toolbar's buttons (Bold, etc., D86) | `components/FloatingToolbar.tsx:129` | accent wash + accent | yes | no (the reference look) |
| 2 | PDF viewer's Thumbnails | `components/PdfViewer.tsx:560` | accent wash + accent | yes | no |
| 3 | Sidebar's Settings | `App.tsx:458` (`.sidebar-settings.is-open`) | `--surface-active` + `--ink` | yes | **yes** |
| 4 | Settings › Shortcuts' key recorder | `components/settings/ShortcutsSection.tsx:149` | accent ink only | yes | **yes** (gains the wash) |
| 5 | The page title's View button | `components/PageViewButton.tsx:33` | shown, no state look | yes | **yes** |
| 6 | Sidebar's fold toggle | `App.tsx:444` | chevron flips | no: a disclosure, open by default; pressed would wash the chrome at rest | no |
| 7 | Toast action with a menu | `components/ToastLayer.tsx:107` | none | no: a menu trigger | no |
| 8 | Settings default tag | `components/settings/DefaultTagRow.tsx:81` | none | no: a dropdown trigger | no |
| 9 | Workspace emoji | `components/settings/WorkspaceSettingsSection.tsx:119` | none | no: a picker trigger (`useDismiss`) | no |
| 10 | Crumbs' "…" | `components/Crumbs.tsx:81` | `--color-surface-2` | no: a menu trigger, a word role | no |
| 11 | Code block's language | `components/CodeBlockTools.tsx:62` | `--surface-hover` | no: a menu trigger | no |
| 12 | Workspace switcher | `components/WorkspaceMenu.tsx:118` | `--surface-active` | no: a menu trigger | no |
| 13 | Sidebar section heads | `components/SidebarSection.tsx:57` | chevron | no: a disclosure | no |
| 14 | Graph controls header | `components/GraphView.tsx:3180` | chevron | no: a disclosure | no |
| 15 | References count | `components/BlockReferenceBadge.tsx:33` | `.is-active` chip look | no: a chip (Open question 3) | no |
| 16 | Required/optional word | `components/BindingRequiredWord.tsx:61` | its word changes | no: a word | no |
| 17 | Tag colour swatches | `components/TagSettingsRows.tsx:112,123` | `.is-current` ring | no: a selection in a set | no |
| 18 | Map pins | `components/map/MapPins.tsx:296` | `data-selected` | no: a selection | no |
| 19 | View chip | `components/ViewChip.tsx:80` | none | no: a chip; it gains `aria-expanded` under the title | no |
| 20 | Calendar's date picker, chip picker, delete picker, colour trigger | `DayControls.tsx`, `picker/ChipPicker.tsx`, `hooks/useDeleteRendering.tsx`, `TagSettingsRows.tsx:99` | none | no: picker triggers | no |
| 21 | Switch, SegmentedControl, TaskCheckbox, tabs, emoji tabs, code language items | `buttons/`, `TaskCheckbox.tsx`, `TabBar.tsx`, `EmojiPanel.tsx`, `CodeBlockTools.tsx` | own | out of scope | no |

    Found on the way and not fixed here: `.property-decoration-multi` and `.property-decoration-suggest` in primitives.css style no element any more. The executor files that dead CSS in the Inbox (step 14).

15. **States and motion** (design-system Motion, rule numbers as there):

| State | What shows | Motion |
|---|---|---|
| Closed | Nothing mounted; the button hidden at rest unless hovered, focused or a view is on (`.is-on`) | none |
| Opening | The card grows from 0 to its height and fades in; the rows below are pushed down in the flow, frame by frame | `CollapsibleBody`: `tween()` = `base` 180 ms, after what it shows has loaded (`RevealGate`, at most 200 ms) (rules 2, 3) |
| Open | The card at rest; a setting changes in place; Show chips re-wrap with no travel (D134); the button pressed | button fill and ink tween on `quick` 120 ms (rule 6) |
| Closing | The card shrinks to 0 and fades; the rows rise with it | `CollapsibleBody`'s exit, `base` (kept as every disclosure has it) |
| Leaving the page (hoist, Back, crumb, jump, section switch) | Gone with the old page | none: the new page is the answer (rule 4); `PageViewArea` is keyed by the page |
| Theme change | Stays open; colours follow the tokens | as every surface |
| Reduced motion | The grow and fade both take `quick` | `tween()` caps at `quick` (rule 7), as every `CollapsibleBody` |
| Pressed toggle (all five) | `--accent-wash` behind `--accent` ink; hover `--accent-wash-hover` | `.btn`'s own colour transition, `quick` (rule 6) |

## 3. Ordered steps

The paths below are under `packages/desktop` unless they start with `docs/`.

Before every build or test, check that `/private/tmp/claude-501/aleph-ea15-measuring.lock` does not exist. While it exists, run nothing; reading and editing are fine. If the Library filter item is being built at the same time, work in a worktree of your own (`docs/testing.md`, Working in a worktree).

### Commit 1: one pressed look

**Step 1. The prop.** In [Button.tsx](../../packages/desktop/src/components/buttons/Button.tsx):
- Add to `ButtonProps`:
  ```ts
  /** A toggle's state: true draws it pressed (the accent's ink on its wash, D142). It sets aria-pressed, unless the caller passes aria-expanded (a toggle that shows a panel). Left out on a button that is no toggle. */
  pressed?: boolean
  ```
- In the component, destructure `pressed`. Add `pressed === true && 'btn--pressed'` to `join(...)` after `round`, before `className`.
- Pass `aria-pressed={pressed === undefined || rest['aria-expanded'] !== undefined ? undefined : pressed}` before `{...rest}`.
- Update the header comment: one pressed look reaches every toggle.

In [Button.test.tsx](../../packages/desktop/src/components/buttons/Button.test.tsx), add four cases:
- `pressed` gives class `btn btn--pressed` and `aria-pressed="true"`;
- `pressed={false}` gives class `btn` and `aria-pressed="false"`;
- no `pressed` gives no `aria-pressed`;
- `pressed` with `aria-expanded={true}` gives the class, `aria-expanded="true"` and no `aria-pressed`.

*Check:* `pnpm test:guarded src/components/buttons/Button.test.tsx` passes.

**Step 2. The look.** In [primitives.css](../../packages/desktop/src/styles/primitives.css), after the `.btn--text:active` block:
```css
/* Pressed (pressed, D142): a toggle that is on, as Bold over bold text or the
   View options shown. The accent's ink on its wash, D40's open chip; the
   variant's edge stays. Two classes, so a caller's ink rule of equal weight,
   which loads earlier, can't undo it. */
.btn.btn--pressed {
  background: var(--accent-wash);
  color: var(--accent);
}

.btn.btn--pressed:hover:not(:disabled),
.btn.btn--pressed:active:not(:disabled) {
  background: var(--accent-wash-hover);
  color: var(--accent);
}
```
Delete `.btn.shortcut-keys[aria-pressed='true'] { color: var(--accent); }`.

*Check:* `grep -n "aria-pressed" src/styles/*.css` lists only the rules step 3 deletes.

**Step 3. The toggles onto it.**
- [FloatingToolbar.tsx](../../packages/desktop/src/components/FloatingToolbar.tsx): `aria-pressed={pressed}` becomes `pressed={pressed}`.
- [PdfViewer.tsx](../../packages/desktop/src/components/PdfViewer.tsx), Thumbnails: `aria-pressed={rail}` becomes `pressed={rail}`.
- [App.tsx](../../packages/desktop/src/App.tsx), Settings: `className="titlebar-btn sidebar-settings"` (no `is-open`), drop `aria-pressed`, add `pressed={settingsOpen}`.
- [ShortcutsSection.tsx](../../packages/desktop/src/components/settings/ShortcutsSection.tsx): `aria-pressed={recording}` becomes `pressed={recording}`.
- [PageViewButton.tsx](../../packages/desktop/src/components/PageViewButton.tsx): add `pressed={open}` beside `aria-expanded={open}`. Its floating panel is replaced in step 10.
- [outliner.css](../../packages/desktop/src/styles/outliner.css):
  - delete `.floating-toolbar-btn[aria-pressed='true']` and its `:hover` rule;
  - in the comment above `.floating-toolbar`, say the on look is `Button`'s `pressed`;
  - delete `.sidebar-folded-bar .sidebar-settings.is-open` and its comment.
- [pdf-viewer.css](../../packages/desktop/src/styles/pdf-viewer.css): delete the two `.pdf-viewer-btn[aria-pressed='true']` rules.
- In [building-blocks.test.ts](../../packages/desktop/src/styles/building-blocks.test.ts), remove these five entries from `ALLOWED_BUTTON_CSS`:
  - the two `.floating-toolbar-btn[aria-pressed='true']…`;
  - `.sidebar-folded-bar .sidebar-settings.is-open`;
  - the two `pdf-viewer.css: … [aria-pressed='true']…`.
  
  Eight entries remain. Update the list's comment.

*Check:* `pnpm typecheck` reports no errors, and `pnpm test:guarded src/styles/building-blocks.test.ts` passes (its dead-entry test proves the five rules are gone).

**Step 4. The guard.** In building-blocks.test.ts add a `describe('a toggle is drawn by Button\'s pressed', …)`. Extend the header comment with rules 8 to 11:

- **Rule 8, "no aria-pressed by hand":**
  - Scan every `.tsx` outside `components/buttons/`, every tag, the way `emptyClasses` walks them (`/<([A-Za-z][\w.]*)(?=[\s/])/g`, then `attributesAt`).
  - Any tag whose attributes match `/(^|\s)aria-pressed=/` fails, unless its `classTokens(attrs, ['className'])` include one of `ARIA_PRESSED_ROLES = new Set(['tag-swatches-item', 'binding-required-word', 'map-pin'])` (comment: a swatch in a set, a word, a map marker).
  - Failure message: "A toggle's pressed state is `<Button pressed>`. A selection in a set or a word with a look of its own is a role: report it before adding it."
  - Add a dead-entry test for the set.
- **Rule 9, "a Button that shows a panel is pressed while it does":**
  - Every `<Button` tag whose attributes have `aria-expanded=` must also have `pressed=`, unless its class tokens include one of `EXPANDS_UNPRESSED`, each entry with a comment:
    - `sidebar-fold-toggle`: a disclosure, its chevron says it;
    - `toast-action`: opens a menu the next press closes;
    - `settings-default-tag`: a dropdown;
    - `settings-workspace-emoji`: a picker.
  - Add a dead-entry test.
- **Rule 10, "no stylesheet paints [aria-pressed]":** no rule in any `src/styles/*.css` (primitives.css included) has a selector containing `[aria-pressed`. The allow-list is empty.
- **Rule 11, "primitives.css paints the pressed button":** the block whose selector list holds `.btn.btn--pressed` declares `background` and `color`.

Prove each rule fails once on a scratch violation, then revert:
- rule 8: `aria-pressed` added back on FloatingToolbar's Button;
- rule 9: `pressed` removed from PageViewButton;
- rule 10: a `[aria-pressed='true']` rule added to outliner.css.

*Check:* `pnpm test:guarded src/styles/building-blocks.test.ts src/components/buttons/Button.test.tsx` passes, and each scratch violation fails with its message.

**Step 5. The pixel spec.** Create [pressed-buttons.spec.ts](../../packages/desktop/e2e/pressed-buttons.spec.ts), with the helpers in [ink.ts](../../packages/desktop/e2e/ink.ts) and `ControlOrMeta`. Invented fixture text only.

One test per toggle: Bold (copy `selection-toolbar.spec.ts`'s fixture and selection steps), the sidebar's Settings, the shortcut recorder (as `custom-shortcuts.spec.ts` reaches it). In each theme, `light` then `dark`, set through `data-theme` with a 500 ms wait:
1. Press the toggle on.
2. Read `getComputedStyle(button).backgroundColor` and `.color`. Compare them with the computed `color` of a probe `<span>` styled `color: var(--accent-wash)` and `color: var(--accent)`, appended inside `.app-main` and removed after. Compare resolved colours; never `getPropertyValue`. Expect equal.
3. Read `mainColour` over the button's box inset by 3 px and compare it with the probe's rgb: `colourDistance` ≤ 0.01.
4. Read the glyph's ink (`inkIn` over the svg's box ± 1 px; for the recorder, `textInk` of its first capital, "T" of "Type the keys"). Its centre must be within 0.75 px of the button box's centre on both axes.
5. Log `colourDistance(wash, ground)` with the ground read 8 px beside the button (expect about 0.05).
6. Press it off: the background is no longer the wash.

In [pdf-annotation.spec.ts](../../packages/desktop/e2e/pdf-annotation.spec.ts), after its first Thumbnails click (line 118), assert the button's computed `backgroundColor` equals the resolved `--accent-wash`, with the same probe.

*Check:* the scratch build, then this spec, `selection-toolbar.spec.ts`, `keep-page.spec.ts`, `pdf-annotation.spec.ts`, `custom-shortcuts.spec.ts`, `home-and-library.spec.ts` and `button-ink.spec.ts` all pass (commands in section 4).

**Step 6. Docs for commit 1.**
- In [design-system.md](../design-system.md):
  - **`<Button>` section:** add `pressed`.
  - **New row D142** after D141 (take the next free number if D142 is gone): "A toggle's pressed look". Give the class, the tokens, the five toggles with which changed look, and the left-outs by reason (table 14 condensed). Its motion is a `quick` tween. Held by `pressed-buttons.spec.ts` and building-blocks rules 8–11.
  - **Duplicates inventory:** `ALLOWED_BUTTON_CSS` 13 → 8 (name them). Add the dead `.property-decoration-*` CSS.
  - **Hygiene 6:** add "a toggle is `Button`'s `pressed`".

*Commit:* `feat(styling): one pressed look for every toggle button`. The body lists the three visible changes (Settings, the key recorder, the View button). End it with your session's attribution line.

### Commit 2: the View options in line

**Step 7. The loading hook and the split.**
- Create [useBlockViewSettings.ts](../../packages/desktop/src/hooks/useBlockViewSettings.ts): `useBlockViewSettings(blockId)` returns `{ view: BlockView | null; applicable: ReadonlySet<string> | null; save: (next: BlockView) => Promise<void> }`.
  - Move `ViewPanel`'s `useEffect` into it unchanged: the reads of `getBlockView` and `viewFieldIds`, again on the `block:`, `children:` and `search:` topic versions.
  - Move `save` into it unchanged (`setView`, `setBlockView`, `bump`).
- In ViewPanel.tsx, export `ViewOptions({ blockId, view, applicable, save })`. It holds everything from `useId` through the returned `.view-panel-body` group: definitions, field names, `libraryFilter`, `useBlock`, `filterSource`, every row, `ShownField`. It no longer loads.
- `ViewPanel` keeps its props. It calls `useDismiss`, `useBlockViewSettings`, and `inOutlineArea`. It returns null until loaded, then `<PortaledAutocomplete className="view-panel" …><ViewOptions …/></PortaledAutocomplete>`.
- Split the header comment: the rows' description goes over `ViewOptions`; the floating sentence goes over `ViewPanel`.
- If the Library filter item has landed, keep its Filter condition (`!isSearch`) as it stands.

*Check:* `pnpm typecheck` passes. The row cases of `views.spec.ts` pass in step 12's run.

**Step 8. The state.** Create [PageViewOptions.tsx](../../packages/desktop/src/contexts/PageViewOptions.tsx):
- `PageViewOptionsProvider({ pageId, children })` and `usePageViewOptions()`. The hook throws "the page's View options are read inside a page" outside the provider.
- The value: `{ open, regionId, regionRef, toggle(byKey: boolean), show(), close(), takeFocus() }`.
  - `openFor: string | null` in state; `open = openFor === pageId`. `useEffect(() => { setOpenFor(null); wantFocus.current = false }, [pageId])`.
  - `regionId` comes from `useId()`.
  - `toggle(byKey)`: when open, `close()`. Else set `wantFocus.current = byKey` and `setOpenFor(pageId)`.
  - `show()`: set `wantFocus.current = true`. When open, call `takeFocus()`; else `setOpenFor(pageId)`.
  - `takeFocus()`: when `wantFocus.current` is set, clear it and focus `regionRef.current?.querySelector<HTMLElement>('select, button:not([tabindex="-1"]), input:not([tabindex="-1"])')` with `{ preventScroll: true }`.
  - `close()`: when `document.activeElement` is inside `regionRef.current`, focus `document.querySelector<HTMLElement>(`.page-view-button[aria-controls="${CSS.escape(regionId)}"]`)` with `{ preventScroll: true }`, or blur the active element if there is none. Then `setOpenFor(null)`.
  - While `open`: `window.addEventListener('keydown', onKey)` (bubble). `onKey` returns unless `e.key === 'Escape' && !e.isComposing && !e.defaultPrevented`; then `e.preventDefault()` and `close()`. Clean it up when closed.

Create [PageViewOptions.test.tsx](../../packages/desktop/src/contexts/PageViewOptions.test.tsx) (testing-library, as `Button.test.tsx`), with a consumer rendering a `.page-view-button` with `aria-controls` and a region holding a `<select>`. Cases:
- toggle opens and closes;
- a new `pageId` closes;
- coming back to the first `pageId` finds it closed;
- an Escape `keydown` with `defaultPrevented` leaves it open, a plain one closes it;
- `toggle(true)` then `takeFocus()` focuses the select;
- closing with the select focused focuses the button;
- `show()` while open focuses the select.

*Check:* `pnpm test:guarded src/contexts/PageViewOptions.test.tsx` passes.

**Step 9. The area.** Create [PageViewArea.tsx](../../packages/desktop/src/components/PageViewArea.tsx):
- `PageViewArea({ blockId })`:
  - Move `PageViewLine`'s logic from [Outliner.tsx](../../packages/desktop/src/components/Outliner.tsx) here, with its comment.
  - Render the chip line (`.hoist-title-view` with `<ViewChip … onToggle={options.toggle} expanded={options.open} controls={options.regionId} />`) when the view is set or the Library lists orphans.
  - Then always render `<CollapsibleBody open={options.open} className="page-view-options" clipAlways><PageViewCard blockId={blockId} /></CollapsibleBody>`.
- `PageViewCard`:
  - `useBlockViewSettings(blockId)`;
  - `useHoldReveal(loading)` (from `contexts/RevealGate.js`);
  - `useEffect(() => { if (!loading) options.takeFocus() }, [loading])`;
  - render `<div ref={options.regionRef} id={options.regionId} className="view-panel view-panel--inline">` with `ViewOptions` inside once loaded.
- File comment: the item, the user's answers 1 and 3, and the states table's sentence.

*Check:* `pnpm typecheck` passes.

**Step 10. The wiring.**
- **PageViewButton.tsx:** drop `useRef`, `useState` and `ViewPanel`. Use `const options = usePageViewOptions()`. Pass:
  - `aria-expanded={options.open}`
  - `aria-controls={options.regionId}`
  - `pressed={options.open}`
  - `onClick={(e) => options.toggle(e.detail === 0)}`
  
  Keep `onMouseDown` preventDefault, `title` and the `aria-label`s. Rewrite its comment: it toggles the options in line.
- **[ViewChip.tsx](../../packages/desktop/src/components/ViewChip.tsx):** add the optional props:
  - `onToggle?: (byKey: boolean) => void` (a page's chip: the press opens or closes the page's options in line; a row's chip leaves it out and opens the floating View…);
  - `expanded?: boolean`;
  - `controls?: string`.
  
  On the chip's `<button>`:
  - `aria-expanded={onToggle ? expanded : undefined}`;
  - `aria-controls={onToggle ? controls : undefined}`;
  - `onClick={(e) => (onToggle ? onToggle(e.detail === 0) : setOpen((o) => !o))}`.
  
  Render `ViewPanel` only when `open && onToggle === undefined`. Add a comment line.
- **[BlockMenu.tsx](../../packages/desktop/src/components/BlockMenu.tsx):** add the prop `openView?: (() => void) | undefined` (a page title's menu: View… opens the page's options in line). Set `onView: batch || listView !== true ? undefined : (openView ?? (() => setViewAnchor(anchorRef.current)))`.
- **Outliner.tsx:**
  - Inside `LibraryFilterContext.Provider`, wrap `<OutlinerShell>` in `<PageViewOptionsProvider pageId={hoistedBlockId}>`.
  - Replace `<PageViewLine blockId={hoistedBlockId} />` with `<PageViewArea key={hoistedBlockId} blockId={hoistedBlockId} />` and keep its condition and comment.
  - Delete `PageViewLine`.
  - In `HoistTitle` add `const viewOptions = usePageViewOptions()` and pass `openView={takesView ? viewOptions.show : undefined}` to its `BlockMenu`.
  - In `CalendarTitle` do the same with `isDay`.
  - Remove imports left unused (`ViewChip`; `useOrphansOnly` and `NO_VIEW` only if typecheck says so).

*Check:* `pnpm typecheck` passes, and `pnpm test:guarded src/styles/building-blocks.test.ts` still passes (rule 9 sees `pressed` on PageViewButton).

**Step 11. The CSS.** In outliner.css, after `.view-panel-footer`:
```css
/* View… in line under a page's title (D143): the search node's setup card's
   dress, as wide as the column, from the list's left edge. Its margins sit
   inside the disclosure's clip (`clipAlways`), so they grow with it. */
.view-panel.view-panel--inline {
  z-index: auto;
  width: auto;
  max-width: none;
  margin: var(--space-5) 0 var(--space-4);
  background: var(--surface-sunken);
  border-radius: var(--radius-lg);
}

/* Under the chip it belongs with; right under a hoisted title, which keeps
   its 12px inside its wrapper. */
.hoist-title-view + .page-view-options > .view-panel--inline {
  margin-top: var(--space-2);
}

.hoist-title-wrapper + .page-view-options > .view-panel--inline {
  margin-top: 0;
}
```
In the `.page-view-button` comment, say it is pressed while the options are open.

*Check:* `pnpm test:guarded src/styles/building-blocks.test.ts` and `src/styles/corners.test.ts` pass.

**Step 12. The specs.**
- Create [view-options-in-line.spec.ts](../../packages/desktop/e2e/view-options-in-line.spec.ts).
  - Fixture: Home holds a page "Errands" with rows "Post a parcel", "Buy stamps", "Call the plumber", and a page "A long list" with 400 rows "Row 1"…"Row 400" (drawers as `windowed-outline.spec.ts` writes them).
  - Scope every locator to `.page-view-options .view-panel`, or to `.overlay-surface.view-panel` for the floating panel.
  - Tests:
    1. **The View button opens the options in line, pressed, and closes them.**
       - Hoist Errands and hover its title.
       - Click `.page-view-button`. The options are visible; `.overlay-surface.view-panel` has count 0.
       - The card's top is at or below the title wrapper's bottom. The first row's top is at or below the card's bottom.
       - The button has `aria-expanded="true"`, the class `btn--pressed`, and `aria-controls` equal to the card's `id`.
       - Click again: the options have count 0 and the button loses `btn--pressed`.
    2. **They stay open while rows are clicked, and the rows re-sort under them.**
       - Open them and choose Sort › Text.
       - Click into "Call the plumber", then into "Post a parcel". The options are still visible.
       - The rows read "Buy stamps", "Call the plumber", "Post a parcel".
    3. **Esc: a row's Esc leaves the row first, the next closes the options.**
       - With the caret in a row and the options open, press Escape. The row's editor is no longer `document.activeElement`, and the options are still open.
       - Press Escape again: they close.
       - Then open by keyboard: `button.focus()` and Enter. Sort is focused. Escape closes them and the button is focused.
    4. **The chip under the title opens the same options.**
       - With Sort › Text set and the options closed, click `.hoist-title-view .view-chip`.
       - The options open, the chip has `aria-expanded="true"`, the button is pressed.
       - Click the chip again: they close.
    5. **Leaving the page closes them with no exit.**
       - Open them, press `ControlOrMeta+[`. Once Home's title shows, `.page-view-options` has count 0 within 100 ms.
       - Hoist Errands again: they are closed. Open, then hoist into a row by its bullet: same.
    6. **A row's chip and menu keep the floating panel.**
       - On Home, Errands' row chip (`.row-view .view-chip`; open the row first) gives `.overlay-surface.view-panel`, and Esc closes it.
       - The row's right-click View… gives the same.
       - `.page-view-options` has count 0 throughout.
    7. **The title's menu View… opens them and focuses the first control.** Right-click `.hoist-title`, then "View…". The options are open and `select[aria-label="Sort by"]` is focused.
    8. **Sections: Home and the Library open them in line.**
       - On Home, the section title's button opens them.
       - On the Library, choosing Orphans shows the chip "Orphans" above the open card.
       - Escape closes them.
    9. **The rows sit where they were after the options close.**
       - On Errands, record the three rows' tops. Open the options and wait 400 ms: each row moved down by the same amount ±1 px.
       - Close them and wait 400 ms: each top is equal to before within 0.5 px.
    10. **A windowed page keeps its offsets.**
        - Hoist "A long list". Open the options.
        - Mounted top-level rows are contiguous: each top is at or below the previous bottom − 0.5, and at most 2 px below it.
        - Set `.app-main`'s `scrollTop` to its `scrollHeight` and wait 400 ms: "Row 400" is visible and its bottom is at or above the scroller's bottom.
        - Press Escape with nothing focused: the options close. "Row 400" is still visible and the rows are still contiguous.
        - Scroll to the top: the first row's top equals the top read before opening, within 0.5 px.
    11. **Motion.**
        - Start a `page.evaluate` that records, on every `requestAnimationFrame` for 600 ms, the card wrapper's height and the first row's top. Don't await it; click the button; then await it.
        - The heights never fall. From the first non-zero frame they reach their final value within 260 ms.
        - At every frame, the first row's top minus the wrapper's bottom stays constant within 1 px (the rows move with it).
        - Do the same for closing: the heights never rise, down to 0.
        - Under `page.emulateMedia({ reducedMotion: 'reduce' })` the grow ends within 180 ms.
        - Log the longest frame gap. On "A long list" no frame gap may exceed 50 ms (risk 2).
    12. **A theme change while open keeps them open and pressed.**
- In [pressed-buttons.spec.ts](../../packages/desktop/e2e/pressed-buttons.spec.ts), add the View button to step 5's checks, on a hoisted page and on Home's section title. Also check that the pressed button's box centre sits on the title's first capital's ink centre within 0.75 px (measured −0.17 px today), both themes.
- In [view-panel-layout.spec.ts](../../packages/desktop/e2e/view-panel-layout.spec.ts), add a test: hoist Recipes, open its options with the title's button, run `check(page, ['Sort', 'Group', 'Show', 'Completed'], 'inline-<theme>')` in both themes. `read` finds `.view-panel`, which only the in-line card wears in that test.
- Leave the existing specs as they are: they find the page's options by `.view-panel` and close them with Escape or the button, which still holds.

*Check:* section 4's e2e run.

**Step 13. Docs for commit 2.**
- **[views.md](views.md):** add a dated section, "The View options in line under a page's title". Give the user's three answers of 2026-11-24, Decisions 1–5 and 8–10 in a few sentences, the as-built names (`ViewOptions`, `useBlockViewSettings`, `PageViewOptionsContext`, `PageViewArea`, `BlockMenu`'s `openView`) and the tests.
- **design-system.md:**
  - **New row D143**, "View… in line under a page's title": the card's dress and spacing, its place, the states and motion table, focus and Esc. Held by `view-options-in-line.spec.ts` and `view-panel-layout.spec.ts`.
  - **D69 and D134:** add one sentence each: "Revised <date>: on a page's title, its chip and its menu, View… opens in line under the title (D143); a row's keeps the floating panel."
- **[spec.md](../spec.md) §11.16:**
  - The View… bullet: "on the page's title (its button, its chip, its menu and the palette's View… while the title holds the caret) the options open in line under the title, above the list, and stay open while you work in the rows; the button again, Esc or leaving the page closes them. On a row's menu and chip they open in a panel under the row".
  - The chip bullet's "A click opens View…": "A click opens View… (in line under a page's title)".

*Commit:* `feat(views): the page's View options open in line under its title`. End it with your session's attribution line.

**Step 14. Report.** Give the caller:
- both commit hashes;
- every measured number: the alignment offsets, the wash distances, the longest frame on the long page, the motion's durations;
- the e2e run's summary;
- one Inbox line to file: the dead `.property-decoration-multi` and `.property-decoration-suggest` CSS.

The caller ticks the item with `pnpm backlog` (`docs/backlog.md`) and rebuilds the user's Aleph. The executor does neither.

## 4. Verification

**Tests written with the change:**
- `src/components/buttons/Button.test.tsx` (four cases)
- `src/styles/building-blocks.test.ts` (rules 8–11, each shown failing once)
- `src/contexts/PageViewOptions.test.tsx`
- `e2e/pressed-buttons.spec.ts`
- `e2e/view-options-in-line.spec.ts`
- a test in `e2e/view-panel-layout.spec.ts`
- an assertion in `e2e/pdf-annotation.spec.ts`

No item here is a bug, so none needs a test failing before the fix. The new specs fail on today's `main` by construction (no `btn--pressed`, no `.page-view-options`).

**Commands, the project's way** (`docs/testing.md`), in `packages/desktop`. Check the lock first. Pass spec files literally (zsh doesn't split a variable).

| Run | Expect | Takes |
|---|---|---|
| `pnpm typecheck` | no errors | under a minute |
| `pnpm test:guarded src/components/buttons/Button.test.tsx src/styles/building-blocks.test.ts src/styles/corners.test.ts src/contexts/PageViewOptions.test.tsx` | all pass (24 of these passed at HEAD before the change) | seconds |
| `node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release` | `Aleph.app` in your scratchpad, `app.asar` about 116–119 MB; never `release/` (the user's Aleph runs from it) | about 1 min |
| `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/pressed-buttons.spec.ts e2e/view-options-in-line.spec.ts e2e/views.spec.ts e2e/view-panel-layout.spec.ts e2e/view-filter.spec.ts e2e/home-and-library.spec.ts e2e/tags-and-properties.spec.ts e2e/clipping-row.spec.ts e2e/calendar-title-menu.spec.ts e2e/windowed-outline.spec.ts e2e/selection-toolbar.spec.ts e2e/keep-page.spec.ts e2e/pdf-annotation.spec.ts e2e/custom-shortcuts.spec.ts e2e/button-ink.spec.ts e2e/sidebar-sections.spec.ts --workers=1` | all pass | about 5–6 min |

After commit 1, run the same build and the commit-1 subset named in step 5.

Stop each test app by its pid only. The full unit suite and the full e2e suite are not run: this is no roadmap stage, and either needs the user's word.

## 5. Risks and stop conditions

Stop and report, with the numbers, when:
1. **The window's offsets go wrong** (test 10): rows overlap or leave a gap, "Row 400" can't be reached, or the first row lands off its earlier top after a close. Report the readings. Don't add a scroll-margin fix by hand: `RowWindow`'s observer is meant to cover it.
2. **A frame over 50 ms** shows while the card grows or shrinks on the 400-row page. The observer re-renders `RowWindow` each frame of the grow (about 11 frames). Report the frame times; the finding goes to `docs/efficiency-audit.md`.
3. **A pressed toggle's computed fill or ink is not the resolved wash or accent**, because a caller's rule wins. Find the rule. If a fix needs more weight than `.btn.btn--pressed`, or an `!important`, stop.
4. **The View button's pressed box sits off the title's capitals by more than 0.75 px** (−0.17 px measured today). Derive the fix from the title's metrics in `top`'s formula (`--type-title-size` × `--type-title-leading`); if the formula can't hold both title kinds, stop.
5. **A spec outside the new ones fails.** Check it on `main` in a worktree (`docs/testing.md`) before calling it this item's.
6. **The Library filter item lands, or is being built, beside this one.** If `ViewPanel.tsx` or `ViewChip.tsx` conflict beyond keeping both sides (its Filter condition inside `ViewOptions`, its `useFilterCounts` signature in `ViewChip`), stop.
7. **The guard finds a toggle the inventory missed** (rule 8 or 9 fails on a class not in table 14). Report it; don't add it to a list.
8. **An Esc meant for something else closes the options** (the palette, the Settings pane, a picker inside the filter editor), seen in a spec or by reading its handler. Report the case.
9. **The card grows before its contents load** (a jump at the end of the grow in test 11). Report it; the `RevealGate` hold may be missing.
10. **Any string would have to change.** Leave it and report.
11. **The measuring lock appears.** Pause builds and tests until it is gone.

## 6. Open questions

None blocks the work. Each comes with the default the plan builds. The caller lifts them for the user with his decision brief.

1. **The pressed wash is faint on its own.**
   - **What's being decided:** whether toggles keep the formatting toolbar's exact pressed fill, the one the user named.
   - **What it measures:** the fill differs from the page by 0.051 (light) and 0.048 (dark) on the OKLab scale. A fill reads as a change from about 0.07. The icon turning accent is what shows the state clearly; the fill alone barely does.
   - **Scenario:** on a hoisted page called "Errands", the View button pressed reads as a blue icon in a pale halo.
   - **Gains and costs:** keeping it is no work and matches Bold exactly. A stronger fill would need a token change that also moves the formatting toolbar and the PDF button.
   - **Default:** keep it as named. The decision rests on the user's choice of this look.
2. **Where the options open on a page with Properties.**
   - **What's being decided:** whether the options sit right above the rows or right under the title.
   - **What it changes:** on a page with no Properties the two are the same place. They differ only on a page whose Properties table sits under its title.
   - **Scenario:** a recipe page with six Properties. Under this plan the options open under the table, right above the rows. Under the title, they would open above the table, and the rows could be off screen.
   - **Gains and costs:** above the rows keeps the re-sort in view. Under the title keeps the options next to the button that opened them. Moving it later is one line in `Outliner.tsx`.
   - **Default:** above the rows. The user wants to watch the rows re-sort.
3. **The References count also latches.**
   - **What's being decided:** whether the "Appears in 3 other places" count on a row gets the pressed look.
   - **What it does today:** it opens a list in line under its row and stays open until pressed again, as the View button does.
   - **Why it's left:** it is a chip, so this plan keeps its own open look (a grey wash and edge).
   - **Gains and costs:** giving it the pressed look is a small change, best made with the planned Chip component. Leaving it keeps two "open" looks: one on chips, one on buttons.
   - **Default:** leave it until the Chip consolidation.
