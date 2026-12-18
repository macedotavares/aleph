# Plan: the page's View options open in line under its title, and one pressed look for every toggle button

**Status:** revised 2026-12-09 on Opus, for the user's three answers of today. It replaces the plan of 2026-11-24 in [view-options-in-line.md](/Users/migueltavares/Documents/claude/aleph/docs/plans/view-options-in-line.md). The caller files this text over that file. I changed no repo file.

**Backlog:** macedotavares/aleph-backlog#73 (Styling, improvement). The answers:
- 2026-11-24: in line for the page's title alone. The title's View button and the view's chip under the title open it. A row's chip and a row's menu keep the floating panel. While the options are open, the button looks pressed. The same pressed look goes on every other toggle button. Open, the options stay while the user clicks in the rows. View again, Esc or leaving the page closes them.
- 2026-12-09:
  1. The pressed wash is stronger than the formatting toolbar's look today. The toolbar's and the PDF's pressed buttons move to it as well.
  2. On a page with Properties, the options open right under the title, above the Properties.
  3. The References count takes the pressed look now.

**Read at `main` 3ef9c5b1** (FX2's four commits landed during planning and touch none of these files).

**What I ran:**
- `pnpm test:guarded` on these six files: `Button.test.tsx`, `building-blocks.test.ts`, `tokens.test.ts`, `corners.test.ts`, `surface-ratchet.test.ts` and `lib/appearance-color.test.ts`. **6 files, 67 tests, all passed.** The run waited about 5 minutes behind another session's full run.
- A colour sweep in my scratchpad. It ran the app's own `accentColour` and `oklchToRgb` from `src/lib/appearance-color.ts` with `tsx`. It covered every accent hue from 0 to 358 in steps of 2, vividness 0 to 1 in quarters, and chrome depth 0, 0.5 and 1, in both themes. I did not build the app this time. The new spec reads the result from pixels.

**What the sweep measured.** Distances are OKLab. A fill reads from about 0.07. The text selection band reads at about 0.11 in light.

| Fill | On the page (`--surface`), default accent, depth 0 | Worst case over every accent and depth | The accent icon on it (contrast) |
|---|---|---|---|
| Today's `--accent-wash` | 0.052 light, 0.049 dark (the plan of 2026-11-24 read 0.051 and 0.048 from pixels) | 0.028 light at the deepest chrome | 6.15 : 1 light, 5.54 : 1 dark |
| **New `--pressed-wash`**: the accent at 17 % (light) and 18 % (dark), translucent | **0.093 light, 0.099 dark** | **0.071 light, 0.085 dark** | 5.44 : 1 light and 4.59 : 1 dark on the default accent. Over every accent: at least 3.12 : 1 light and 3.45 : 1 dark (the floor is 3 : 1, and the project keeps 3.1) |
| **New `--pressed-wash-hover`**: 22 % light, 24 % dark, with `--accent-hover` ink | 0.120 light, 0.131 dark. That is 0.028 and 0.031 past the resting wash, close to today's hover step of 0.031 | 0.092 light, 0.113 dark | With `--accent-hover` ink: at least 3.61 : 1 light and 4.07 : 1 dark over every accent and depth. With plain `--accent` ink it fell to 2.85 : 1 for 44 of 2,700 vivid warm accents at the deepest chrome, so the hover takes `--accent-hover` |

On the default accent, the resting wash stays at 0.076 or more over the page, the app's ground, the sunken fill and a hover wash, at every depth.

---

## 1. Goal and non-goals

**Goal.**
- **One pressed look.** A toggle button that is on wears the accent's translucent wash, `--pressed-wash`, behind accent ink. Under the pointer it takes `--pressed-wash-hover` with `--accent-hover` ink. It comes from the shared `Button`'s `pressed` prop.
  - These move onto it: the formatting and link toolbars' buttons, the PDF's Thumbnails, the sidebar's Settings, the shortcut recorder and the page's View button.
  - The References count is a chip. Open, it wears the same two tokens.
  - A guard test fails when new code paints a pressed state any other way.
- **In line.** On a page, the View options open in the page's flow, right under the title. They sit after the title's "Made in" line and above the Properties. Everything below moves down with them. Three things open and close them:
  - the title's View button: a hoisted page's title, a section's title (the Notebook, the Library, Tags, Properties) and a Calendar day's title;
  - the view's chip above the list;
  - View… on the title's own menu, and the palette's View… while the title holds the caret.
- **Stays open.** The options stay open while the user clicks in the rows. The View button again, Esc, or leaving the page closes them.

**Non-goals.**
- A row's chip and a row's menu View… keep the floating panel, unchanged.
- What the View options hold, their layout (D134) and what they save stay as they are. The rows move into one component that both containers share.
- The view's chip stays on its own line right above the list, where the user's answer of 2026-10-11 put it.
- Segmented controls, switches, checkboxes, tabs, menu rows, swatches, map pins, disclosures and menu or picker triggers keep their own state looks (inventory, Decision 14).
- No string changes.
- The phone and the website are out of scope.
- No version bump: this is a backlog item, and the version tracks roadmap stages.
- No change to the accent's floors in `lib/appearance-color.ts`. The sweep above shows that the new tokens keep them.

## 2. Decisions already made

1. **The pressed wash is translucent: the accent laid over whatever stands under the button.** It is one `light-dark()` pair, written the way `--selection` and `--mark` are written. *Reason:* the toggles stand on five different grounds: the page, the overlay glass of the floating toolbar, the sidebar's material, the Settings glass and the PDF bar. One translucent declaration keeps the same distance from each of them, and it follows the chrome's depth by construction. An opaque step fell to 0.028 at the deepest chrome.
2. **The values:**
   - `--pressed-wash`: `light-dark(color-mix(in oklab, var(--accent) 17%, transparent), color-mix(in oklab, var(--accent) 18%, transparent))`
   - `--pressed-wash-hover`: the same form at 22 % and 24 %.

   *Reason:* these are the lowest strengths that keep 0.07 or more over every accent and every depth. At those strengths the resting accent icon stays at 3.1 : 1 or more, so the floors in `appearance-color.ts` need no change.
3. **The hover on a pressed button changes both fill and ink:** `--pressed-wash-hover` and `--accent-hover`. *Reason:* with plain accent ink a stronger hover fill dropped some accents under 3 : 1. `--accent-hover` is the links' ink, darker in light and lighter in dark, and it holds 3.61 : 1 or more. A ghost button's hover already darkens its ink the same way.
4. **`--accent-wash` itself is unchanged.** *Reason:* about 19 other rules use it (an open chip, the search marks, the undo mark). The user asked to change the pressed look alone.
5. **The References count stays a chip.** Its open class `.is-active` paints `--pressed-wash`, a transparent edge and `--accent` ink. Its hover paints `--pressed-wash-hover` and `--accent-hover`. Its TSX does not change.
   - *Reason:* it is in `BUTTON_ROLES` as a chip. Making it a `<Button>` would change how it looks at rest, its 20 px box and its column.
   - The one pressed look is held by the two tokens and the guard's rule 11. The `<Chip>` primitive (R6) takes the same tokens when it is built.
6. **The options card sits right under the title** (the user's answer 2):
   - It comes after the title and its "Made in" line, and before `BlockPropertiesSection`, the search node's setup, the chip line and the list.
   - *Reason:* "Made in" is the title's own caption line (`page-made-in`, 2 px under it). Putting the card between the two would separate a caption from its title.
   - On a page with no Properties and no search setup, the card is then directly above the chip line.
7. **Opening when the card's place is above the visible part of the page scrolls the page to its top first, in one frame.**
   - This happens only when the chip opens the options while the title has scrolled out of view.
   - *Reason:* the card would otherwise grow out of sight. The browser's scroll anchoring would keep the chip and rows still, and the click would seem to do nothing.
   - At the top, the breadcrumb bar is the scroll anchor, so the card grows down and pushes the rows, the same as when the button opens it.
   - It is a jump with no travel, because a navigation puts rows in place without travel (motion rule 2).
8. **One state for the page, in a context: `contexts/PageViewOptions.tsx`.**
   - `PageViewOptionsProvider` holds `openFor: string | null`. The options are open when `openFor === pageId`. An effect sets it back to null when `pageId` changes.
   - So a hoist, Back, a crumb or a jump closes the options, and coming back to the page finds them closed. A section switch remounts `Outliner` (it is keyed by root). The side pane's `Outliner` has its own provider.
   - *Reason:* the button (in the title), the chip (above the list) and the card (under the title) sit in different subtrees, and only `Outliner` holds all three. A context is the renderer's state, so rule §2 holds.
9. **The contents become one component with two containers** (rule §10):
   - `ViewOptions`, exported from `ViewPanel.tsx`, holds every row.
   - The floating container stays `ViewPanel`, with its name and props.
   - The in-line container is `PageViewCard`, in `components/outliner/PageLines.tsx` beside the page's other lines.
   - Loading, saving and the Filter's source move to a hook, `hooks/useBlockViewSettings.ts`, that both containers call. *Reason:* one renderer, and rule §2 (`ViewPanel` loses its direct reads of `localDataService`).
10. **The in-line card wears `view-panel view-panel--inline`.** Its dress:
    - an edge of `1px solid var(--rule)`, `--radius-lg`, no fill and `--space-4` padding (the panel's own);
    - as wide as the column, from the column's left edge, as the chip line is;
    - its top sits where the chip line's top sits under the same title (`margin-top` `--space-5`, 0 right after `.hoist-title-wrapper`), and `--space-6` below it.

    *Reason:* the specs and D134's container query find the options by `.view-panel`. The Filter's editor inside is a sunken box. A sunken card would swallow that box, so an edge on the page's own ground keeps the panel's inside exactly as it is. It is in the flow, so it has no shadow. It needs no new token.
11. **The motion is `CollapsibleBody` (`clipAlways`), as it is.** *Reason:* design-system Motion says "A disclosure is a `CollapsibleBody`". It grows once its contents have loaded (`RevealGate`, `useHoldReveal`) and pushes what is below in the flow.
12. **Focus:**
    - A pointer press on the button or the chip leaves focus where it was. Both already `preventDefault` on mousedown, so the caret stays in its row or its title.
    - A key press on either (`click` with `e.detail === 0`) opens the options and focuses their first control once they have loaded: the Library's All/Orphans, or Sort elsewhere.
    - View… from the title's menu or the palette always opens the options and focuses the first control. If they are already open, it only focuses it.
    - Closing while focus is inside the card sends focus to the page's View button, found by `aria-controls`. With no button, the active element is blurred.
    - Tab order follows the DOM: title, View button, Made in, the options' controls, Properties, search setup, chip and its Clear, rows.
    - Nothing makes the window inert.
13. **Esc steps out one level at a time.** While the options are open, a `keydown` listener on `window` (bubble phase) closes them on Escape. It skips a press that is already `defaultPrevented` or `isComposing`. So Esc in a row leaves the row first, Esc in an open popover closes the popover first, and a second Esc closes the options.
14. **The toggle inventory** (every `aria-pressed`, every `aria-expanded`, and every press that flips an open state, by grep in `packages/desktop/src`):

| # | Element | File:line today | Goes onto the pressed look? | Look changes? |
|---|---|---|---|---|
| 1 | Formatting and link toolbars' buttons (Bold, Keep page, …) | `components/FloatingToolbar.tsx:129` | yes, `pressed` | yes: the stronger wash |
| 2 | PDF Thumbnails | `components/PdfViewer.tsx:570` | yes | yes: the stronger wash |
| 3 | Sidebar's Settings | `App.tsx:458–461` | yes | yes: from `--surface-active` and ink to the wash and accent |
| 4 | Shortcut recorder | `components/settings/ShortcutsSection.tsx:154–156` | yes | yes: gains the wash |
| 5 | Page title's View button | `components/PageViewButton.tsx:24–37` | yes | yes: it had no state look |
| 6 | References count | `components/BlockReferenceBadge.tsx:28–33` | yes, by the tokens (a chip, Decision 5) | yes: from a grey wash and edge to the pressed wash |
| 7 | Sidebar's fold toggle | `App.tsx:442–447` | no: a disclosure, its chevron says it | no |
| 8 | Toast action with a menu | `components/ToastLayer.tsx:127–135` | no: a menu trigger | no |
| 9 | Settings' default tag | `components/settings/DefaultTagRow.tsx:77–81` | no: a dropdown | no |
| 10 | Workspace emoji | `components/settings/WorkspaceSettingsSection.tsx:87–91` | no: a picker | no |
| 11 | Crumbs' "…" | `components/Crumbs.tsx:76–81` | no: a menu trigger, a word | no |
| 12 | Code block's language | `components/CodeBlockTools.tsx:56–62` | no: a menu trigger | no |
| 13 | Workspace switcher | `components/WorkspaceMenu.tsx:112–118` | no: a menu trigger | no |
| 14 | Sidebar section heads | `components/SidebarSection.tsx:55–58` | no: a disclosure | no |
| 15 | Graph controls header | `components/graph-view/GraphControls.tsx:26` | no: a disclosure | no |
| 16 | Map search field | `components/map/MapSearch.tsx:149` | no: a combobox | no |
| 17 | Map credit | `components/map/MapCredit.tsx:49` | no: a word that opens a list | no |
| 18 | Required/optional word | `components/BindingRequiredWord.tsx:63` | no: its word changes | no |
| 19 | Tag colour swatches, and "Your own colour" | `components/TagSettingsRows.tsx:112, 123–124` | no: a selection in a set | no |
| 20 | Map pins | `components/map/MapPins.tsx:297` | no: a selection | no |
| 21 | View chip | `components/ViewChip.tsx:80–90` | no: a chip; above a page's list it gains `aria-expanded` | no |
| 22 | Switch, SegmentedControl, TaskCheckbox, tabs | `components/buttons/`, `TaskCheckbox.tsx`, `TabBar.tsx` | out of scope | no |

    `SettingsPane.tsx:77` names `[aria-pressed="true"]` in a selector string for focus. It is no element, and it stays.

15. **No strings change.** The View button keeps `title="View…"` and its `aria-label`s ("View", "View, set"). The menus keep "View…". The References count keeps its labels. *Reason:* `docs/voice-and-words.md` gives the ellipsis to an action that asks something before it acts, which opening the options still is. The pressed look carries the open state.
16. **No gesture joins `audit/gestures.spec.ts`.** *Reason:* opening View… was never in the catalogue, and this item adds no read and no write. The same `getBlockView` and `viewFieldIds` run as today. The cost per frame of the grow on a long list is held by the e2e spec (test 11), with a stop at 50 ms.
17. **Design-system numbers:** **D146** for the pressed look and **D147** for the in-line options. *Reason:* D140 to D143 and D145 are taken, and `docs/plans/fx2-formula-rows.md` claims D144.
18. **The executor works in a worktree of its own** (`docs/testing.md`, Working in a worktree). *Reason:* other sessions work in the shared tree right now. The FX2 session has files staged in the shared index, and a commit there would take them along.
19. **The split of files between the two commits:**
    - Commit 1 touches no file the gates session holds (board note 1383: `Outliner.tsx` and `components/outliner/`) and none FX2 holds (`OutlineItem.tsx`, `useBlockEditor.ts`, `workspace-session.ts`, `packages/shared/src/formula`, the snapshot files).
    - Commit 2 edits four held files: `Outliner.tsx`, `components/outliner/PageLines.tsx`, `HoistTitle.tsx` and `CalendarTitle.tsx`. It waits for the gates session's word.

### States and motion (design-system Motion, rules as numbered there)

**The pressed toggles (commit 1):**

| State | What shows | Motion |
|---|---|---|
| Off | The button's own look | none |
| On (pressed) | `--pressed-wash` behind `--accent` ink; the variant's edge stays | `.btn`'s colour transition, `quick` 120 ms (rule 6) |
| On, under the pointer or held | `--pressed-wash-hover` behind `--accent-hover` ink | `quick` (rule 6) |
| References count, open | The same two states on the chip; its box and column don't move | the chip's own `quick` transition (rule 6) |
| Theme change | The pair resolves in the new theme | as every surface |
| Reduced motion | Unchanged | colour tweens stay at `quick` (rule 7) |

**The in-line options (commit 2):**

| State | What shows | Motion |
|---|---|---|
| Closed | Nothing mounted. The button shows on hover, on focus, or while a view is on (`.is-on`) | none |
| Opening | The card grows from 0 to its height and fades in under the title. What is below is pushed down, frame by frame | `CollapsibleBody`: `tween()` = `base` 180 ms, after the contents load (`RevealGate`, at most 200 ms) (rules 2, 4) |
| Opening, with the card's place above the view | The page jumps to its top, then grows as above | the jump has no travel (rule 2) |
| Open | The card at rest. A setting changes in place; the Show chips re-wrap with no travel (D134). The button is pressed; the chip has `aria-expanded` | the pressed tween, `quick` (rule 6) |
| Closing | The card shrinks to 0 and fades; what is below rises with it | `CollapsibleBody`'s exit at `base`, as every disclosure has it |
| Leaving the page | Gone with the old page | none: the new page is the answer (rule 4); the card is keyed by the page |
| Theme change | Stays open; colours follow the tokens | as every surface |
| Reduced motion | The grow and the fade take `quick` | `tween()` caps at `quick` (rule 7) |

## 3. Ordered steps

Paths are under `packages/desktop` unless they start with `docs/`. Run nothing while `/private/tmp/claude-501/aleph-ea15-measuring.lock` exists; reading and editing are fine meanwhile.

### Step 0. The worktree

- `git worktree add $SCRATCH/wt-view-options -b view-options main`, then `git merge --ff-only main` inside it.
- Run `bash packages/desktop/scripts/worktree-deps.sh` from inside the worktree.
- Every command below runs in the worktree. Before `electron-builder` there, set `npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64"`.
- *Check:* `pnpm test:guarded src/components/buttons/Button.test.tsx src/styles/building-blocks.test.ts` passes in the worktree.

### Commit 1: one pressed look

**Step 1. The tokens.** In [tokens.css](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/styles/tokens.css), right after `--accent-edge` (line 211), add:

```css
  /* A toggle that is on (design-system D146): the accent laid over whatever
     the button stands on, the page, a toolbar's glass or the sidebar's
     material alike, so it reads the same on each: 0.071 OKLab or more from
     its ground at every accent and chrome depth, the accent's icon 3.1:1 or
     more on it. Under the pointer a step stronger, with `--accent-hover` ink. */
  --pressed-wash: light-dark(color-mix(in oklab, var(--accent) 17%, transparent), color-mix(in oklab, var(--accent) 18%, transparent));
  --pressed-wash-hover: light-dark(color-mix(in oklab, var(--accent) 22%, transparent), color-mix(in oklab, var(--accent) 24%, transparent));
```

Write them in the `:root` block alone, never in a dark block.

*Check:* `pnpm test:guarded src/styles/tokens.test.ts` passes.

**Step 2. The prop.** In [Button.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/buttons/Button.tsx):

- Add to `ButtonProps`:
  ```ts
  /** A toggle's state (D146): true draws it pressed, the accent on its wash. It sets aria-pressed, unless the caller passes aria-expanded (a toggle that shows a panel says so by that alone). Left out on a button that is no toggle. */
  pressed?: boolean | undefined
  ```
- Destructure `pressed`. Add `pressed === true && 'btn--pressed'` to `join(...)` after `round && 'btn--round'`.
- Pass `aria-pressed={pressed === undefined || rest['aria-expanded'] !== undefined ? undefined : pressed}` before `{...rest}`.
- Add one sentence to the header comment: one pressed look reaches every toggle through `pressed`.

In [Button.test.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/buttons/Button.test.tsx), add four cases:
- `pressed` gives class `btn btn--pressed` and `aria-pressed="true"`;
- `pressed={false}` gives class `btn` and `aria-pressed="false"`;
- no `pressed` gives no `aria-pressed`;
- `pressed` with `aria-expanded={true}` gives the class, `aria-expanded="true"` and no `aria-pressed`.

*Check:* `pnpm test:guarded src/components/buttons/Button.test.tsx` passes (the file's cases plus four).

**Step 3. The look.**

In [primitives.css](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/styles/primitives.css), right after the `.btn--text:active:not(:disabled)` block (line 180–182), add:

```css
/* Pressed (pressed, D146): a toggle that is on, Bold over bold text, a pane
   or the View options shown. The accent on its translucent wash; the
   variant's edge stays. Two classes, and four with the states, so a caller's
   ink rule, which loads earlier, and `.btn:active` can't undo it. */
.btn.btn--pressed {
  background: var(--pressed-wash);
  color: var(--accent);
}

.btn.btn--pressed:hover:not(:disabled),
.btn.btn--pressed:active:not(:disabled) {
  background: var(--pressed-wash-hover);
  color: var(--accent-hover);
}
```

Then:
- Delete `.btn.shortcut-keys[aria-pressed='true'] { color: var(--accent); }` (lines 2390–2392).
- In the "Outline row rhythm" block (lines 962–966), change no rule. Only the comment gains "(open, the pressed look, D146)".

In [outliner.css](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/styles/outliner.css):
- Replace the two `.block-reference-count.is-active` rules (lines 1288–1297) with:
  ```css
  /* Open: the inline references panel under this row shows. The pressed
     look every toggle wears (D146), the edge given up as a ghost button's is. */
  .block-reference-count.is-active {
    background: var(--pressed-wash);
    border-color: transparent;
    color: var(--accent);
  }
  .block-reference-count.is-active:hover {
    background: var(--pressed-wash-hover);
    border-color: transparent;
    color: var(--accent-hover);
  }
  ```
- Delete `.floating-toolbar-btn[aria-pressed='true']` and its `:hover` rule (lines 2095–2103). In the comment above `.floating-toolbar` (lines 2074–2081), replace "is tinted as an open chip is (D40): the accent's ink on its wash" with "wears Button's pressed look (D146)".
- Delete `.sidebar-folded-bar .sidebar-settings.is-open` and its comment (lines 4508–4512).

In [pdf-viewer.css](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/styles/pdf-viewer.css), delete the two `.pdf-viewer-toolbar .pdf-viewer-btn[aria-pressed='true']` rules (lines 54–61).

*Check:* `grep -n "aria-pressed" src/styles/*.css` prints nothing.

**Step 4. The toggles onto it.**
- [FloatingToolbar.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/FloatingToolbar.tsx):129. `aria-pressed={pressed}` becomes `pressed={pressed}`.
- [PdfViewer.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PdfViewer.tsx):570. `aria-pressed={rail}` becomes `pressed={rail}`.
- [App.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/App.tsx):458–461:
  - `className` becomes the literal `"titlebar-btn sidebar-settings"`;
  - `aria-pressed={settingsOpen}` becomes `pressed={settingsOpen}`.
- [ShortcutsSection.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/settings/ShortcutsSection.tsx):156. `aria-pressed={recording}` becomes `pressed={recording}`.
- [PageViewButton.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PageViewButton.tsx): add `pressed={open}` after `aria-expanded={open}`. Its floating panel stays until commit 2.
- `BlockReferenceBadge.tsx`: no change.

In [building-blocks.test.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/styles/building-blocks.test.ts), remove these five entries from `ALLOWED_BUTTON_CSS` (lines 70–84):
- the two `outliner.css: .floating-toolbar-btn[aria-pressed='true']…`;
- `outliner.css: .sidebar-folded-bar .sidebar-settings.is-open`;
- the two `pdf-viewer.css: .pdf-viewer-toolbar .pdf-viewer-btn[aria-pressed='true']…`.

Eight entries remain. In the list's comment, drop "a pressed or open state's tint".

*Check:* `pnpm typecheck` reports no errors. `pnpm test:guarded src/styles/building-blocks.test.ts` passes. Its dead-entry test proves the five rules are gone.

**Step 5. The guard.** In building-blocks.test.ts:
- Add rules 8 to 11 to the header comment.
- Add `describe('a toggle is drawn by the pressed look', …)`. It reuses the file's helpers (`sources`, `tagsOf`, `attributesAt`, `classTokens`, `literal`, `cssRules`).

The rules:
- **Rule 8, "no aria-pressed by hand":**
  - Scan every source outside `components/buttons/`, every tag, the way `emptyClasses` walks them (`/<([A-Za-z][\w.]*)(?=[\s/])/g`, then `attributesAt`).
  - A tag whose attributes match `/(^|\s)aria-pressed=/` fails, unless its `classTokens(attrs, ['className'])` include one of `ARIA_PRESSED_ROLES = new Set(['tag-swatches-item', 'binding-required-word', 'map-pin'])`. Comment the set: a swatch in a set, a word, a map marker.
  - Message: "A toggle's pressed state is `<Button pressed>`. A selection in a set or a word with a look of its own is a role: report it before adding it."
  - Add a dead-entry test for the set.
- **Rule 9, "a Button that shows a panel is pressed while it does":**
  - Every `<Button` tag whose attributes have `aria-expanded=` also has `pressed=`, unless its class tokens include one of `EXPANDS_UNPRESSED`. Each entry gets a comment:
    - `sidebar-fold-toggle`: a disclosure, its chevron says it;
    - `toast-action`: opens a menu the next press closes;
    - `settings-default-tag`: a dropdown;
    - `settings-workspace-emoji`: a picker.
  - Add a dead-entry test.
- **Rule 10, "no stylesheet paints [aria-pressed]":** no rule in any `src/styles/*.css` has a selector containing `[aria-pressed`. The allow-list is empty.
- **Rule 11, "the pressed washes are painted in named places":**
  - Every rule (from `cssRules(STYLES, (f) => f !== 'tokens.css')`) whose body holds `var(--pressed-wash` is named, as `${file}: ${selector}`, in:
    ```
    PRESSED_PAINTERS = new Set([
      'primitives.css: .btn.btn--pressed',
      'primitives.css: .btn.btn--pressed:hover:not(:disabled), .btn.btn--pressed:active:not(:disabled)',
      'outliner.css: .block-reference-count.is-active',
      'outliner.css: .block-reference-count.is-active:hover',
    ])
    ```
    Comment: the Button's two states, and the References count, a chip, until `<Chip>` takes them. Copy each selector string exactly as `cssRules` prints it: read one failing run's output first.
  - Each named rule declares `color: var(--accent)`, or `var(--accent-hover)` on the hover rules.
  - Add a dead-entry test.

Show each rule failing once on a scratch violation, then revert it:
- rule 8: `aria-pressed={pressed}` added back on FloatingToolbar's Button;
- rule 9: `pressed={open}` removed from PageViewButton;
- rule 10: `.x[aria-pressed='true'] { color: red; }` added to outliner.css;
- rule 11: `background: var(--pressed-wash);` added to `.view-chip` in outliner.css.

*Check:* `pnpm test:guarded src/styles/building-blocks.test.ts src/components/buttons/Button.test.tsx` passes, and each scratch violation fails with its message.

**Step 6. The pixel spec.** Create [pressed-buttons.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/pressed-buttons.spec.ts).

*Helpers and fixture:*
- Use `launchWith`, `gotoSection`, `rows.ts`, `madeAt` and `drawer` from `test-support/org-headings.ts`, and from [ink.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/ink.ts) `mainColour`, `colourDistance`, `inkIn` and `textInk`. Quit with `quitApp(app)`.
- Invented text only. The fixture: Notebook holds a page "Errands" with three rows. A node "Shared idea" is placed twice outside the Library, so its rows show a References count of 1. A row "Plain words to make bold" is in it as well.

*A resolved colour* is read the way `settings-appearance.spec.ts`'s `resolved` reads one. A probe `div` gets `style.backgroundColor = 'var(--pressed-wash)'` (or `style.color = 'var(--accent)'`), is appended to `document.body`, is read with `getComputedStyle`, and is removed. Compare resolved values. Never read `getPropertyValue`.

*For each toggle,* in each theme (set `data-theme` to `light`, then `dark`, then wait 500 ms):
1. Move the pointer to (5, 5). Read `mainColour` over the button's box inset by 3 px: that is the ground with the toggle off.
2. Turn it on. Move the pointer to (5, 5) and wait 300 ms.
3. `getComputedStyle(el).backgroundColor` equals the resolved `--pressed-wash`, and `.color` equals the resolved `--accent`.
4. `mainColour` over the same inset box: `colourDistance` from step 1's ground is **0.07 or more**. Log the number.
5. Hover the button and wait 300 ms. The background equals the resolved `--pressed-wash-hover`, and the colour equals the resolved `--accent-hover`.
6. The glyph's ink (`inkIn` over the svg's box ± 1 px; for the recorder, `textInk` of the "T" of "Type the keys…"; for the References count, `textInk` of its digit) has its centre within 0.75 px of the box's centre on both axes.
7. Turn it off. The background no longer equals the wash.

*The toggles:*
- **Bold:** select the row's text by mouse as `selection-toolbar.spec.ts` does, then press Bold.
- **The sidebar's Settings.**
- **The shortcut recorder:** reach it as `custom-shortcuts.spec.ts` does.
- **The References count:**
  - Its box is equal before and after opening, within 0.01 px.
  - Its ground in step 1 is read with the row unhovered.
- **The page's View button:**
  - Test it on Errands hoisted and on the Notebook's section title. In commit 1 the floating panel opens. Close it with Escape at the end.
  - Also check that the pressed button's box centre is within 0.75 px of the ink centre of the title's first capital, in both themes. The plan of 2026-11-24 measured −0.17 px.

In [pdf-annotation.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/pdf-annotation.spec.ts), right after the first Thumbnails click (line 118), assert that the button's computed `backgroundColor` equals the resolved `--pressed-wash`.

*Check:* make the scratch build, then run `pressed-buttons`, `selection-toolbar`, `keep-page`, `pdf-annotation`, `custom-shortcuts`, `home-and-library`, `button-ink`, `tabs-and-windows`, `field-reference-count` and `chrome-and-row-metrics`. All pass (commands in section 4).

**Step 7. Docs for commit 1.** In [design-system.md](/Users/migueltavares/Documents/claude/aleph/docs/design-system.md):
- **Colors table** (after `--field-fill-focus`): add `--pressed-wash` ("the accent at 17 % (light), 18 % (dark), over the ground | a toggle that is on (D146); translucent, so it reads on any ground") and `--pressed-wash-hover` (22 %, 24 %).
- **`<Button>` section** (lines 655–663): add `pressed`.
- **New row D146**, "One pressed look", placed after D145. It gives:
  - the two tokens with the measured numbers from this plan's header;
  - the hover's `--accent-hover` ink;
  - the six toggles, saying which looks changed;
  - the References count by the tokens;
  - the left-outs by reason (Decision 14, condensed);
  - the motion, a `quick` tween;
  - that it is held by `pressed-buttons.spec.ts` and building-blocks rules 8–11.
- **Duplicates inventory** (line 899): `ALLOWED_BUTTON_CSS` 13 → 8. Name the eight.
- **Hygiene 6:** add "a toggle that is on is `Button`'s `pressed`".

*Commit (in the worktree):*
- Title: `feat(styling): one pressed look for every toggle button, stronger, the References count's too (backlog #73, part 1)`.
- The body lists what the user sees change: the toolbar's and the PDF's stronger wash, Settings, the key recorder, the View button and the References count. It gives the two tokens with their measured distances.
- End with the session's attribution line.
- The commit hook runs the style tests, lint, knip, jscpd and the ratchet. Never skip them.

### Gate before commit 2

Commit 2 edits four files the gates session holds: `src/components/Outliner.tsx`, `src/components/outliner/PageLines.tsx`, `src/components/outliner/HoistTitle.tsx` and `src/components/outliner/CalendarTitle.tsx`.
- **Go on** only if the caller's brief says the gates session has released them (board note 1383 or a message).
- **Otherwise stop here** and report commit 1, with its hash and its measured numbers.

When going on, first run `git merge --ff-only main` in the worktree so the held files are at their latest.

### Commit 2: the View options in line

**Step 8. The loading hook.** Create [useBlockViewSettings.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/hooks/useBlockViewSettings.ts):

`useBlockViewSettings(blockId)` returns
```ts
{ view: BlockView | null; applicable: ReadonlySet<string> | null; save: (next: BlockView) => Promise<void>; filterSource: QuerySource }
```

- Move `ViewPanel`'s `useEffect` here unchanged: the reads of `getBlockView` and `viewFieldIds`, again on the topic versions `block:`, `children:` and `search:`.
- Move `save` here unchanged (`setView`, `setBlockView`, `bump`).
- Move the `filterSource` ref here and return `.current`.
- Before writing it, run `pnpm find-similar view settings load save` from the repo root. Stop if a hook that loads a block's view already exists.

*Check:* `pnpm typecheck` passes.

**Step 9. One renderer, two containers.** In [ViewPanel.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/ViewPanel.tsx):
- Export `ViewOptions({ blockId, view, applicable, save, filterSource })`. It holds everything from `useId` through the `.view-panel-body` group (lines 77–264 today): the definitions, the field names, `libraryFilter`, `useBlock`, every row and `ShownField`. It no longer loads anything.
- `ViewPanel` keeps its props. It calls `useDismiss`, `useBlockViewSettings` and `inOutlineArea`. It returns null until `view` and `applicable` are loaded, then `<PortaledAutocomplete className="view-panel" …><ViewOptions …/></PortaledAutocomplete>`.
- Split the header comment: the rows' description goes over `ViewOptions`, and the floating sentences ("Kept to the outline area…", "It pops from its chip…") go over `ViewPanel`.
- Remove the imports left unused. `localDataService` should leave this file.

*Check:* `pnpm typecheck` passes.

**Step 10. The state.** Create [PageViewOptions.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/contexts/PageViewOptions.tsx). It imports nothing from `components/`, by the folder's README.

- It exports `PageViewOptionsProvider({ pageId, children })` and `usePageViewOptions()`. The hook throws "the page's View options are read inside a page" outside the provider.
- The value, memoised: `{ open, regionId, regionRef, toggle(byKey: boolean), show(), close(), takeFocus() }`.
  - `openFor` is state; `open = openFor === pageId`. Add `useEffect(() => { setOpenFor(null); wantFocus.current = false }, [pageId])`.
  - `regionId` comes from `useId()`, and `regionRef` from `useRef<HTMLDivElement>(null)`.
  - `toggle(byKey)`: when open, `close()`. Otherwise set `wantFocus.current = byKey` and `setOpenFor(pageId)`.
  - `show()`: set `wantFocus.current = true`. When open, call `takeFocus()`; otherwise `setOpenFor(pageId)`.
  - `takeFocus()`: when `wantFocus.current` is set, clear it and focus `regionRef.current?.querySelector<HTMLElement>('select, button:not([tabindex="-1"]), input:not([tabindex="-1"])')` with `{ preventScroll: true }`.
  - `close()`:
    - When `document.activeElement` is inside `regionRef.current`, focus ``document.querySelector<HTMLElement>(`.page-view-button[aria-controls="${CSS.escape(regionId)}"]`)`` with `{ preventScroll: true }`. If there is none, call `(document.activeElement as HTMLElement).blur()`.
    - Then `setOpenFor(null)`.
  - While `open`: `window.addEventListener('keydown', onKey)` in the bubble phase. `onKey` returns unless `e.key === 'Escape' && !e.isComposing && !e.defaultPrevented`; then it calls `e.preventDefault()` and `close()`. Clean it up on close.

Create `src/contexts/PageViewOptions.test.tsx` (testing-library, as `Button.test.tsx`). Its consumer renders a `.page-view-button` with `aria-controls={regionId}` and a region (`ref={regionRef}`) holding a `<select>`. The cases:
- toggle opens and closes;
- a new `pageId` closes;
- coming back to the first `pageId` finds it closed;
- an Escape `keydown` with `defaultPrevented` leaves it open, and a plain one closes it;
- `toggle(true)` then `takeFocus()` focuses the select;
- closing with the select focused focuses the button;
- `show()` while open focuses the select;
- `usePageViewOptions()` outside the provider throws.

*Check:* `pnpm test:guarded src/contexts/PageViewOptions.test.tsx` passes.

**Step 11. The card and the chip line** (held file `components/outliner/PageLines.tsx`).

Add `PageViewCard({ blockId })`:
- `const options = usePageViewOptions()`.
- It renders `<CollapsibleBody open={options.open} className="page-view-options" clipAlways><PageViewCardBody blockId={blockId} /></CollapsibleBody>`.

`PageViewCardBody`:
- `const s = useBlockViewSettings(blockId)` and `const loading = s.view === null || s.applicable === null`.
- `useHoldReveal(loading)` from `contexts/RevealGate.js`.
- `useLayoutEffect` on `[loading]` (Decision 7). When not loading:
  - read `const card = options.regionRef.current` and `const scroller = card?.closest('.app-main')`;
  - if `card.getBoundingClientRect().top < scroller.getBoundingClientRect().top`, set `scroller.scrollTop = 0`.
- `useEffect(() => { if (!loading) options.takeFocus() }, [loading])`.
- It renders `<div ref={options.regionRef} id={options.regionId} className="view-panel view-panel--inline">`, holding `<ViewOptions …/>` once loaded.

Comment over `PageViewCard`: the item, the user's answers (2026-11-24 and 2026-12-09, answer 2), and the states table's sentence.

In `PageViewLine`:
- add `const options = usePageViewOptions()`;
- pass `onToggle={options.toggle} expanded={options.open} controls={options.regionId}` to `ViewChip`;
- its comment gains "a click opens or closes the page's View options under the title".

*Check:* `pnpm typecheck` passes.

**Step 12. The wiring.**

- **PageViewButton.tsx:**
  - Drop `useRef`, `useState` and the `ViewPanel` render.
  - Add `const options = usePageViewOptions()`.
  - Pass:
    - `aria-expanded={options.open}`
    - `aria-controls={options.regionId}`
    - `pressed={options.open}`
    - `onClick={(e) => { options.toggle(e.detail === 0) }}`
  - Keep `onMouseDown` with its preventDefault, `title` and the `aria-label`s.
  - Rewrite its comment: the button toggles the options in line under the title.
- **[ViewChip.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/ViewChip.tsx):**
  - Add the optional props:
    - `onToggle?: ((byKey: boolean) => void) | undefined`, with the comment "a page's chip: the press opens or closes the page's options in line; a row's chip leaves it out and opens the floating View…";
    - `expanded?: boolean | undefined`;
    - `controls?: string | undefined`.
  - On the chip's `<button>`:
    - `aria-expanded={onToggle ? expanded : undefined}`;
    - `aria-controls={onToggle ? controls : undefined}`;
    - `onClick={(e) => { if (onToggle) onToggle(e.detail === 0); else setOpen((o) => !o) }}`.
  - Render `ViewPanel` only when `open && onToggle === undefined`.
- **[BlockMenu.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/BlockMenu.tsx):**
  - Add the prop `openView?: (() => void) | undefined`, with the comment "a page title's menu: View… opens the page's options in line".
  - Line 188 becomes `onView: batch || listView !== true ? undefined : (openView ?? (() => { setViewAnchor(anchorRef.current) })),`.
- **HoistTitle.tsx** (held): add `const viewOptions = usePageViewOptions()`. Pass `openView={takesView ? viewOptions.show : undefined}` to its `BlockMenu` (line 471).
- **CalendarTitle.tsx** (held): the same, with `openView={isDay ? viewOptions.show : undefined}` on its `BlockMenu` (line 129).
- **Outliner.tsx** (held):
  - Add `const pageTakesView = Boolean(title) || (showCalendarTitle ? calendarDepth === 3 : showHoistTitle)`. The `PageViewLine` condition (line 134) uses it.
  - Inside `LibraryFilterContext.Provider`, wrap `<OutlinerShell>…</OutlinerShell>` in `<PageViewOptionsProvider pageId={hoistedBlockId}>`.
  - Right after `{showHoistTitle && <MadeInLine blockId={hoistedBlockId} />}` (line 119), insert `{pageTakesView && <PageViewCard key={hoistedBlockId} blockId={hoistedBlockId} />}` with the comment `{/* The page's View options, in line under its title and above its Properties (the answer of 2026-12-09). */}`.

*Check:* `pnpm typecheck` passes. `pnpm test:guarded src/styles/building-blocks.test.ts` still passes: rule 9 sees `pressed` on PageViewButton.

**Step 13. The CSS.** In outliner.css, after `.view-panel-footer` (about line 6895), add:

```css
/* View… in line under a page's title (D147): an edge on the page's own
   ground, as wide as the column, where the chip line would start under the
   same title, so its Filter editor keeps the sunken box it has in the
   floating panel. Its margins sit inside the disclosure's clip
   (`clipAlways`), so they grow with it. */
.view-panel.view-panel--inline {
  z-index: auto;
  width: auto;
  max-width: none;
  margin: var(--space-5) 0 var(--space-6);
  border: 1px solid var(--rule);
  border-radius: var(--radius-lg);
}

/* Right under a hoisted title, which keeps its 12px inside its wrapper. */
.hoist-title-wrapper + .page-view-options > .view-panel--inline {
  margin-top: 0;
}
```

In the `.page-view-button` comment (line 6556), say that it is pressed while the options are open.

*Check:* `pnpm test:guarded src/styles` passes. It holds building-blocks, corners and the surface ratchet: the card has no shadow, so it is no new floating surface.

**Step 14. The specs.**

Create [view-options-in-line.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/view-options-in-line.spec.ts).

*Fixture* (invented text, drawers from `test-support/org-headings.ts`, the form `view-panel-layout.spec.ts` uses):
- Notebook holds:
  - a page "Errands" with rows "Post a parcel", "Buy stamps" and "Call the plumber";
  - a page "Soup" with values for three number or text fields (tempo, serves, origin, defined under Properties as that spec defines tempo), `:SORT: text`, and 60 rows "Step 1" to "Step 60";
  - a page "A long list" with 400 rows "Row 1" to "Row 400".
- Locators are scoped to `.page-view-options .view-panel` for the card, or to `.overlay-surface.view-panel` for the floating panel.
- The Notebook opens on the page last walked to: press `Meta+Shift+.` until `.hoist-title` is gone.

*Tests:*

1. **The View button opens the options in line, pressed, and closes them.**
   - Hoist Errands and hover its title. Click `.page-view-button`.
   - The card is visible, and `.overlay-surface.view-panel` has count 0.
   - The card's top is at or below the title wrapper's bottom. The first row's top is at or below the card's bottom.
   - The button has `aria-expanded="true"`, the class `btn--pressed`, and `aria-controls` equal to the card's `id`.
   - Click again: the card's count is 0, and the button loses `btn--pressed`.
2. **On a page with Properties, the options open under the title, above the Properties.**
   - Hoist Soup and open the options with the button.
   - In document order and by top: title wrapper, then card, then `.block-properties` section, then chip line, then the first row. Read the Properties section's class from `BlockPropertiesSection` before writing the locator.
3. **The card stands where the chip line stands under the same title.**
   - On Errands with Sort › Text set and the options closed, record the chip line's top.
   - Open the options. The card's top equals that number within 0.5 px, in both themes.
4. **They stay open while rows are clicked, and the rows re-sort under them.**
   - Open them on Errands and choose Sort › Text.
   - Click into "Call the plumber", then into "Post a parcel". The card is still visible.
   - The rows read "Buy stamps", "Call the plumber", "Post a parcel".
5. **Esc leaves a row first, and the next Esc closes the options.**
   - With the caret in a row and the options open, press Escape. The row's editor is no longer `document.activeElement`, and the card is still open.
   - Press Escape again: the card closes.
   - Then `button.focus()` and press Enter: `select[aria-label="Sort by"]` is focused. Escape closes the card, and the button is focused.
6. **The chip opens the same options, and brings them into view.**
   - On Soup, click `.hoist-title-view .view-chip`: the card opens, the chip has `aria-expanded="true"`, the button is pressed. Click the chip again: the card closes.
   - Then scroll `.app-main` until the title wrapper's bottom is above the scroller's top and the chip is in view, and click the chip.
   - `.app-main`'s `scrollTop` is 0 within 400 ms, and the card's top is inside the scroller's visible box.
7. **Leaving the page closes them, with no exit.**
   - Open them, press `ControlOrMeta+[`. Once the Notebook's title shows, `.page-view-options` has count 0 within 100 ms.
   - Hoist Errands again: they are closed.
   - Open them, then hoist into a row by its bullet: the same holds.
8. **A row's chip and menu keep the floating panel.**
   - On the Notebook, Errands' row chip (`.row-view .view-chip`, with the row opened first) gives `.overlay-surface.view-panel`, and Esc closes it.
   - The row's right-click View… gives the same.
   - `.page-view-options` has count 0 throughout.
9. **The title's menu View… opens them and focuses the first control.**
   - Right-click `.hoist-title`, choose "View…". The card is open, and `select[aria-label="Sort by"]` is focused.
   - On a Calendar day's title, right-click and choose "View…": the card is open under the day's title.
10. **Sections.**
    - On the Notebook, the section title's button opens the card.
    - On the Library, choosing Orphans shows the chip "Orphans" while the card stays open.
    - Escape closes it.
11. **Motion, and a long page.**
    - Start a `page.evaluate` that records, on every `requestAnimationFrame` for 600 ms, the card wrapper's height and the top of the first row. Don't await it; click the button; then await it.
    - The heights never fall. From the first frame above 0 they reach their final value within 260 ms. At every frame, the first row's top minus the wrapper's bottom stays constant within 1 px.
    - Closing: the heights never rise, down to 0.
    - Under `page.emulateMedia({ reducedMotion: 'reduce' })` the grow ends within 180 ms.
    - On "A long list", log the longest gap between frames. None may exceed 50 ms.
12. **A windowed page keeps its offsets.**
    - Hoist "A long list" and open the card. The mounted top-level rows are contiguous: each top is at or below the previous bottom − 0.5 px and at most 2 px below it.
    - Set `.app-main`'s `scrollTop` to its `scrollHeight` and wait 400 ms. "Row 400" is visible, and its bottom is at or above the scroller's bottom.
    - Press Escape with nothing focused: the card closes. "Row 400" is still visible, and the rows are still contiguous.
    - Scroll to the top: the first row's top equals the top read before opening, within 0.5 px.
13. **The rows return to their place after the card closes.**
    - On Errands, record the three rows' tops.
    - Open the card and wait 400 ms: each row moved down by the same amount ± 1 px.
    - Close it and wait 400 ms: each top equals its first reading within 0.5 px.
14. **A theme change while open keeps the card open and the button pressed.**

In [view-panel-layout.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/view-panel-layout.spec.ts):
- Add one test: hoist Recipes, open its options with the title's button, and run `check(page, ['Sort', 'Group', 'Show', 'Completed'], 'inline-<theme>')` in both themes.
- Its `read` finds `.view-panel`, which only the card wears in that test.

The existing specs that open the page's options (`views`, `view-filter`, `home-and-library`, `tags-and-properties`, `clipping-row`, `calendar-title-menu`) find them by `.view-panel` and close them with Escape or the button. That still holds, so leave them as they are.

*Check:* section 4's e2e run.

**Step 15. Docs for commit 2.**
- **[views.md](/Users/migueltavares/Documents/claude/aleph/docs/plans/views.md):** add a dated section, "The View options in line under a page's title (2026-12-09)". It gives:
  - the user's answers of 2026-11-24 and 2026-12-09;
  - Decisions 6 to 13 in a few sentences;
  - the as-built names (`ViewOptions`, `useBlockViewSettings`, `PageViewOptionsProvider`, `PageViewCard`, `BlockMenu`'s `openView`);
  - the tests.
- **design-system.md:**
  - **New row D147**, "View… in line under a page's title": the card's dress and place, the states and motion table, focus and Esc, held by `view-options-in-line.spec.ts` and `view-panel-layout.spec.ts`.
  - **D69 and D134:** add one sentence each: "Revised 2026-12-09: on a page's title, its chip and its menu, View… opens in line under the title (D147); a row's keeps the floating panel."
- **[spec.md](/Users/migueltavares/Documents/claude/aleph/docs/spec.md):**
  - Line 3816, the View… bullet: on a page's title (its button, the chip above its list, its menu, and the palette's View… while the title holds the caret), the options open in line under the title, above its Properties. They stay open while you work in the rows, and the button again, Esc or leaving the page closes them. A row's menu and chip open them in a panel under the row.
  - Line 3876: "A click opens View… (on a page, in line under its title)".

*Commit (in the worktree):*
- Title: `feat(views): the page's View options open in line under its title`.
- The body names the four held files it edits, with the gates session's word.
- It ends with `Closes macedotavares/aleph-backlog#73` and the session's attribution line.

**Step 16. Report to the caller.** Give:
- both commit hashes and the worktree branch;
- every measured number from the specs: each toggle's wash distance in both themes, the alignment offsets, the motion's durations, the longest frame on the long page and the chip's scroll;
- each e2e run's summary.

The caller cherry-picks onto main, removes the worktree, pushes, posts the issue's `Status:` comment, closes note 1485 and rebuilds the user's Aleph. The executor does none of those.

## 4. Verification

**Tests written with the change:**
- `src/components/buttons/Button.test.tsx`: four cases.
- `src/styles/building-blocks.test.ts`: rules 8–11 with their dead-entry tests, each shown failing once.
- `src/contexts/PageViewOptions.test.tsx`: eight cases.
- `e2e/pressed-buttons.spec.ts`: six toggles, both themes, from pixels.
- `e2e/view-options-in-line.spec.ts`: 14 tests.
- One test in `e2e/view-panel-layout.spec.ts`, and one assertion in `e2e/pdf-annotation.spec.ts`.

No part of this item is a bug, so no test has to fail before the fix. The new specs fail on today's main by construction: no `btn--pressed`, no `--pressed-wash`, no `.page-view-options`.

**Commands, the project's way** (`docs/testing.md`). Run them in `packages/desktop` of the worktree and check the measuring lock first. Name spec files literally, since zsh doesn't split a variable.

| Run | Expect | Takes |
|---|---|---|
| `pnpm typecheck` | no errors | under a minute |
| `pnpm test:guarded src/components/buttons/Button.test.tsx src/styles src/contexts/PageViewOptions.test.tsx src/lib/appearance-color.test.ts` | all pass (at HEAD before the change, six of these files held 67 tests, all passing) | seconds, plus any wait behind another session's guarded run (5 minutes today) |
| `npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64" node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release` | `Aleph.app` in the scratchpad, `app.asar` about 116–119 MB (38 MB means the dependencies were left out: stop). Never `release/` | about 1 min |
| After commit 1: `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/pressed-buttons.spec.ts e2e/selection-toolbar.spec.ts e2e/keep-page.spec.ts e2e/pdf-annotation.spec.ts e2e/custom-shortcuts.spec.ts e2e/home-and-library.spec.ts e2e/button-ink.spec.ts e2e/tabs-and-windows.spec.ts e2e/field-reference-count.spec.ts e2e/chrome-and-row-metrics.spec.ts --workers=1` | all pass | about 3–4 min |
| After commit 2, a new build, then: `env -u ELECTRON_RUN_AS_NODE E2E_APP=… node_modules/.bin/playwright test e2e/pressed-buttons.spec.ts e2e/view-options-in-line.spec.ts e2e/views.spec.ts e2e/view-panel-layout.spec.ts e2e/view-filter.spec.ts e2e/home-and-library.spec.ts e2e/tags-and-properties.spec.ts e2e/clipping-row.spec.ts e2e/calendar-title-menu.spec.ts e2e/windowed-outline.spec.ts e2e/row-menu-groups.spec.ts e2e/library-home.spec.ts e2e/split-view.spec.ts --workers=1` | all pass | about 5–6 min |

- The commit hook runs eslint, prettier, the typecheck, knip, depcruise, jscpd, the style tests, the READMEs, the repo map, gitleaks and the ratchet on each commit. All must pass.
- Stop each test app by its pid only.
- The full unit suite and the full e2e suite do not run: this is no roadmap stage, and each needs the user's word.

## 5. Risks and stop conditions

Stop and report, with the numbers, when:
1. **A pressed toggle's computed fill or ink is not the resolved token**, because a caller's rule wins. Find the rule. If the fix needs more weight than `.btn.btn--pressed` or an `!important`, stop.
2. **A wash reads under 0.07 from its ground in the pixel spec** on any toggle, in either theme. Glass over a dark backdrop is the likely place. Report the toggle, the theme and both colours. Don't change the percentages by hand.
3. **A glyph or the View button sits more than 0.75 px off.** Derive the fix from the metrics in the `top` formula (`--type-title-size` × `--type-title-leading`). If one formula can't hold both kinds of title, stop.
4. **The commit hook refuses a commit:** a lint rule a file didn't have, a knip finding, a clone, or a ratchet rise. Fix the code. Never edit a gate's file or its lists, never use `--no-verify`, and never make a `ratchet:` commit. If the code can't be fixed, stop.
5. **The gates session hasn't released the four held files.** Stop after commit 1.
6. **The window's offsets go wrong** (test 12): rows overlap or leave a gap, "Row 400" can't be reached, or the first row lands off its earlier top after a close. `RowWindow`'s ResizeObserver on `.app-main-inner` is meant to cover this, so add no scroll fix by hand.
7. **A frame over 50 ms** while the card grows or shrinks on the 400-row page. Report the frame times. The finding goes to `docs/efficiency-audit.md` by the caller.
8. **The chip's scroll doesn't bring the card into view** (test 6), or it moves the page when the title was already in view. Report the readings.
9. **The card grows before its contents load**, seen as a jump at the end of the grow in test 11.
10. **An Esc meant for something else closes the options** (the palette, the Settings pane, a picker in the Filter editor), seen in a spec or by reading its handler.
11. **The guard finds a toggle the inventory missed**: rule 8 or 9 fails on a class that isn't in Decision 14. Report it, and don't add it to a list.
12. **A spec outside the new ones fails.** Run it on main in a worktree first (`docs/testing.md`). If it fails only with the change, and it asserted the old floating panel on a page's title (an outside click closing it, or `.overlay-surface`), change the assertion to the new behaviour (Esc or the button) and name it in the commit. Any other failure: stop.
13. **Any string would have to change.** Leave it and report.
14. **A file this plan edits shows uncommitted edits by another session** in the shared tree when the caller cherry-picks. That is the caller's to settle. The executor reports it.
15. **The measuring lock appears.** Pause builds and tests until it is gone.

## 6. Open questions

1. **The chip stays above the list, and the card opens above the Properties.**
   - *What's being decided:* whether the view's chip line keeps its place right above the list, or moves up with the card.
   - *What changes:* on a page with no Properties and no search setup (most pages), the two places are the same: the card is right above the chip. On a page with a Properties table, the card opens under the title and the chip stays under the table, so the two stand apart.
   - *Scenario:* a page "Soup" with three Properties and a sort on. The user scrolls down to the steps and clicks the chip. The page jumps to its top, and the card grows under the title, about 120 px above the chip (three property rows).
   - *Cost:* keeping the chip where it is costs nothing and keeps the answer of 2026-10-11. Moving the chip under the title too is one line in `Outliner.tsx` plus its spacing rule. It would undo that answer, which moved the chip off the title because it read as part of the Properties and met the title's tags.
   - *Default:* the plan builds the chip in its place, with the jump to the top (Decision 7). This does not block the work.
