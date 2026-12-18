# Frontend pass: one component per building block, guarded

Backlog: 01a1fe44-6250 (Styling, Ask first), with 01a1fbe6-4 (search inputs) and 01a1fbed-7 (squircle corners) folded in. Planned 2026-11-21. **Approved by Miguel the same day, with Q1 answered A; part 1 starts once EA15b part 2e's run 2 has reported**, so its probes run on a quiet Mac (his answer).

## Goal and non-goals

**Goal.** Every text field, button, dropdown and empty state in the desktop app is drawn by one component. A test fails when new code draws one by hand. Every search field shares one material, one corner per size and one focus look. Every rounded corner on the Mac and on the phone follows the squircle.

**Non-goals.**
- Chips (D1, audit R6) and menu rows (the `.block-context-menu-item` and `.app-menu-item` pair in the Duplicates inventory) stay CSS for now. Each is a consolidation of its own. The inventory below records them, and part 4 files them as follow-ups.
- Checkboxes and the native `range` slider. One native checkbox (`WebEmbed.tsx:244`) is recorded as a finding.
- Placeholder wording. `docs/plans/copy-rewrite.md` owns every string here; its review with Miguel is in progress. This pass changes no string.
- Motion beyond what each piece names below. The second UI and motion audit (db33ac97) measures motion frame by frame after this pass lands (see Where it meets db33ac97).
- The phone's text fields. SwiftUI draws them; the phone takes part only in the squircle part.

## Decided first (one question for Miguel)

Written to his rule for decisions. Lift it as it stands.

**What's being decided, and why now.** Which fill a text field has when nothing is typed in it. Part 1 sets the material of every field at once, so the answer comes before any code.

**What you see today.** In the dark theme, every form field and picker field is a well, darker than what it sits on: the tag picker's "search or create a tag" in your Tag search screenshot, the date picker's "Type a date", Settings › Workspace's name. The Map's search and Cmd+F are frosted glass, a touch lighter than what is behind them. In the light theme, wells and glass look alike: both are a pale grey a little off white.

**What each option changes.** In the light theme, the options look the same: a field stays a pale grey a little off white. They differ in the dark theme.

| | A. One fill everywhere (recommended) | B. Glass for search fields only |
|---|---|---|
| Dark theme, a search field (Map, Graph, the tag picker, emoji, PDF find) | Lighter than what it sits on | Lighter than what it sits on |
| Dark theme, a form field (date picker, Settings, Other names…, Edit label) | Lighter than what it sits on | Stays a darker well |
| How the fill is made | Ink laid thin over the field's ground, translucent, as macOS fills its fields; on glass it stays glass | Search fields as A. Form fields keep today's opaque sunken grey |
| Fields in one popover | Alike | The date picker's "Type a date" (a well) and the Move to… picker's search (glass) differ side by side |

**One scenario in your workspace.** In the dark theme, you open a task's date on 🔘 Aleph › ✅ Tasks and type "friday" into the picker's field; then you press # on the same row and type into the tag picker. Under A both fields are the same light, translucent pane inside their popovers. Under B the date field is a dark well and the tag field a light pane, one after the other.

**Gains and costs.**
- **A.** For you: one look for every field, in both themes. Dark-theme form fields turn lighter, a change you will notice in Settings and the date picker. For development: one rule and one test for every field. It adds no way to break. The spec in part 1 holds every field to it from the pixels.
- **B.** For you: form fields keep today's dark well; two looks remain in one component. For development: a second rule and a second set of checks. A field moved between the two kinds can take the wrong look, and only the pixel spec would catch it.

**Recommendation: A.** The deciding reason: you asked for "one component in look" and "same background materials as much as possible", and inside a popover a well and a glass pane read as two components.

**Your answer, 2026-11-21: A, one fill everywhere.**

Measured for A from screenshots in the hidden app (OKLab distance; under about 0.07 doesn't read as a change; a screen pixel is the unit of an edge):

| | Light | Dark |
|---|---|---|
| Field at rest against its ground | 0.033–0.036 (today's well 0.039–0.042) | 0.073–0.091 (today's well 0.049–0.053) |
| Focused fill against the fill at rest | 0.036 | 0.028–0.036 (0.101 on the Map) |
| Focused accent edge against the ground | 0.52–0.56 | 0.45–0.49 |
| Focused accent edge against the edge at rest | 0.35–0.47 | 0.34–0.43 |
| Focused accent edge against the focused fill | 0.56 | 0.38 |
| The 1–3 px just outside the field (the glow today) | 0.00 (today 0.08–0.17) | 0.00–0.02 (today 0.10–0.22) |

If he picks B, the deltas are named in part 1, step 2.

## Decisions already made

Each with its reason, so the executor reopens none.

1. **The focus glow comes off every text field.** One focus look: a lighter fill and a 1 px `--accent` edge, with no ring and no glow. *Reason:* Miguel's answer of 2026-11-21. It revises D4 ("sunken at rest, raised on focus, with an accent ring", 2026-09-11).
2. **The fill (Q1: A, your answer of 2026-11-21).** `--field-fill` at rest; `--field-fill-focus` on focus. Values are in part 1, step 1. *Reason:* the measured table above clears every threshold in both themes.
3. **The focus edge alone carries visibility.** The fill change measures under 0.07 in both themes, so the 1 px accent edge must clear 0.07 against the ground, the rest edge and the focused fill. It does, by a wide margin. *Reason:* the light `--surface` is white, so nothing can be lighter.
4. **Sizes and corners go by height.** 19–24 px: `--radius-xs`. 28 px (`--control-height`): `--radius-sm`. 32 px: `--radius-md`. Panels and the Cmd+F/Cmd+K box: `--radius-lg`. *Reason:* "the same corner radius across instances of the same size", and the code already puts 28 px controls at `-sm`. This also settles the ledger's table, which says inputs take `-md`.
5. **Search field sizes.** Regular, 28 px, for every search field in a panel or popover: Graph, pickers, emoji, PDF find, the link menu. Large, 32 px, for the one that floats over content: the Map, beside the 32 px chrome buttons. The Cmd+F and Cmd+K box stays a 56 px bar, where the modal is the field. *Reason:* each size keeps its own corner.
6. **Material by ground.** A field on a surface (popover glass, the Graph card, Settings, the PDF toolbar) takes `--field-fill`, which lets the surface show through. A field floating over content (the Map) is its own pane of the overlay glass (`--overlay-glass` + `--overlay-blur`, `--shadow-sm`, a solid `--rule` edge, as D96 keeps a surface's own edge). *Reason:* "preferably frosted glass". Glass blurred on glass is the same glass.
7. **Every search field carries the magnifier inside its start.** Fluent `search` at 16 in `--ink-faint`, its ink centred on the text's capitals within 0.75 px. The Graph field, the pickers, emoji, PDF find (its icon moves inside) and the link menu gain it. The Map has it already. *Reason:* "one component in look"; three of his five screenshots show it.
8. **Search fields' text is the body size.** Only a field among selects in a search clause's row stays at the caption size (`dense`), as the selects beside it are. *Reason:* one text size for one field size. The picker and the Graph field move from caption to body.
9. **The Cmd+F and Cmd+K box has no focus state.** It is open only while focused, and the caret says where focus is. *Reason:* unchanged since D35/D65; he named its corners, which part 3 sets.
10. **Fix the global ring's weight.** `global.css`'s `:focus-visible { box-shadow: var(--focus-ring); border-radius: var(--radius-sm) }` becomes `:where(:focus-visible)`. *Reason:* `main.tsx` imports `App` (and through it `outliner.css`, `graph.css`, `pdf-viewer.css`, `primitives.css`) before `tokens.css` and `global.css`, so `global.css` comes last in the bundle. Measured: the Graph field's corner jumps from 10 px to 6 px on focus and takes the global ring. Any single-class control with its own radius changes its corners on keyboard focus.
11. **Buttons and selects keep the keyboard ring** (`--focus-ring`, on `:focus-visible` only). Selects take the field's focus edge and lose their glow. *Reason:* his answer covers text fields. A select sits at the same height beside fields in the same rows (clause rows, View…), so it focuses as they do.
12. **Squircle corners keep today's apparent size.** Each radius token is multiplied by 1.84 and rounded: xs 4→7, sm 6→11, md 10→18, lg 14→26. `corner-shape: squircle` applies everywhere. *Reason:* measured in Electron 44.3 (Chromium 152). At the same radius, a squircle's corner cuts the diagonal at 6.5 px against a round corner's 12 px, so it reads squarer and smaller. At 1.84 times the radius it cuts at 12 px, exactly today's. Apple's continuous corner keeps the circle's diagonal too, so the phone (`.continuous` at the same radius) and the Mac match.
13. **What is round today stays round.** A 50% radius, `--radius-full`, `--radius-round`, and anything whose radius covers half its shorter side declare `corner-shape: round` with `--radius-full`. *Reason:* "pills and circles must stay round"; a squircle pill reads as a squarer capsule.
14. **`corner-shape` is set once, at zero weight.** `:where(*, *::before, *::after) { corner-shape: squircle }` in `global.css`. *Reason:* it is not inherited (measured: a child reads the initial value). One rule reaches every box, and any rule that says `round` wins.
15. **Tiny marks (1–3 px radius) keep their literal radius.** *Reason:* the curve can't be seen at that size.
16. **The three off-scale 8 px corners take `--radius-md`.** `.graph-controls`, `.workspace-setup-btn`, `.calendar-date-picker`. *Reason:* `.calendar-date-picker` already sits on the floor, which is `-md`; the other two are cards of the same kind.
17. **`--radius-pill` goes.** It means a panel (→ `--radius-lg`) in one place and a pill (→ `--radius-full`) in four. *Reason:* one name for two looks is how the drift started (`tokens.css` line 619 says so).
18. **Components live in `src/components/buttons/`** (`TextInput.tsx`, `Button.tsx`, beside `Select.tsx`, `Switch.tsx`, `RemoveButton.tsx`); `EmptyState.tsx` lives in `src/components/`. *Reason:* `buttons/` already holds the app's controls. No shared types in `packages/shared/`: these are the renderer's alone (rule §3 is for contracts between packages).
19. **Each caller keeps its class on the `<input>`, and layout moves to a box class.** Specs find fields by class (`.picker-search`, `.map-search-input`, `.global-search-input`, `.settings-row-input` and others in about 30 specs). When the component draws a box around the input (a search field), the caller's position, margin, flex and width rules move to a `boxClassName`, named per caller below. *Reason:* no spec changes for a moved class.
20. **The guards copy `surface-ratchet.test.ts`.** An allow-list that may shrink and never grow, a test that fails on a dead entry, and a failure message saying what to do. *Reason:* Miguel accepted that model in outline; it has held the floating surfaces since 2026-09-24.
21. **The guards key on the components' classes, read from the code.** A selector matching `-input` would also catch `.block-editor-input`, a contenteditable row (measured). *Reason:* a guard that misfires gets its allow-list padded, which defeats it.
22. **No version bump.** This is a backlog item, with no roadmap stage. Commits land on `main`, one per part, or per sub-part in part 4. *Reason:* the version tracks roadmap stages (CLAUDE.md).
23. **Executors.** Parts 1 and 3: Sonnet at high effort. Parts 2 and 4: Sonnet at medium effort (the item's routing). *Reason:* parts 1 and 3 have traps the plan names but can't fully foresee (the bundle's cascade order, the drawn caret inside a new box, glass on glass, painting cost); parts 2 and 4 are mechanical, with no visible change past the tables below.

## The inventory (2026-11-21)

Measured from the CSS in bundle order (`out/renderer/assets/index-*.css`: outliner, graph, pdf-viewer, primitives, tokens, then global last) and from pixels in a scratch build of `main` at c54d60e3, both themes. "Follows" means it draws D1–D5's look as the ledger records it.

### Text fields: 32 `<input>`s, 29 of them text

| Field | File:line | Class | Height | Corner | Material | Focus look today | Follows |
|---|---|---|---|---|---|---|---|
| Cmd+F | `GlobalSearch.tsx:243` | `.global-search-input` in the modal | 56 bar (modal 560×58) | lg 14 (modal) | overlay glass | none (caret) | own, by design (D35) |
| Cmd+K | `CommandPalette.tsx:67` | same | same | same | same | none | own, by design (D65) |
| Map search | `map/MapSearch.tsx:122` | `.map-search-field` › `.map-search-input` | 32 | **sm 6** | overlay glass + blur, `--shadow-sm` | edge → `--accent-edge` (0.13 light, 0.20 dark from ground) | no |
| Graph search | `GraphView.tsx:3173` | `.graph-search-input` | 32 (padding-sized) | **md 10 at rest, 6 on focus** | `--surface-active`, `--rule-strong` edge | accent edge + the global ring (0.17 / 0.22 outside) | no |
| Pickers (Move to…, tags, Connect…, Default tag) | `picker/PickerPopover.tsx:121` | `.search-clause-input.picker-search` | 28 | sm 6 | `--surface-sunken` | surface + accent edge + 3 px glow at 16% (0.08 / 0.11 outside) | D4 |
| Link menu | `AutocompletePopups.tsx:331` | `.mention-autocomplete-search` | ~30 (padding) | md 10 | `--surface-hover`, `--color-border-soft` edge | `--rule-strong` edge, `--color-bg` fill | no |
| Emoji search | `settings/EmojiPanel.tsx:175` | `.input.emoji-panel-search` | 28 | sm | sunken | D4 glow | D4 |
| PDF find | `PdfViewer.tsx:570` | `.input.pdf-viewer-find-input` (icon outside) | 28 | sm | sunken | D4 glow | D4 |
| PDF page | `PdfViewer.tsx:615` | `.input.pdf-viewer-page-input` | 28 | sm | sunken | D4 glow | D4 |
| Date typed, time, repeat count | `DateValuePicker.tsx:240, 380, 435` | `.input` (+ `-time`, `-repeat-count`) | 28 | sm | sunken | D4 glow | D4 |
| Other names (2) | `OtherNamesEditor.tsx:93, 114` | `.input.other-names-input` | 28 | sm | sunken | D4 glow | D4 |
| Edit label, address | `LinkLabelEditor.tsx:64, 99` | `.input` | 28 | sm | sunken | D4 glow | D4 |
| Workspace name | `settings/WorkspaceSettingsSection.tsx:142` | `.input.settings-workspace-name` | 28 | sm | sunken | D4 glow (0.08 / 0.10 outside) | D4 |
| Place name | `settings/PlacesSection.tsx:119` | `.input` | 28 | sm | sunken | D4 glow | D4 |
| Search clause fields (3 text, 4 number) | `SearchClauseRow.tsx:542, 583, 611, 618, 875, 1151, 1175` | `.search-clause-input(-number)` | 28, caption | sm | sunken | D4 glow | D4 |
| Tag input, boxed | `BlockTagInput.tsx:89` (from the menu) | `.block-tag-input` | 28 (D4 alias wins) | sm | sunken | D4 glow | D4, with a dead `outliner.css` rule |
| Tag query, inline | same, `--inline` | `.block-tag-input--inline` | line | 0 | none | none (caret) | own, by design |
| A value typed in place (3) | `PropertySettingsRows.tsx:281, 376, 438` | `.settings-row-input` | word | xs | none; `--accent-wash` on hover/focus | wash, no ring | own, by design (D13) |
| Not text: checkboxes (2), slider (1) | `WebEmbed.tsx:244`, `PropertyValueOutlineItem.tsx:1001`, `GraphView.tsx:3259` | none, `typed-editor-boolean`, `.graph-tuning-slider` | | | native | | out of scope |
| Not an input: the note | `BlockNote.tsx:116` (`<textarea>`) | `.block-note` | text | | none | none (caret) | by design |

**Corrections to the filing's diagnosis.**
- There are 32 inputs, 29 of them text. The count of 34 included two comments.
- 20 text fields draw D4's look. Nine use six own classes; `.block-tag-input` is the seventh name, but D4 aliases it in `primitives.css`, which loads after `outliner.css`, so that file's 19.6 px "pill-sized" rule for it is dead except its width.
- The filing labels Cmd+K's field "Search blocks…"; that is Cmd+F's. Both share `.global-search-input`.
- The Graph field's look on focus comes from the bundle order (Decision 10). The filing didn't record it.
- `.search-clause-input` (radius `-md`) and `.search-clause-property-select, .search-clause-op-select` in `outliner.css` are dead under `primitives.css`.

### Buttons: 197 `<button>`s

| Family | Classes (count) | Height | Corner | Material | Follows | Target |
|---|---|---|---|---|---|---|
| The button (D3) | `.btn` with `--primary`, `--ghost`, `--danger`, `--icon` (51) | 28 | sm | `--surface`, `--rule` edge | D3 | `<Button>` |
| Chrome | `.titlebar-btn` (8; with `.attachment-lightbox-close` 2, `.sidebar-settings`) | 32 | md | ghost | D3 alias | `<Button size="chrome" variant="ghost" iconOnly>` |
| Day nav | `.calendar-nav-btn` (8) | 28 | sm | surface | D3 alias | `<Button>` |
| Entry actions | `.references-entry-link-button` (2) | 28 | sm | surface (its `outliner.css` rule is dead) | D3 alias | `<Button>` |
| Setup cards | `.workspace-setup-btn` (2) | card | 8 px literal | surface | states only | stays its own (a two-line card); 8 px → md |
| Small icon buttons, ghost | `.code-block-copy` 22 xs, `.recent-workspace-reveal/-forget` 22 sm, `.titlebar-tab-close` 18 xs, `.sidebar-item-action` ~20 md (round by clamp), `.attachment-image-btn` 24 xs on glass, `.calendar-date-picker-step` ~20 md (round by clamp), `.graph-controls-action` md, `.zoom-controls-value` 28 xs | 18–28 | xs/sm/md | ghost | no | `<Button variant="ghost" size="small" iconOnly>` (20 px, xs); `.zoom-controls-value` → `<Button variant="ghost">` |
| Clear inside a field, round | `.remove-button` 20 md (round by clamp), `.date-value-picker-remove` 20 md, `.link-label-reset` 24 sm | 20–24 | circle / sm | ghost | `RemoveButton` exists | `<Button variant="ghost" size="small" iconOnly round>`; `RemoveButton` keeps its API on top of it |
| Text buttons (a word, a wash on hover) | `.other-names-make-main`, `.link-label-editor-as-name`, `.date-value-picker-add-end`, `.date-value-picker-live`, `.history-bar-when`, `.references-load-more`, `.mention-autocomplete-ignore`, `.view-chip-clear`, `.day-stream-later-btn`, `.web-embed-keep-open`, `.tag-schema-add`, `.connect-question-to` | text | sm/md/none | none | no | `<Button variant="text">` (new: a word in its ink, `--surface-hover` on hover, `--radius-sm`); visual deltas in part 4b |
| Dashed adds | `.dashed-add-button` (`DashedAddButton.tsx`), `.search-clause-add-value` | ~20 | pill | dashed edge | own component | stays its component; `.search-clause-add-value` → `<DashedAddButton>` |
| Rows, chips, words, own controls (roles) | menu rows (`.app-menu-item`, `.block-context-menu-item`, `.mention-autocomplete-item`/`-create`, `.picker-item`, `.global-search-item`, `.map-search-row`, `.settings-popover-item`, `.map-places-here-row`, `.emoji-panel-emoji`, `.tag-swatches-item`, `.tag-swatch`); chips (`.view-chip`, `.file-chip`, `.date-property-trigger`, `.quote-page-mark`, `.block-reference-count`, `.block-tag-name`, `.block-tag-remove`, `.search-clause-chip-*`); words (`.settings-row-value`, `.binding-required-word`, `.inherited-field-source`, `.hoist-title-also`, `.page-made-in-place`, `.view-group-head`, `.day-heading-label`, `.sidebar-row-name`, `.titlebar-tab-title`, `.crumb-more`, `.crumb` (via `{className}`), `.map-credit-link`, `.date-value-picker-end/-day/-label`); own primitives (`.segmented-option`, `.switch`, `.task-checkbox`, `.window-light`, `.sidebar-item`, `.sidebar-section-head`, `.sidebar-workspace-trigger`, `.disclosure-toggle`, `.pdf-viewer-thumb`, `.map-world-point`, `.web-embed-card`, `.overlay-surface`, `.app-menu`); unclassed (`App.tsx:288, 299`) | | | | not command buttons | the guard's role list (shrinks as menu rows and chips get components) |

### Dropdowns: 10 `<Select>`s, no raw `<select>`

Every select goes through `buttons/Select.tsx`: `.select` (`ViewPanel.tsx:150, 175, 199`, `DateValuePicker.tsx:453`) and `.search-clause-op-select` / `-property-select` (`SearchClauseRow.tsx:800, 810, 844, 853, 956, 976`), all aliased onto D5 (28 px, sm, `--surface`). Focus: accent edge plus the 3 px glow, on any focus. `.tag-schema-type-select` has no user left (a dead alias). Follows D5: yes. The fix is the glow and folding the aliases.

### Empty states: 15 classes, two sizes, three inks

| Size | Classes | Text | Ink | Padding | Follows D2 |
|---|---|---|---|---|---|
| Page | `.empty-state`, `.outliner-empty` (3 uses), `.settings-empty` (`SettingsEmpty`), `.side-pane-note`, `.graph-empty-message` | body | faint; **muted** (`side-pane-note`); unset (`graph-empty-message`) | space-6 0; space-4 0; 24 px | partly |
| List (inside a menu, picker or panel) | `.picker-empty`, `.mention-autocomplete-empty` (3), `.global-search-empty`, `.emoji-panel-empty`, `.map-search-none`, `.trash-empty`, `.connect-note` (9), `.search-setup-empty` (2), `.date-property-empty` | caption (Cmd+F's at body) | faint; **ghost** (`mention-autocomplete-empty`, `global-search-empty`) | 4/8/12 px, varied | no |

`.trash-reading`, `.connect-note` and the Trash's lines are status lines ("Reading…") as much as empty states. They take the list size and stay where they are.

### Corners: 162 `border-radius` declarations, 2 inline

| Family | Count | Value today | Squircle today? | After part 3 |
|---|---|---|---|---|
| `--radius-sm` | 45 | 6 | no | 11, squircle |
| `--radius-md` | 33 | 10 | no | 18, squircle (clamps to 16 on 32 px boxes, measured: reads as a rounded field) |
| `--radius-xs` | 22 | 4 | no | 7, squircle |
| `--radius-lg` | 15 | 14 | no | 26, squircle |
| `50%` | 9 | circle | | round, declared |
| `--radius-round` / `--radius-full` | 7 / 4 | 999 | | round, declared |
| `--radius-pill` (→ lg) | 5 | 14 (a pill by clamping on chips) | | gone: card → lg; chips → full, round |
| literal 2 px / 1 px / 3 px | 5 / 3 / 1 | marks | | unchanged, allowed |
| literal 8 px | 3 | off scale | | `--radius-md` |
| `calc(var(--radius-sm) - 2px)` | 2 | segmented mark | | follows the token (9) |
| `var(--radius-md, 6px)`, `var(--radius-md) 4px 0 0`, `inherit`, `0` ×2, caret `calc`, `13px` pin, `border-bottom-left-radius: 8px` thread | 8 | | | fallback goes (part 1); `4px` → `--radius-xs`; pin and caret round; the thread's bend round |
| Inline: `ContextMenu.tsx:93, 138` (the menu's backing, D81) | 2 | copies the menu's radius | | copies the corner shape too |

Round today by clamping (measured, plus CSS reading): `.sidebar-item-action`, `.graph-stats`, `.drawn-caret`, `.remove-button`, `.date-value-picker-remove`, `.calendar-date-picker-step`, the chips on `--radius-pill`. Declared round: `.switch`, `.switch-knob`, `.window-light`, `.color-strip*`, `.toast`, `.toast-action`, `.clone-edit-warning`, `.outliner-dnd-ghost-count`.

Phone (`packages/mobile/Aleph`): `RoundedRectangle(cornerRadius: 4)` ×2 (`Bullet.swift:78, 80`, the task box) and `RoundedRectangle(cornerRadius: 6)` (`RowView.swift:242`, inline code's ground), circular by default. `Circle()` ×2 (`Bullet.swift:31, 37`) stays.

Squircle support, measured in Electron 44.3 (Chromium 152.0.7977.78): `CSS.supports('corner-shape', 'squircle')` is true. A border, an outline (with offset), a box-shadow ring, `overflow: hidden` clipping and `backdrop-filter` all follow the squircle. A child doesn't inherit it.

### Other findings for the ledger

- `global.css` loads last in the bundle (Decision 10). Any single-class rule there beats a component's rule of equal weight.
- `.tag-schema-type-select` is a dead alias; the `outliner.css` rules for `.block-tag-input`, `.search-clause-input`, `.search-clause-op-select` and `.search-clause-property-select` are overridden (dead).
- 32 px controls disagree: `.titlebar-btn` md, `.titlebar-tab` sm (side by side in the title bar). Part 4b sets tabs to md.
- The ledger's Duplicates line "pills use 12px, inputs use 4px, chips use 3px" is stale.

## Parts

Each part is one commit (part 4: four commits), checked by the session before the next starts. Order: 1, 2, 3, 4. Part 1 starts once EA15b part 2e's run 2 has reported (your answer of 2026-11-21).

### Part 1: one text field, the focus look, the search fields (ticks 01a1fbe6-4). Sonnet, high effort.

**Step 1. Tokens.** In `src/styles/tokens.css`, beside `--overlay-glass` in the light block (one `light-dark()` pair each, so the dark blocks stay untouched and `tokens.test.ts` holds):
```css
/* A text field's fill (D136): ink laid thin over whatever the field sits on,
   as macOS fills its fields, so a field on glass stays glass. Focus lifts it:
   the surface in light, more ink in dark; the accent edge carries the focus. */
--field-fill: light-dark(color-mix(in srgb, var(--ink) 5%, transparent), color-mix(in srgb, var(--ink) 8%, transparent));
--field-fill-focus: light-dark(var(--surface), color-mix(in srgb, var(--ink) 12%, transparent));
```
*Check:* `pnpm test:guarded src/styles/tokens.test.ts` passes.

**Step 2. The field's CSS.** In `src/styles/primitives.css`, replace the "Text input" block (lines 160–208, through `.block-tag-input:focus`; leave the `.select` rules for part 4) with the block below. Keep `.search-clause-input`, `.search-clause-input-number` and `.block-tag-input` in its first and focus selector lists until part 2 removes them.
```css
/* Text field (D4, revised 2026-11-21 as D136). TextInput draws every one. */
.input, .input-box, .search-clause-input, .search-clause-input-number, .block-tag-input {
  box-sizing: border-box;
  height: var(--control-height);
  padding: 0 var(--space-4);
  border: 1px solid var(--rule);
  border-radius: var(--radius-sm);
  background-color: var(--field-fill);
  color: var(--ink);
  font-family: inherit;
  font-size: var(--type-body-size);
  letter-spacing: var(--type-body-tracking);
  transition: border-color var(--motion-quick) var(--ease-out), background-color var(--motion-quick) var(--ease-out);
}
.input--dense, .search-clause-input, .search-clause-input-number { font-size: var(--type-caption-size); }
.input--large { height: 32px; border-radius: var(--radius-md); }
.input-box { position: relative; display: flex; align-items: center; gap: var(--space-3); }
.input-box-icon { flex: none; color: var(--ink-faint); }
.input-box-control {
  flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: none;
  background: none; color: inherit; font: inherit; letter-spacing: inherit;
}
.input-box-control::-webkit-search-cancel-button { display: none; }
.input::placeholder, .input-box-control::placeholder, .search-clause-input::placeholder, .block-tag-input::placeholder { color: var(--ink-faint); }
.input:hover:not(:focus):not(:disabled), .input-box:hover:not(:focus-within):not(:has(:disabled)),
.search-clause-input:hover:not(:focus), .block-tag-input:hover:not(:focus) { border-color: var(--rule-strong); }
.input:focus, .input-box:focus-within, .search-clause-input:focus, .search-clause-input-number:focus, .block-tag-input:focus {
  outline: none; background-color: var(--field-fill-focus); border-color: var(--accent);
}
/* No ring: the accent edge and the caret say where focus is. */
.input:focus-visible, .input-box-control:focus-visible, .search-clause-input:focus-visible,
.search-clause-input-number:focus-visible, .block-tag-input:focus-visible { box-shadow: none; }
.input:disabled, .input-box:has(:disabled) { color: var(--ink-ghost); cursor: default; }
/* A field over content with no surface under it (the Map): its own pane of glass. */
.input--floating { background: var(--overlay-glass); backdrop-filter: var(--overlay-blur); -webkit-backdrop-filter: var(--overlay-blur); box-shadow: var(--shadow-sm); }
.input--floating:focus, .input--floating:focus-within { background-color: var(--overlay-glass); background-image: linear-gradient(var(--field-fill-focus), var(--field-fill-focus)); }
/* No box: its container is the field (Cmd+F's bar, a tag typed in a row). */
.input--bare { height: 100%; padding: 0; border: 0; border-radius: 0; background: none; outline: none; color: inherit; font: inherit; letter-spacing: inherit; }
.input--bare::placeholder { color: var(--ink-faint); }
.input--bare:focus-visible { box-shadow: none; }
```
Move the `.settings-row-input` block (lines 1206–1240) to sit after this one, renamed `.input--word` in each of its selectors, unchanged otherwise.

If Q1's answer is B: `.input, .search-clause-input, .search-clause-input-number, .block-tag-input` keep `background-color: var(--surface-sunken)` at rest, and `.input-box`, `.input--floating` take `--field-fill`. Nothing else changes.

*Check:* the build passes (`node_modules/.bin/electron-vite build`).

**Step 3. The ratchet.** In `src/styles/surface-ratchet.test.ts`, `ALLOWED` swaps `'.map-search-field'` for `'.input--floating'` and keeps the comment ("The Map's search field … the floor's pop would play at every open"), reworded to name the floating field. The list stays the same length. *Check:* the ratchet's three tests pass.

**Step 4. The global ring.** In `src/styles/global.css`, `:focus-visible {` (line 69) becomes `:where(:focus-visible) {`. *Check:* `e2e/focus-ring.spec.ts` passes.

**Step 5. The component.** Create `src/components/buttons/TextInput.tsx` (React 18, so `forwardRef`):
```tsx
export interface TextInputProps extends Omit<ComponentPropsWithoutRef<'input'>, 'size'> {
  /** field: the boxed field. bare: no box, its container is the field. word: a value typed in place (D13). */
  look?: 'field' | 'bare' | 'word'
  /** regular 28 px (--control-height, --radius-sm); large 32 px (--radius-md). */
  size?: 'regular' | 'large'
  /** Caption-size text, for a field among selects (a search clause's row). */
  dense?: boolean
  /** The magnifier inside the box's start; type defaults to "search". */
  search?: boolean
  /** Over live content with no surface under it: its own pane of glass. */
  floating?: boolean
  /** Layout for the box a search field draws (position, margin, width). */
  boxClassName?: string
}
```
Rendering:
- `look="bare"`: `<input className="input--bare {className}">`.
- `look="word"`: `<input className="input--word {className}">`.
- `field` without `search`: `<input className="input [input--large] [input--dense] [input--floating] {className}">`.
- `field` with `search`: `<span className="input-box [input--large] [input--dense] [input--floating] {boxClassName}"><Icon name="search" size={16} className="input-box-icon" /><input type={type ?? 'search'} className="input-box-control {className}" /></span>`.
- The ref reaches the `<input>` in every case. Every other prop goes on the `<input>`.

Add `src/components/buttons/TextInput.test.tsx`, which holds those five renders, that the ref is the input, and that `className` lands on the input while `boxClassName` lands on the box. *Check:* `pnpm test:guarded src/components/buttons/TextInput.test.tsx` passes.

**Step 6. The eight search fields onto it.** Each keeps its class on the input; its layout rules move to the box class named here; its look rules are deleted.

| Field | Change | Delete | Move to the box class |
|---|---|---|---|
| Map (`MapSearch.tsx`) | the `div.map-search-field` + `Icon` + `input` become `<TextInput search size="large" floating boxClassName="map-search-field" className="map-search-input" …>` | `map.css` `.map-search-field` look (height, padding, border, radius, background, backdrop, shadow, colour, font-size, transition), `:focus-within`, `.map-search-input` and its `:focus-visible`, `::placeholder`, cancel-button rules | nothing left: `.map-search` positions it |
| Graph (`GraphView.tsx:3173`) | `<TextInput search boxClassName="graph-search-box" className="graph-search-input" …>` | `graph.css` `.graph-search-input` and `:focus` | `.graph-search-box { width: 100%; }` |
| Pickers (`PickerPopover.tsx:121`) | `<TextInput search boxClassName="picker-search-box" className="picker-search" …>` (drop `search-clause-input`) | `outliner.css` `.picker-search` | `.picker-search-box { position: sticky; top: 0; z-index: 1; margin-bottom: 4px; }`; `.picker-search ~ .drawn-caret` becomes `.picker-search-box > .drawn-caret` |
| Emoji (`EmojiPanel.tsx:175`) | `<TextInput search boxClassName="emoji-panel-search-box" className="emoji-panel-search">` | `.emoji-panel-search` | `.emoji-panel-search-box { flex: none; margin: var(--space-4) var(--space-4) var(--space-2); }` |
| PDF find (`PdfViewer.tsx:570`) | `<TextInput search boxClassName="pdf-viewer-find-box" className="pdf-viewer-find-input">`; delete the `Icon` before it | `pdf-viewer.css` `.pdf-viewer-find-input`, `.pdf-viewer-find-icon` | `.pdf-viewer-find-box { flex: 1 1 auto; min-width: 0; }` |
| Link menu (`AutocompletePopups.tsx:331`) | `<TextInput search boxClassName="mention-autocomplete-search-box" className="mention-autocomplete-search">` | `outliner.css` `.mention-autocomplete-search` and `:focus` | `.mention-autocomplete-search-box { width: 100%; margin-bottom: 6px; }`; `.mention-autocomplete-header .mention-autocomplete-search` retargets to the box |
| Cmd+F (`GlobalSearch.tsx:243`), Cmd+K (`CommandPalette.tsx:67`) | `<TextInput look="bare" className="global-search-input" …>` (the bar's `Icon` stays where it is) | from `outliner.css` `.global-search-input`: `height`, `padding`, `border`, `outline`, `background`; the whole `::placeholder` and `:focus-visible` rules | nothing |

*Check:* the build passes; `grep -rn "graph-search-input\|map-search-input" src/styles` lists no look rule.

**Step 7. The spec.** Add `e2e/text-fields.spec.ts`, against a scratch build. Add `oklabLightness(rgb)` to `e2e/ink.ts`; reuse `oklab()` there. In both themes (set `data-theme` before each surface: opening Settings puts back the stored theme), for the Map (stand-in tiles as in `map.spec.ts`), Graph, Move to…'s picker, the emoji panel (`workspace-settings.spec.ts`'s recipe), PDF find (`pdf-fixture.ts`), the link menu (`web-links.spec.ts`'s recipe), Cmd+F, Cmd+K, Settings › Workspace's name and the date picker's "Type a date" (`date-value-link.spec.ts`):
1. **Size and corner.** Height is 28 or 32 within 0.5 px (Cmd+F/K: the modal). The computed corner equals a probe element's computed `border-radius: var(--radius-sm)` (or `-md`, `-lg`), compared resolved, never by `getPropertyValue`. Read from the pixels, the top-left diagonal's first edge pixel is equal, within 0.75 px, across fields of one size.
2. **Material.** A field on a surface has a background colour with alpha under 1. The Map's field has a backdrop filter. Cmd+F/K: unchanged.
3. **Focus look**, from pixels (helpers as in the probe: `mainColour` for the fills and the ground 6–10 px outside; the pixel farthest from the fill in a 3 px strip across the left edge for the edge). Focus edge against ground, rest edge and focus fill: each ≥ 0.07. The 1–3 px outside against the ground: < 0.03. Focus fill lightness ≥ rest fill lightness. Skipped for Cmd+F/K.
4. **The magnifier.** Type "HELLO 28". The icon's ink centre stands within 0.75 px of `textInk(…, 'HELLO')`'s centre.
5. **Corners hold on keyboard focus.** Tab onto the Graph field and onto a `.titlebar-btn`: the computed `border-radius` is equal before and after.

*Check:* it passes, `--workers=1`. Make it fail once on purpose by putting the 3 px glow back in a scratch edit, then revert.

**Step 8. Existing specs.** Run against the same build: `global-search`, `command-palette`, `map`, `graph-values`, `graph-show-tags`, `move-to`, `drawn-caret`, `focus-ring`, `overlay-surface`, `overlay-backing`, `tag-clause-picker`, `tag-menu`, `workspace-settings`, `pdf-annotation`, `web-links`, `selection-toolbar`, `connect-trail`, `date-value-link`, `natural-dates`, `repeat-picker`, `search-criteria`, `search-tag-clause`, `other-names`, `link-label`, `field-defaults`, `settings-appearance`. *Expect:* all pass. A fail on the drawn caret inside a box is a stop condition (below).

**Step 9. Ledger and screenshots.** In `docs/design-system.md`:
- D4's row: "**Revised 2026-11-21 (D136)**".
- New row D136, "One text field": the component, sizes, materials, focus look, the measured table, states and motion (below), "`e2e/text-fields.spec.ts`".
- The `<TextInput>` primitive section: ⚪ → ✅, its API in two lines.
- The Colours table gains `--field-fill`, `--field-fill-focus`.

Screenshots of each field at rest and focused, both themes, go in the session's scratchpad for Miguel's look.

*Commit:* `feat(styling): one text field, its focus a lighter fill and an accent edge (01a1fbe6-4)`.

### Part 2: every text field through TextInput, and the guard (no visible change). Sonnet, medium effort.

**Step 1. Convert the remaining 21 text inputs.**

| Inputs | Becomes |
|---|---|
| `DateValuePicker.tsx` ×3, `OtherNamesEditor.tsx` ×2, `LinkLabelEditor.tsx` ×2, `PdfViewer.tsx:615`, `WorkspaceSettingsSection.tsx:142`, `PlacesSection.tsx:119` | `<TextInput className="…" />`, the caller's other classes kept (`date-value-picker-time`, `other-names-input`, `settings-workspace-name` …) |
| `SearchClauseRow.tsx` ×7 | `<TextInput dense className="search-clause-input[ search-clause-input-number]" />`, the `type` kept |
| `BlockTagInput.tsx:89` boxed | `<TextInput className="block-tag-input" />` |
| `BlockTagInput.tsx:89` inline | `<TextInput look="bare" className="block-tag-input block-tag-input--inline" />` |
| `PropertySettingsRows.tsx` ×3 | `<TextInput look="word" className="settings-row-input" />` |

Before converting, read each one's computed height, font-size, corner and fill in a scratch run. Read them again after: each must be equal. A difference is a stop condition.

**Step 2. Delete the aliases and dead rules.**
- From `primitives.css`'s field selectors: `.search-clause-input`, `.search-clause-input-number`, `.block-tag-input`. `.search-clause-input` keeps no rule of its own; `--dense` gives the caption size.
- From `outliner.css`: `.search-clause-input` (radius md), `.block-tag-input`'s look (keep `width: 100px; margin: 0;`), `.block-tag-input:focus`, and from the inline rule its `height`, `padding`, `border`, `border-radius`, `background`, `box-shadow` (keep `width`, `min-width`, `field-sizing`, `font`, `letter-spacing`, `line-height`, `color`).
- From `pdf-viewer.css`: `.pdf-viewer-page-input`'s `height`.

*Check:* `rg "search-clause-input|block-tag-input" src/styles` lists only width and layout.

**Step 3. The guard.** Create `src/styles/building-blocks.test.ts`, headed like the ratchet: why it exists (Miguel's words of 2026-11-21: "this isn't the first time i've detected incoherent instances of what should be the same UI component") and what to do on a failure.
- **"No text field is drawn by hand."** Scan every `src/**/*.tsx` that isn't a test. For each `<input` tag (attributes read to the closing `>` outside braces, as the probe's `tags.mjs` does), skip `type` `checkbox`, `radio`, `range`, `color`, `file`, `hidden`. Fail on any other outside `components/buttons/TextInput.tsx`, unless its `file:line`-free key (`file` plus its `className`) is in `ALLOWED_RAW_INPUTS`, which starts empty. Message: "Use `<TextInput>` (components/buttons/TextInput.tsx): look, size, dense, search, floating. Adding to ALLOWED_RAW_INPUTS is the wrong fix unless TextInput can't draw it." `<textarea>`: only `BlockNote.tsx`, a note drawn as text, named in the test with that reason.
- **"No stylesheet styles a text field's box outside primitives.css."** Collect the field classes: `input`, `input-box`, `input-box-control`, `input--bare`, `input--word`, `input--large`, `input--dense`, `input--floating`, plus every literal class token in a `className="…"` or `boxClassName="…"` on a `<TextInput`. For every `src/styles/*.css` except `primitives.css` and `tokens.css`, comments stripped, for each comma part of each rule's selector, take its last compound with pseudo-classes and pseudo-elements stripped. If it holds a field class and the rule declares `height`, `min-height`, `border`, `border-color`, `border-width`, `border-radius`, `background`, `background-color` or `box-shadow`, fail, unless it is in `ALLOWED_FIELD_CSS` (starts empty). Message: "A field's look lives in primitives.css, once. Use a TextInput prop; a caller's class may set layout (position, margin, width, flex) and nothing of its look."
- **Dead entries** fail, as in the ratchet.
- **"primitives.css paints the field."** The `.input` rule declares height, border, border-radius and background-color.

*Check:* `pnpm test:guarded src/styles/building-blocks.test.ts src/components/buttons/TextInput.test.tsx src/styles/surface-ratchet.test.ts` passes. Make it fail once by adding a scratch `<input className="x" />` and a `.graph-search-box { background: red }`; both fail with the messages. Revert.

**Step 4. Specs.** Rerun part 1's spec list plus `row-layout`, `tag-menu`, `search-clause-dates`, `this-node`, `quick-capture`, `tabs-and-windows`, `inverse-relations`. *Expect:* all pass.

**Step 5. Ledger.** D136's row adds "every field through it; `building-blocks.test.ts`".

*Commit:* `refactor(styling): every text field through TextInput, guarded`.

### Part 3: squircle corners, Mac and phone (ticks 01a1fbed-7). Sonnet, high effort.

**Step 1. Before.** Run the round-scan probe (the planning session's scratch spec, `/private/tmp/claude-501/-Users-migueltavares-Documents-claude-aleph/26764846-6736-4760-a193-612aeca6848a/scratchpad/ui-pass/probe-round.spec.ts`; if it's gone, write one: for each surface below, list every element whose computed `border-radius` is at least half its shorter side) over: Library, a focused row, a row's menu, Move to…, Cmd+F with results, every Settings section, Graph, Calendar, Tags, a date picker, the Trash with entries, a toast (`live-reload` recipe), a tag chip under the pointer. List every element whose computed radius is at least half its shorter side. Each is round today and joins step 4.

Also run a frame probe in the scratchpad: a 2,000-row page; 3 s of scroll with Cmd+F open over it; 3 s with a row menu open; 500 rows selected; requestAnimationFrame intervals. Record p95 and the count of frames over 33 ms.

**Step 2. Tokens.** In `tokens.css`: `--radius-xs: 7px; --radius-sm: 11px; --radius-md: 18px; --radius-lg: 26px;`, each comment saying "squircle (D137): today's corner × 1.84, the same cut on the diagonal". Delete `--radius-pill` and its comment. `--radius-round` and `--radius-full` stay.

**Step 3. The shape.** At the top of `global.css`:
```css
/* Every corner follows the squircle (D137); not inherited, so it is set on
   every box at no weight, and a round thing says `round`. */
:where(*, *::before, *::after) { corner-shape: squircle; }
```

**Step 4. Round stays round.**
- Every rule with `border-radius: 50%`, `var(--radius-full)` or `var(--radius-round)` adds `corner-shape: round;`.
- Each element from step 1's list, and these from the CSS (`.sidebar-item-action`, `.graph-stats`, `.remove-button`, `.date-value-picker-remove`, `.calendar-date-picker-step`, `.drawn-caret`, `.map-pin`), takes `border-radius: var(--radius-full); corner-shape: round;`. The caret keeps its own `calc(var(--caret-width) / 2)` and adds `corner-shape: round`.
- The five `--radius-pill` uses: `.workspace-setup-card` → `var(--radius-lg)`; `.property-decoration-chip`, `.dashed-add-button`, `.search-clause-chip`, `.search-clause-add-value` → `var(--radius-full); corner-shape: round;`.
- The thread's bend (`outliner.css:654`) adds `corner-shape: round`.

**Step 5. Literals.**
- `8px` → `var(--radius-md)`: `.graph-controls` (`graph.css:270`), `.workspace-setup-btn` (`outliner.css:3253`), `.calendar-date-picker` (`outliner.css:4805`).
- `var(--radius-md) 4px 0 0` → `var(--radius-md) var(--radius-xs) 0 0`.
- 1–3 px marks stay.

**Step 6. The menu's backing (D81).** In `ContextMenu.tsx`, `backingFor` reads `getComputedStyle(el).getPropertyValue('corner-shape')` beside `borderRadius`, and the backing's style sets `cornerShape` (cast through `CSSProperties`, since React 18's types lack it). `e2e/overlay-backing.spec.ts` asserts the shape equal too.

**Step 7. The phone.** `Bullet.swift:78, 80` and `RowView.swift:242`: `RoundedRectangle(cornerRadius: …, style: .continuous)`. The radii stay: Apple's continuous corner keeps a round corner's diagonal, as the Mac's 1.84 does.

**Step 8. Tests.**
- **`src/styles/corners.test.ts`** (unit):
  - The four tokens hold the values above.
  - `global.css` holds the `:where(*, …) { corner-shape: squircle }` rule.
  - Every rule declaring `border-radius` as `50%`, `var(--radius-full)` or `var(--radius-round)` declares `corner-shape: round`.
  - No `border-radius` value outside: the tokens, `calc()` of a token, `0`, `inherit`, `1px`–`3px`, the caret's `calc`, and the shorthand above. `ALLOWED_RADII` starts empty and may shrink; dead entries fail.
  - `--radius-pill` appears nowhere.
  - Message: "A corner takes a radius token, which draws the squircle. A circle or a pill takes `--radius-full` with `corner-shape: round`."
- **`e2e/corners.spec.ts`**, both themes, from the pixels. The diagonal's first edge pixel stands, within 0.75 px, at `r × (1 − 2^−¼)` for a 28 px field, a `.btn`, a tag chip, a row's menu and the Cmd+F modal. It stands at `r × (1 − 1/√2)` for a `.switch`, the `RemoveButton`'s hover wash and the toast. The backing's corner matches its menu's.
- `e2e/overlay-surface.spec.ts:109, 162`: `'14px'` → `'26px'`.
- Update `text-fields.spec.ts`'s corner check to the squircle's diagonal.

*Check:*
- `pnpm test:guarded src/styles/corners.test.ts src/styles/building-blocks.test.ts src/styles/tokens.test.ts src/styles/chrome-metrics.test.ts` passes.
- The e2e specs pass, plus every spec in part 1's list, plus `segmented` (`SegmentedControl.test.tsx`), `tag-chip`, `today-marker`, `pill-row-box`, `workspace-settings`, `trash-view`, `sidebar-sections`, `view-panel-layout`.
- On the phone: `xcodebuild … test`, read `✔ Test run with N tests`. A simulator screenshot of a task and inline code shows continuous corners.

**Step 9. After.** Rerun step 1's frame probe. Then put screenshots in the scratchpad, both themes: a page with chips and a menu, Settings, Cmd+F, the Graph card, the Map, and the phone's task box.

**Step 10. Ledger.** In `docs/design-system.md`:
- The Radii table rewritten: the values, "squircle, × 1.84 for today's apparent corner", the height rule (Decision 4), `--radius-full` round, `--radius-pill` gone. This settles inputs at `-sm`.
- New row D137 with the measurements.
- The Duplicates inventory's stale "Border-radius bias" line marked superseded by D137.

*Commit:* `feat(styling): every corner follows the squircle, on the Mac and the phone (01a1fbed-7)`.

### Part 4: buttons, dropdowns and empty states as components (ticks 01a1fe44-6250). Sonnet, medium effort.

**4a. `<Button>`, no visible change.** Create `src/components/buttons/Button.tsx` (`forwardRef`):
```tsx
variant?: 'default' | 'primary' | 'ghost' | 'danger' | 'text'
size?: 'regular' | 'small' | 'chrome'   // 28 / 20 / 32
iconOnly?: boolean
round?: boolean                          // small, inside a field
```
It renders `<button type="button" className="btn [btn--primary|--ghost|--danger|--text] [btn--small|btn--chrome] [btn--icon] [btn--round] {className}">`.

In `primitives.css`:
- `.btn--chrome` takes `.titlebar-btn`'s size rules.
- `.btn--small` is 20 px square, `--radius-xs`, `--icon-md`.
- `.btn--round` is `--radius-full; corner-shape: round`.
- `.btn--text` (used from 4b): `height: auto; padding: 2px var(--space-2); border: 0; background: none; color: inherit` (the caller's ink), with `--surface-hover` on hover.

Convert every `className="btn…"` (51), `.titlebar-btn` (8 plus the lightbox and Settings ones), `.calendar-nav-btn` (8) and `.references-entry-link-button` (2) to `<Button>`, each keeping its own layout class. Delete those three from `primitives.css`'s `.btn` selector lists, and `.references-entry-link-button`'s dead look in `outliner.css`. Read the computed look of one of each family before and after: equal.

Extend `building-blocks.test.ts`:
- No `className` containing the token `btn` outside `Button.tsx`.
- Every `<button` outside `components/buttons/` carries a class in `BUTTON_ROLES` (the role table above: menu rows, chips, words, own primitives), which may shrink and never grow.
- The stylesheet rule as for fields, keyed on `btn*` classes and the classes passed to `<Button`.

Add `Button.test.tsx`. *Commit:* `refactor(styling): one Button`.

**4b. Hand-rolled command buttons onto `<Button>` (small visible changes).** Per the buttons table:
- Small icon buttons → `size="small" variant="ghost" iconOnly`.
- The clears inside a field → `round`; `RemoveButton` renders `<Button size="small" variant="ghost" iconOnly round>` and keeps its API.
- Text buttons → `variant="text"`.
- `.search-clause-add-value` → `<DashedAddButton>`.
- `.titlebar-tab` corner → `--radius-md`.

Delete each class's look rules, keeping layout. The visible changes, for the report:
- The hover wash of `.code-block-copy`, `.recent-workspace-*`, `.titlebar-tab-close`, `.attachment-image-btn` and `.graph-controls-action` becomes a 20 px squircle.
- `.sidebar-item-action` and `.calendar-date-picker-step` go from circle to squircle.
- Text buttons all take one hover wash.
- Tabs take the chrome buttons' corner.

*Check:* `disabled-hover`, `tabs-and-windows`, `trash-view`, `other-names`, `link-label`, `date-value-link`, `repeat-picker`, `code-block*`, `sidebar-pins`, `workspace-settings`, `connect-trail` pass; screenshots of each, both themes. *Commit:* `refactor(styling): command buttons through Button`.

**4c. `<Select>`.**
- `Select.tsx` adds `className="select …"` itself.
- `dense` is unneeded: selects are caption.
- `.search-clause-op-select` and `-property-select` stay as layout classes.
- `primitives.css`: the selects' aliases go; `.select:focus` → `.select:focus-visible, .select:focus { outline: none; border-color: var(--accent); }` with no `box-shadow`.
- Delete `.tag-schema-type-select` and the dead `outliner.css` pair.

The guard: no `<select` outside `Select.tsx`; the stylesheet rule keyed on `select` and the classes passed to `<Select`. *Check:* `search-criteria`, `view-panel-layout`, `repeat-picker`, `SegmentedControl.test.tsx`. *Commit:* `refactor(styling): one Select, its focus an accent edge`.

**4d. `<EmptyState>`.** Create `src/components/EmptyState.tsx`: `size?: 'page' | 'list'`, children, optional `action`. CSS:
- `.empty-state` (page): body size, `--ink-faint`, `var(--space-6) 0`.
- `.empty-state--list`: caption size, `--ink-faint`, `var(--space-2) var(--space-4)`.

Convert per the table, keeping each old class on the element for the specs. `SettingsEmpty` renders `<EmptyState>`. Cmd+F's empty line goes to the list size. The ghost inks (`mention-autocomplete-empty`, `global-search-empty`) and the muted `side-pane-note` go to faint: listed as visible changes.

The guard: no element with a class token ending `-empty` or `-none` (state modifiers `is-empty`, `--empty` aside) outside `EmptyState.tsx`, except an allow-list that shrinks (`.day-stream-day.is-empty`, `.calendar-date-picker-cell.is-empty`, `.graph-view--empty` are states, named there). *Check:* `trash-view`, `home-and-library` (No orphans.), `map`, `global-search`, `tag-clause-picker`, `workspace-settings`, `connect-trail`. *Commit:* `refactor(styling): one EmptyState`.

**Ledger, in the last commit.** In `docs/design-system.md`:
- `<Button>`, `<Select>`, `<EmptyState>` ✅ with their APIs.
- D3, D5, D2 rows "component since 2026-11-2x" (D138, D139, D140).
- D8 "Component extraction" → ✅.
- "Last full inventory: 2026-11-21 (the frontend pass, `docs/plans/frontend-pass.md`)".
- The Duplicates inventory gains: `global.css` loads last; the menu-row pair still open; chips (R6) still CSS; the native checkbox in Keep page; every guard's allow-list with its size.
- The Hygiene section gains: "a building block is a component; `building-blocks.test.ts` and `corners.test.ts` fail when code goes around one."

## States and motion

All tokens are the ones named; the rule numbers are the Motion section's.

**Text field.**
- Rest: `--field-fill`; `--rule` edge (`--rule-glass` inside glass, D96); placeholder `--ink-faint`.
- Hover: the edge `--rule-strong` over `quick` (rule 6).
- Focus: fill `--field-fill-focus` and a 1 px `--accent` edge over `quick`, with no ring (rule 6); the drawn caret (D47).
- Filled: as at rest or focused; text `--ink`.
- Disabled: text `--ink-ghost`, the rest look under the pointer (D107).
- Floating (Map): the overlay glass, `--shadow-sm`, a solid edge; on focus the focus fill laid over the glass.
- Bare (Cmd+F/K, inline tag): no box; the caret alone.
- Word (D13): unchanged.
- Reduced motion: the colour tweens stay at `quick` (rule 7).
- Both themes, measured by `text-fields.spec.ts`.

**Search field.** The above, plus the magnifier in `--ink-faint` on the text's middle. Nothing moves; results arrive as each list does today.

**Corners.** No motion. The shape is the same in every state.

**Button.** As D3: rest; hover `--surface-hover` over `quick`; pressed `--surface-active` and 0.5 px down; disabled `--ink-ghost` with no hover (D107); keyboard focus `--focus-ring`. Text: a hover wash over `quick`. Small round: a circular wash. Both themes.

**Select.** Rest; hover `--surface-hover` and `--rule-strong`; focus an `--accent` edge with no glow, at once (rule 6); disabled as the button.

**Empty state.** Arrives and leaves with its list, with no motion of its own (rule 2).

## Verification

**Tests written with the change:**
- `src/components/buttons/TextInput.test.tsx`, `Button.test.tsx`.
- `src/styles/building-blocks.test.ts` (fields, buttons, selects, empty states), `src/styles/corners.test.ts`.
- `e2e/text-fields.spec.ts`, `e2e/corners.spec.ts`; `e2e/ink.ts` gains `oklabLightness`.

Each guard is shown to fail once on a scratch violation, then reverted. No item here is a bug fix, so none needs a test failing before the fix. The Graph field's corner on focus is the exception: `text-fields.spec.ts` check 5 fails on today's `main` (measured: 10 px → 6 px). Run it there first.

**Commands, the project's way** (`docs/testing.md`), in `packages/desktop`:

| Run | Expect | Takes |
|---|---|---|
| `pnpm test:guarded <the part's test files>` | all pass | seconds |
| Scratch build: `node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release` | `Aleph.app` in the scratchpad, never `release/` | ~1 min |
| `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/<specs> --workers=1` | the part's new spec and its list pass | 3–6 min a part |
| Phone (part 3): `xcodebuild -project packages/mobile/Aleph.xcodeproj -scheme Aleph -destination 'platform=iOS Simulator,id=<udid>' -derivedDataPath $SCRATCH/dd -parallel-testing-enabled NO test` | `✔ Test run with N tests`, none failing | 1–2 min |
| Full unit suite, `pnpm test:guarded --full`, once at the pass's end, **after asking Miguel** | all pass | ~25–40 s |

The full e2e suite runs only if Miguel asks (~40 min). Say each run's length before starting it. A subagent never rebuilds or relaunches Miguel's Aleph or installs on his iPhone; the main session does, after each part he will see.

## Risks and stop conditions

Stop and report when:
1. **The drawn caret** (D47) stands off its place inside a new `.input-box` (`drawn-caret.spec.ts` fails, or the caret shows under the picker's list). Report the spec's numbers; don't tune offsets by eye.
2. **A part 2 conversion changes a computed value** (height, font-size, corner, fill) that part 2 says stays. Report which; don't pick a new look.
3. **A field's focus edge reads under 0.07** against any ground in either theme, or a glow zone reads at 0.03 or over: the tokens don't hold there. Report the surface and the numbers.
4. **Painting cost.** Part 3's frame probe shows p95 up by more than 1 ms, or a frame over 33 ms the before run lacks, in any of its three cases. Squircle clips are paths where round ones are a fast case. Report before committing; the efficiency ledger (`docs/efficiency-audit.md`) takes the finding.
5. **Something round turns squircle** in a screenshot, or a squircle clamps into a shape that reads wrong (a 20–24 px box at `-md`). Add it to step 4's list only if it was round today; else report.
6. **The `:where(:focus-visible)` change** shows a ring with square corners on an element that had round ones (any rule setting `border-radius: 0` on a focusable element). List them and stop.
7. **A spec outside the lists fails** after a part. Check it on `main` in a worktree (`docs/testing.md`) before calling it this part's.
8. **Any copy change** a component would force (a placeholder, an empty line's words): leave the string, note it for `docs/plans/copy-rewrite.md`.
9. **`BUTTON_ROLES` would need a class this plan doesn't list.** That is a new building block; report it.

## Where it meets db33ac97 (the second UI and motion audit)

This pass sets the static building blocks: shape, material, focus, corners, and the guards that keep them. The audit then records every surface frame by frame against the seven motion rules, on the components this pass leaves. It should run after part 4, since the pass changes the look of every control the audit records. What they share: the field's focus tween and the button's press (named here, measured there), and the hover waves of the small buttons 4b unifies. The menu rows and chips this pass leaves as CSS are natural first fixes for the audit ("starting with rows and their menus", Miguel, 2026-11-14).

## Follow-ups to file (part 4's commit names them)

- `<MenuItem>`: one row for `.app-menu-item`, `.block-context-menu-item`, `.picker-item`, `.mention-autocomplete-item` and `.global-search-item`, shrinking `BUTTON_ROLES`.
- `<Chip>` as a component (D1 / audit R6).
- Keep page's native checkbox (`WebEmbed.tsx:244`) on the task checkbox's look.
- Import `tokens.css` and `global.css` before `App` in `main.tsx`, with a measured sweep of what that reorders.
- `search-setup-combinator` (the search setup's all/any toggle) onto `SegmentedControl`: a visible change, for a later pass (added 2026-11-22).
- `graph-controls-header` onto a shared disclosure header, if a second one appears (added 2026-11-22).
- `date-property-empty` (a placeholder span inside the date trigger) and `map-empty` (the Map's card) stand outside `<EmptyState>` by name in `ALLOWED_EMPTY_CLASSES`; they are not empty lines (found 2026-11-22).

## Open questions

None. Q1, a field's fill at rest, answered 2026-11-21: A.

---

## How it was planned

**What I measured and how.**
- I built `main` (c54d60e3) into `out/` and packaged it into my scratchpad, never `release/`. I drove it with throwaway Playwright specs (hidden window, `env -u ELECTRON_RUN_AS_NODE`), with no real pointer or keys, both themes.
- For the six fields Miguel named plus the Settings field, I read computed style and pixels at rest and on focus. The fills and ground came from `mainColour`; each edge was the pixel farthest from the fill in a strip across it; distances are OKLab.
- I then injected a candidate look and measured it the same way (the plan's table).
- On test boxes I measured squircle support and its interplay with borders, outlines, shadow rings, `overflow` clips and backdrop blur. I found the 1.84 factor by reading each corner's diagonal from the pixels.
- I scanned three menus, a picker, Cmd+F, every Settings section, Graph, Calendar and Tags for elements that are round only by clamping.
- The rest of the inventory comes from the CSS read in bundle order. That order is outliner, graph, pdf-viewer, primitives, tokens, global, and it explains the Graph field's corner jumping from 10 px to 6 px on focus.

**What I couldn't measure.**
- The Map over real tiles (stand-in tiles: water and land only).
- The PDF find field, the link menu and the date picker's field from pixels (CSS only).
- Hover-only buttons in the round scan.
- Squircle painting cost: part 3 measures it first.


**Estimate.** Part 1 one session. Part 2 half a session. Part 3 one session, with the phone build. Part 4 one to one and a half. About three and a half to four sessions in all.

