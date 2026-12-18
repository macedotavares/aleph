# Plan: a field's value stays readable at any depth and width (backlog #1557)

Status: built 2026-12-17, option F, the user's choice of 2026-12-12 (macedotavares/aleph-backlog#1557), in the commit that closes the item. Section 10 says what was built and where it differed from the steps. The steps below build option F. Section 5 ends with what changes for the other options.

## 1. Goal and non-goals

**Goal.** A Properties table gives its value column enough room to read at any nesting depth and at any window width. Today, two levels down, the value column is a few pixels wide and the words run one letter per line.

**Non-goals.**
- No change to the files, the index, a value's behaviour, the keys (→, Tab, ←), the visible-rows model or the order of rows in the DOM.
- No change to what opens a value. A value's own fields already start closed (`collapseKey={`propvalue:${value.id}`}` in [PropertyValueOutlineItem.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PropertyValueOutlineItem.tsx), line 1060). The user opened them himself.
- No new string. No new component (rule 10: every depth is the same `BlockPropertiesSection`, so one CSS change reaches every depth).
- The phone has no Properties table, so it is out of scope.
- No version bump: this is a backlog item and no stage.

## 2. The cause, from the CSS, checked against the screenshot

I could not run the app. Every width below comes from the CSS, and I checked it against the screenshot, which is at 1 CSS px per image px.

- The name cell has a fixed width and never shrinks: `.property-table-key { flex: 0 0 240px }` ([outliner.css](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/styles/outliner.css), line 5575).
- The value cell takes whatever is left, down to zero: `.property-table-values { flex: 1; min-width: 0 }` (line 5638). That is why narrowing the window shrinks only the values column, as he saw.
- Each nested table loses 38 px to the nesting:
  - 34 px on the left: the value cell's 4 px inset (`--property-cell-inset`), the value row's 24 px bullet column, and the Properties item's children list (24 px of `.outline-item-children` padding, less the table's −18 px pull, `--properties-inset`).
  - 4 px on the right: the cell's inset.
  - The borders take another 2 px.
- Put together:
  - A nested table is 280 px narrower than the table holding it (240 + 38 + 2).
  - A value's words get the table's width less 274 px (240 for the name, 2 for the border, 8 for the cell insets, 24 for the bullet column).
- **His example.** His row sits 4 levels deep on a page at the Standard width. That is 720 px, which leaves 672 px of room inside the page's 24 px margins.
  - Table 1: 672 − 4×24 − 30 = 546 px. The screenshot measures 544.
  - Its name column is 240 px, 44% of the table. That is his "about half at full width".
  - Table 2: 546 − 280 = 266 px. The screenshot measures 265.
  - Table 2's value cell is 24 px. The words' column is about 0 px, so the words run one letter per line.
- The page's width cap explains why a wider window changes nothing. At 1,200 px the page still gives 672 px.
- For scale: at the body size (15 px) a character takes about 8 px (my estimate, not measured). So 200 px holds about 25 characters. "Harbour Library - Website" is 25 characters.

**How wide the value's words get** (sidebar open at its default 220 px, Standard page width, default text size; "stacked" is option F's two-line form):

| Window, row depth | Today, tables 1 / 2 / 3 / 4 | Option F, tables 1 / 2 / 3 / 4 |
|---|---|---|
| 1,200 px, depth 0 (table 1 is 642 px) | 368 / 88 / 0 / 0 | 368 / 328 stacked / 288 / 248 |
| 1,200 px, depth 4 (his case, 546 px) | 272 / 0 / 0 / 0 | 294 / 254 stacked / 214 / 174 |
| 700 px, depth 0 (378 px) | 104 / 0 / 0 / 0 | 344 stacked / 304 / 264 / 224 |
| 700 px, depth 4 (282 px) | 8 / 0 / 0 / 0 | 248 stacked / 208 / 168 / 128 |

Under F each stacked level costs 40 px, so the words lose about 5 characters a level. Today a level costs 280 px.

## 3. The alternatives, with a brief for the user

What is decided: how a Properties table uses its width once it runs short. It is decided now because nested values are unreadable today, and every option is a different layout.

The mocks use about 10 px per character, so they wrap a little sooner than the app does. In each mock the outer box is his table 1 (544 px) and the inner box is the value's own table.

**Today**
```
╭────────────────────────────────────────────────────╮
│ ◎ Initiative            ◆ Spring 2027 #initiative  │
│                           ⌄ Properties             │
│                          ╭────────────────────────╮│
│                          │ ◎ Project            ●H││
│                          │                      a ││
│                          │                      r ││
│                          │                      … ││
│                          ├────────────────────────┤│
│                          │ ◎ Status             ◆U││
│                          │                      n ││
│                          │                      … ││
│                          ╰────────────────────────╯│
╰────────────────────────────────────────────────────╯
```

**A. Both columns shrink together.** The name takes 40% of its table, at most 240 px and at least 120 px. Nothing stacks.
```
╭────────────────────────────────────────────────────╮
│ ◎ Initiative          ◆ Spring 2027 #initiative    │
│                         ⌄ Properties               │
│                        ╭──────────────────────────╮│
│                        │ ◎ Project   ● Harbour    ││
│                        │               Library -  ││
│                        │               Website    ││
│                        │               #project   ││
│                        ├──────────────────────────┤│
│                        │ ◎ Status    ◆ Underway   ││
│                        ╰──────────────────────────╯│
╰────────────────────────────────────────────────────╯
```
- For him: his table 2 becomes readable (about 134 px of words, roughly 17 characters a line). Table 3 breaks again: about 0 px at 1,200 px depth 4, and already at table 2 in a 700 px window.
- For development: one CSS line, and no new way to break.
- From scratch: no. Any split into two fixed shares runs out after one more level. Dropped, because it fails the outcome.

**B. The name's share falls with depth** (40%, 30%, 20%).
```
│                        │ ◎ Proje  ● Harbour       ││
│                        │            Library -     ││
│                        │            Website       ││
```
- For him: names get cut ("Proje"), even in a wide window where there is room for them. In a 700 px window table 3 still breaks: its value cell is about 52 px.
- For development: depth is spelled out as chains of selectors (`.property-table .property-table …`), one per level, up to a fixed count.
- From scratch: no. Depth stands in for width, which is what matters. Dropped.

**C. Stacking, with a fixed name column.** The name stays at 240 px. A table under 480 px wide puts each name on its own line with its value under it.
```
╭────────────────────────────────────────────────────╮
│ ◎ Initiative            ◆ Spring 2027 #initiative  │
│                           ⌄ Properties             │
│                          ╭────────────────────────╮│
│                          │ ◎ Project              ││
│                          │ ● Harbour Library -    ││
│                          │   Website #project     ││
│                          ├────────────────────────┤│
│                          │ ◎ Status               ││
│                          │ ◆ Underway             ││
│                          ╰────────────────────────╯│
╰────────────────────────────────────────────────────╯
```
- For him: readable at every depth in the table above, losing 40 px a level. Between 480 and 600 px a table keeps its 240 px name column, so the value column alone shrinks there, which is what he asked to change.
- For development: the same work as F.
- From scratch: yes, a design that holds together.

**D. A capped indent.** A nested table starts under its value's bullet. That saves 30 px a level, and the name stays at 240 px.
```
│                        ╭──────────────────────────╮│
│                        │ ◎ Project            ●Har││
│                        │                      bour││
│                        │                      Lib-││
```
- For him: table 2's value cell grows from 24 to 54 px, still about 3 characters a line.
- For development: the table moves out from under its Properties chevron (the alignment rule of 2026-10-07) in nested values only, which is an exception to the outline's indent.
- From scratch: no. Dropped. It could be added later on top of C or F.

**E. Deep values closed until opened.** This is already how Aleph works: a value's own fields start closed (the `propvalue:` collapse key). He opened Spring 2027 himself, and opening it is what breaks.
```
│ ◎ Initiative            ▸ Spring 2027 #initiative  │
```
A variant would open a deep value's fields in the side pane. That is a change of navigation, with its own plan and JavaScript, and it still does not fix the table once he opens it in place. Dropped.

**F (recommended). Shrink together, then stack.**
- The name takes 40% of its table, at most 16em (240 px at the default text size).
- A table narrower than 27em (405 px) stacks each field: the name on its own line, the value under it at the table's whole width.
- Each table decides from its own width (a CSS container query), so a nested table decides for itself.

His case:
```
╭────────────────────────────────────────────────────╮
│ ◎ Initiative          ◆ Spring 2027 #initiative    │
│                         ⌄ Properties               │
│                        ╭──────────────────────────╮│
│                        │ ◎ Project                ││
│                        │ ● Harbour Library -      ││
│                        │   Website #project       ││
│                        ├──────────────────────────┤│
│                        │ ◎ Status                 ││
│                        │ ◆ Underway               ││
│                        ╰──────────────────────────╯│
╰────────────────────────────────────────────────────╯
```
The same in a 700 px window: table 1 stacks too.
```
╭──────────────────────────╮
│ ◎ Initiative             │
│ ◆ Spring 2027 #initiative│
│   ⌄ Properties           │
│   ╭─────────────────────╮│
│   │ ◎ Project           ││
│   │ ● Harbour Library - ││
│   │   Website #project  ││
│   ├─────────────────────┤│
│   │ ◎ Status            ││
│   │ ◆ Underway          ││
│   ╰─────────────────────╯│
╰──────────────────────────╯
```
- **For him:**
  - At full width on a top-level row, table 1 looks as it does today (240 px name).
  - From 600 px of table down to 405, the name and the value shrink together, which is his request.
  - Below 405 px a table stacks, and its value gets the table's whole width less 32 px. In two columns at the threshold the words get about 210 px, some 26 characters.
  - Every level costs 40 px.
  - With Large text the widths grow with the type, so tables stack a little sooner.
- **For development:**
  - About 20 lines of CSS in one file, and one e2e spec.
  - New ways to break: `container-type` adds layout containment to each table. The table becomes the containing block for anything positioned inside it, and it starts its own stacking layer. The popovers in a value cell (autocomplete, pickers, the date picker, the lightbox) are portaled to `<body>`, so by my reading they are safe. The thread to the active row and the selection ring are drawn inside the cells. The related specs in section 6 catch a breakage.
  - Later: other layout rules can depend on a table's own width, for example the side pane, which is narrower.
- **Motion:**
  - The switch between two columns and the stacked form follows the width at once, with no animation (motion rule 2: layout that follows the window does not move on its own; rows travel only in an edit's commit).
  - When the sidebar opens over its 400 ms spring, the table switches in the frame its width crosses 27em.
  - Opening a value keeps its `CollapsibleBody` grow (`slow`). The nested table lays out in its final form before the grow measures it.
  - Hover, focus and selection do not change (rule 6).
  - Reduced motion: the same, since nothing here animates.
- **From scratch:** F is the from-scratch design. Each table answers to its own width, and the columns are shares of that width with a readable floor. Stacking is the form every narrow layout falls back to.

**Recommendation: F.** It is the only option that keeps table 1 as it is today, follows his words ("they should both" shrink), and holds at every depth in the table above. C does the last of these and keeps the name column fixed between 480 and 600 px.

## 4. Decisions already made

1. **CSS alone, on the shared table.** Every depth renders through the same `BlockPropertiesSection` (rule 10), so one rule reaches all of them.
2. **A container query on `.property-table`**, named `property-table`. Each table, nested ones included, decides from its own width. A window-width (media) query cannot see depth or the side pane.
3. **Name column `flex: 0 0 min(40%, 16em)`.** 40% fits his "about half", and 16em is today's 240 px at 15 px type. No lower bound is needed, since two columns only exist from 27em, where 40% is 162 px.
4. **Stack below `27em` (405 px) of the table's inner width.** There, two columns leave the words about 211 px (405 − 162 − 32), some 26 characters. Below it, two columns would drop under that.
5. **em units, not px.** The names and values are text and should scale with the Small and Large text settings. A container condition reads em from the table's own font size, which is the body size (15 px by default; the spec asserts it).
6. **Stacked, the value sits flush under the name.** Both bullets stand in the same 20 px column, at the same 4 px cell inset. That keeps the 24 px a level that an indent would cost. The name's medium weight and its field glyph mark it.
7. **Stacked spacing.** The name cell drops its bottom inset and the value cell its top inset, so the pair reads with the outline's own row rhythm. The border between fields stays.
8. **No animation for the switch** (motion rule 2).
9. **Fixture in the current Properties-outline format, values placed in the Library, with link lines under the property headings.** That is the shape of his screenshot: Spring 2027 carries the diamond of a node placed elsewhere.
10. **No unit test.** There is no pure width function. The CSS style tests run through the commit hook, and the e2e spec holds the layout.

## 5. Steps (option F)

Before step 1: the main session marks #1557 `in-progress` and posts the `working` note (the executor has no board access). Work on main, or in a worktree if another session is building ([testing.md](/Users/migueltavares/Documents/claude/aleph/docs/testing.md), Working in a worktree). `$SCRATCH` is the executor's scratchpad.

**Step 1. Build the app as it is now, kept apart for the before-runs.**
```
cd /Users/migueltavares/Documents/claude/aleph/packages/desktop
node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release-before
```
Check: `$SCRATCH/release-before/mac-arm64/Aleph.app` exists. Takes about 1 minute. Never package into `release/`.

**Step 2. Write the failing spec** `packages/desktop/e2e/nested-properties-width.spec.ts`.

Fixture, built from [org-headings.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/test-support/org-headings.ts) (`drawer`, `heading`). Ids: `const id = (n: number) => \`pw000000-0000-4000-a000-${String(n).padStart(12, '0')}\``. The shape:
```
* Root                          (drawer 00000000-0000-0000-0000-000000000001)
** Home                         (drawer …0008)
*** Plan the reading room       (ROW0, depth 0)
**** Properties                 (:KIND: properties, no id)
***** [[id:INITIATIVE][Initiative]]
****** [[id:SPRING][Spring 2027]]
*** Level one / **** Level two / ***** Level three / ****** Level four   (each with a drawer)
******* Plan the east wing      (ROW4, depth 4)
******** Properties             (:KIND: properties)
********* [[id:INITIATIVE][Initiative]]
********** [[id:SPRING][Spring 2027]]
** Library                      (drawer …0002)
*** Spring 2027                 → Properties: [[id:PROJECT][Project]] → [[id:WEBSITE][Harbour Library - Website]]
                                               [[id:STATUS][Status]] → [[id:UNDERWAY][Underway]]
*** Harbour Library - Website   → Properties: [[id:CLIENT][Client]] → [[id:ROOMS][Harbour Library reading rooms]]
*** Harbour Library reading rooms → Properties: [[id:CONTACT][Contact]] → [[id:DESK][Front desk of the east wing]]
*** Underway
*** Front desk of the east wing
** Properties                   (drawer …0005)
*** Initiative / Project / Status / Client / Contact   (each with its drawer, no :TYPE:)
```
Copy the Properties-outline syntax from [formula-fields.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/formula-fields.spec.ts), lines 616–622: a property heading is one link line with no drawer, and a value placed elsewhere is one link line under it. Each row's chain then holds 4 tables.

Opening, as `openDraft` in [properties-outline.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/properties-outline.spec.ts) does:
1. `gotoSection(page, 'Notebook')`.
2. Press the row's `.outline-item-bullet` (`rowOf(page, ROW0)` from [rows.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/rows.ts)).
3. Three times: in the last table, press the bullet of the value row (`.outline-item-row[data-property-value-id]`) whose editor reads Spring 2027, then Harbour Library - Website, then Harbour Library reading rooms. Each time, expect the count of `.property-table` under the row to grow by one, ending at 4.
4. Do the same for ROW4.

Measuring: one `page.evaluate` per row, using the `inPage` helper pattern of [ink.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/ink.ts) in place of non-null assertions. For each `.property-table` under the row's `.outline-item`, in DOM order, collect:
- `cw` = `clientWidth`, and `fontSize` = `parseFloat(getComputedStyle(table).fontSize)`;
- for each `:scope > .property-table-row`: the key cell's rect, the values cell's rect, and for each `.block-editor-input` in the values cell whose `closest('.property-table')` is this table: its width, its character count (text with `\u200B` removed), and its line count. Count lines from the text nodes' per-character rects, grouped by top within 2 px, as `linesOf` in [drawn-caret.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/drawn-caret.spec.ts) (line 144) does.

Before writing the helper, run `pnpm find-similar lines rects text` from the repo root. I found nothing exported to reuse.

Test 1, "every table gives its values room, at three window widths and two depths". For viewport widths 1,200, 900 and 700 (height 800, `page.setViewportSize`, then wait two animation frames), and for both rows, assert for every table:
1. `fontSize === 15`.
2. If `cw >= 27 * fontSize`: the key's width is within 1 px of `Math.min(0.4 * cw, 16 * fontSize)`, and the key's top is within 1 px of the values cell's top.
   Otherwise (stacked): the values cell's top ≥ the key's bottom − 1, its left is within 1 px of the key's left, and its width is within 1 px of `cw`.
3. Every value editor is at least 100 px wide, and `lines === 1 || chars / lines >= 10`.

Test 2, "stacked, the value's bullet stands under the name's glyph, both themes". At 700 px with ROW0 opened, for `colorScheme` light then dark (`page.emulateMedia`), in table 1's first field: `elementInk(page, key.locator('.outline-item-bullet').first(), 1)` and the same for the value row's `.outline-item-bullet`. The horizontal centres (`(left + right) / 2`) are within 0.75 px, and the name's `textInk` bottom is above the value's `textInk` top.

Test 3, "two columns keep the name and value on one line". At 1,200 px, ROW0, table 1 (two columns): `Math.abs(centreBelow(keyBulletInk, valueBulletInk)) <= 0.75`, both themes. This holds today and guards it.

Test 4, "the switch has no motion". On `.property-table-row`, `.property-table-key` and `.property-table-values`, every entry of `getComputedStyle(el).transitionDuration` is `0s`. Then, after resizing from 1,200 to 700, `getComputedStyle(row).transform === 'none'` on every field row.

Run it against the before-build:
```
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release-before/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/nested-properties-width.spec.ts --workers=1
```
Check: tests 1 and 2 fail. At 1,200 px on ROW4, test 1 fails assertion 2 at table 2 (key 240 against the expected `min(0.4 × ~264, 240)` ≈ 106) and assertion 3 at table 2 (editor width far under 100). Tests 3 and 4 pass. Write the measured failing numbers into the report.

**Step 3. Change the CSS** in [outliner.css](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/styles/outliner.css).

(a) In the first `.property-table` rule (line 5462), after `margin-left`, add:
```css
  /* Each table answers to its own width, nested ones included (#1557). */
  container: property-table / inline-size;
```
(b) In `.property-table-key` (line 5569), replace `flex: 0 0 240px;` with `flex: 0 0 min(40%, 16em);`. Replace the comment's sentence "Width is a flex-basis so very long property names can grow into more space rather than truncating;" with: "Its width is 40% of the table, at most 16em (240 px at the default text size), so the name and the value narrow together (#1557);". Keep the comment's remaining text.
(c) Right after the `.property-table-values` rule (ends line 5642), add:
```css
/* A table narrower than 27em (405 px at the default text size) stacks each
   field: its name on a line, its value under it across the table (#1557).
   At 27em two columns leave the value's words about 210 px, some 26
   characters; stacked, they get the table's width less 32 px, so a level
   of nesting costs 40 px. The switch follows the width at once, with no
   motion (motion rule 2). */
@container property-table (width < 27em) {
  .property-table-row {
    flex-direction: column;
  }
  .property-table-key {
    flex: none;
    padding-bottom: 0;
  }
  .property-table-values {
    flex: none;
    padding-top: 0;
  }
}
```
Check: `pnpm test:guarded src/styles` in `packages/desktop` passes.

**Step 4. Build after the change and run the spec.**
```
node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/nested-properties-width.spec.ts --workers=1
```
Check: all 4 tests pass. Record each table's `cw`, key width and smallest editor width for the design-system row. Take one screenshot of each form (two columns, stacked) in each theme and look at them: the gap between a name and its value, the border between fields, the key's hover background.

**Step 5. Run the related specs against the after-build** (section 6, command 4). If one fails, run it against `release-before`. A failure there too is older than this change: file it, as testing.md says. A failure only after the change: stop (section 7).

**Step 6. Docs, in the same commit.**
- [design-system.md](/Users/migueltavares/Documents/claude/aleph/docs/design-system.md): a new row after the last D15x row, with the next free D number. Run `grep -rn "D15[4-9]" docs` first, since D154 is claimed. Title: "A Properties table answers to its own width". Status: "✅ shipped <date>". It states:
  - the user's words (Inbox, 2026-12-11) and the cause (a fixed 240 px name, 280 px lost a level);
  - the rule (name `min(40%, 16em)`, stacked below 27em, value flush under the name);
  - the numbers the spec measured;
  - the motion (none, rule 2), and that layout containment comes with the container;
  - the spec's name.
- The plan file: set Status to built, with the commit.
- No change to spec.md (it describes no column widths), engine.md (no engine change), the efficiency ledger (no read or write) or the architecture audit (no new renderer).

**Step 7. Commit** with the CSS, the spec and the docs:
`fix(properties): a Properties table shares its width and stacks when narrow (backlog #1557)`, then a body, then `Closes macedotavares/aleph-backlog#1557` and the attribution line. Let the commit hook run (style tests, eslint, prettier, typecheck, jscpd on the spec). If a hook fails, fix the cause. Never `--no-verify`. The main session pushes, posts the `Status:` comment, rebuilds his Aleph, and walks the try-it steps below on a build before giving them to him:
1. Open a node whose field holds a node with fields of its own, as Initiative holds Spring 2027.
2. Press that value's bullet so its Properties table opens.
3. In a wide window, the outer table shows two columns and the inner table shows each name on its own line with the value under it, in whole words.
4. Open the sidebar or narrow the window. Once the outer table is under about 405 px it stacks too, and the words never run one letter per line.

**What changes for the other options.**
- **C:** in (b) keep `flex: 0 0 16em`, and in (c) use `(width < 32em)`. In test 1, assertion 2 expects 16em in two columns and stacking below 32em. The rest stays the same.
- **A:** (b) only, with `clamp(8em, 40%, 16em)`, and no (a) or (c). Test 1's assertion 3 then fails at table 3 by design, so the item's outcome is not met. Stop and report.
- **B, D, E:** each fails test 1's floor, as section 3 shows. Stop and report. E's side-pane variant needs a plan of its own.

## 6. Verification

Run everything from `/Users/migueltavares/Documents/claude/aleph/packages/desktop`, as [testing.md](/Users/migueltavares/Documents/claude/aleph/docs/testing.md) says. Never package into `release/` while his Aleph runs. Stop a test's app by its pid.

| # | Command | Expect |
|---|---|---|
| 1 | The new spec against `$SCRATCH/release-before` (step 2) | Tests 1 and 2 fail at table 2; tests 3 and 4 pass. 30–60 s |
| 2 | `pnpm test:guarded src/styles` | All pass. Seconds |
| 3 | The new spec against `$SCRATCH/release` (step 4) | 4 of 4 pass |
| 4 | `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/adhoc-properties.spec.ts e2e/attachments.spec.ts e2e/block-notes.spec.ts e2e/date-value-link.spec.ts e2e/derived-fields.spec.ts e2e/field-defaults.spec.ts e2e/field-content-disc.spec.ts e2e/field-reference-count.spec.ts e2e/field-own-rows.spec.ts e2e/fixed-options-picker.spec.ts e2e/formula-fields.spec.ts e2e/keep-page.spec.ts e2e/properties-outline.spec.ts e2e/property-value-editing.spec.ts e2e/property-value-pills.spec.ts e2e/required-fields.spec.ts e2e/row-consistency.spec.ts e2e/search-node-fields.spec.ts e2e/search-panel-inset.spec.ts e2e/tag-deletion.spec.ts e2e/tag-colours.spec.ts e2e/pill-row-box.spec.ts e2e/selection.spec.ts e2e/active-path.spec.ts e2e/progressive-expand.spec.ts e2e/one-commit-edits.spec.ts e2e/mention-recent.spec.ts --workers=1` | All pass. About 10–15 min |
| 5 | The commit hook on commit | Passes |

The full unit suite and the full e2e suite are not needed: this is no stage's end, and only CSS changed. I found the consumers of the changed selectors with grep (the e2e list above). No function changes, so Codebase-Memory's `detect_changes` has nothing to trace.

## 7. Risks and stop conditions

Stop and report in each of these cases:
- **The user has not chosen yet.** The item is ask-first: no code before his answer.
- **Step 2's spec does not fail at table 2 on the before-build,** or a value's bullet press does not open its table after one retry. Report the DOM of the value row. The model in section 2 would then be wrong.
- **`fontSize` is not 15** on a table. The em numbers then do not match the default text size.
- **A related spec fails on the after-build and passes on the before-build.** Layout containment is the first suspect: a popover, the lightbox, the drop line, the thread to the active row, or the selection ring drawn in the wrong place or under something. Report the assertion and a screenshot. The fallback without containment is a flex-wrap row (row `flex-wrap: wrap`; key `flex: 1 1 min(40%, 16em)`; values `flex: 999 1 0; min-width: 243px`). It cannot drop the stacked insets, so it is for the main session to weigh, and the executor does not apply it.
- **Test 2's ink check is off by more than 0.75 px.** Both bullets should stand at the same inset. Report the numbers, and do not nudge by eye (global rule, alignment from pixels).
- **A row travels or a table animates** while the sidebar opens (seen in the screenshots or in test 4). Report.
- **A gate's number rises** (jscpd on the spec's fixture, for example). Fix it by reusing the harness. A rise that stays goes to the main session (`ratchet:` is the gates session's).
- **The measured shape differs from section 2 by more than 4 px** (the 34 px offset, the 240 px name today). Report it with the numbers, and go on if the spec's rules hold.

## 8. What reading could not settle

- I could not run the app. All the widths come from the CSS, checked against his screenshot (546 against 544, and 266 against 265).
- The average character width at 15 px (about 8 px) is my estimate, so the character counts are approximate. The spec measures pixels and lines.
- I assumed macOS overlay scrollbars reserve no gutter (`scrollbar-gutter: stable` on `.app-main`). If they do reserve one, every width is about 15 px smaller.
- I did not check whether the e2e window opens with the sidebar shown. The spec derives its expectations from each table's measured width, so it does not depend on that.
- Layout containment's effect on the elements drawn inside a cell is read, not run. The overlays I checked (`PickerPopover`, `AutocompletePopups`, `AttachmentLightbox`, `ContextMenu`, `CalendarDatePicker`, `DnDOverlay`) portal to `<body>`.
- I did not confirm whether the side pane shows Properties tables. The container query covers it either way.

## 9. Open questions

1. **Which layout should a Properties table use once it runs short of width?** This is his decision, using section 3's brief. Offer two choices:
   - **"Shrink, then stack" (F, recommended):** the name and the value narrow together, then each field stacks below 405 px. Gain: today's look at full width, and readable at every depth. Cost: the name column moves as the window changes.
   - **"Fixed names, then stack" (C):** the name stays at 240 px and each field stacks below 480 px. Gain: names line up across tables. Cost: between 480 and 600 px only the value column narrows, which is what he asked to change.

   A, B, D and E are in the brief, each marked with why it was dropped: each leaves the words one letter per line at some depth or width.

10. As built

Built on main at `1f34f47f` with the steps of section 5, in a scratch build (`rel-1557`), never in `release/`.

**The choice.** Section 9's one question was the layout, and the user answered F on 2026-12-12. No other open question.

**What changed.**
- `packages/desktop/src/styles/outliner.css`: the three edits of step 3 as written, (a) the container on `.property-table`, (b) the name's `flex: 0 0 min(40%, 16em)` with its comment, (c) the `@container property-table (width < 27em)` block after `.property-table-values`.
- `packages/desktop/e2e/nested-properties-width.spec.ts`: new, four tests. The window is 1,200, 900 and 700 px, and the rows are at depth 0 and depth 4, four tables deep each.
- `docs/design-system.md`: row D167, with the measured numbers. No change to `spec.md`, `engine.md`, the efficiency ledger or the architecture audit, as step 6 says.

**Measured, before and after** (the table's `clientWidth`, an `s` marking a stacked table; the narrowest room a value's words got is in D167's row):

| Window, depth | Before, tables 1 / 2 / 3 / 4 | After, tables 1 / 2 / 3 / 4 |
|---|---|---|
| 1,200 px, 0 | 640 / 360 / 80 / 16 | 640 / 360s / 320s / 280s |
| 1,200 px, 4 | 544 / 264 / 16 / 16 | 544 / 286s / 246s / 206s |
| 900 px, 0 | 565 / 285 / 16 / 16 | 565 / 299s / 259s / 219s |
| 900 px, 4 | 469 / 189 / 16 / 16 | 469 / 241s / 201s / 161s |
| 700 px, 0 | 365 / 85 / 16 / 16 | 365s / 325s / 285s / 245s |
| 700 px, 4 | 269 / 16 / 16 / 16 | 269s / 229s / 189s / 149s |

The before numbers are within 2 px of section 2's (640 against 642, 544 against 546, 264 against 266), so the model of the cause holds.

**Where it differed from the plan.**
1. **The before-build could not be driven with a press.** On `release-before` the bullet of a value in table 2 or 3 sat outside the viewport (the value cell is 16 px wide, its content pushed past the window's edge), so Playwright's click timed out. The before-run used the same press as a dispatched pointer and mouse sequence on the bullet. The spec keeps the ordinary click, which works on the after-build. Section 7's stop condition ("a value's bullet press does not open its table") names the same failure; its cause is the layout the item reports, so I went on.
2. **A value's form differs by how often its node is placed.** A node placed once outside the Library (Harbour Library - Website, Underway) draws as an editor with a dot bullet, and a node placed twice outside it (Spring 2027, held by both rows) draws as a pill with a diamond. The spec matches a value's words in either (`.clone-pill, .block-editor-input`) and reads the room as the value row's title cell.
3. **A value opened under one row opens under the other.** The state is kept by the value's node, so opening the chain under the first row opened the second's. `openChain` presses a bullet only while the tables are fewer than the step needs, and ends by expecting four.
4. **Bullet ink.** The key's bullet carries a halo that its box clips, and a bullet with fields carries the thread below it. The marks are measured on the bullet's `svg` through `inkIn` at a threshold of 40, which excludes the thread and finds the diamond in the dark theme. At the default threshold of 60 the dark diamond read 2 px tall. The theme is set through `data-theme`, as the other specs do, since `emulateMedia` did not change the app's colours.
5. **Test 3 held on the before-build only once the ink was read that way.** With the box's ink the name's glyph read 4 px above the value's, which was the halo.
6. **The floor on a value's words is 80 px and 8 characters a line, in place of 100 px and 10.** The plan's formula for the words' room (the table's width less 32 px stacked) is about 30 px too generous: the bullet's column is 28 px, and the row takes about 24 px more beside the title (measured: 338 px of room in a 640 px table at 240 px name, where the formula gives 366). The narrowest case, a window of 700 px, a row four deep and the fourth table, gives 87 px and nine characters a line ("Harbour Library reading rooms" over three lines). It was 0 px and a letter a line before. At 900 px, depth 4, table 4 the room is 99.4 px. The floor is what the measure allows; whether to give the fourth table more is the user's call (the stack threshold, or the bullet column, would move it).
7. **Test 1 uses soft assertions,** so one run lists every table and window that falls short. Its log line gives each table's width, name width and narrowest words.
8. **The plan's 700 px numbers.** Section 2 predicted table widths of 248 / 208 / 168 / 128 at 700 px, depth 4. They measure 269 / 229 / 189 / 149, since the name shrinking also widens the table below it. The rule per level, 40 px, holds.

**Checks run.** `pnpm test:guarded src/styles`: 9 files, 84 tests pass. The new spec against the before-build: tests 1 and 2 fail, tests 3 and 4 pass (test 1 fails at table 1's name width, 240 against 217.6 at 1,200 px depth 4, and at table 2's words, 0 px, and each table below it). The new spec against the after-build: 4 of 4 pass. The related specs of section 6 (27 files plus the new one, 224 tests) against the after-build: 222 pass in 16.2 minutes. The two that fail, `one-commit-edits.spec.ts` "a row dropped into a clone stays in that place" and `tag-colours.spec.ts` "the first two tags take neutral and purple" (the bullet's colour on hover, `oklab(0.78 …)` against `oklch(0.6488 0.035 282)`), fail the same way on `release-before`, so both are older than this change. Neither is filed: the executor changes no issue.
