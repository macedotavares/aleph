# A link to a named value in a formula draws as a pill (backlog #1653)

Planned 2026-12-17 from macedotavares/aleph-backlog#1653 and the user's words of that day ("minor issue: the selection wash is irregular. don't you think that inline variables deserve pills, just like formulas do? you can say no."), against `main` at `4ecd497a`. Nothing in the repository was changed while planning. The measurements came from a scratch build that also held another session's uncommitted edits to `src/lib/formula-assist.ts`; those edits touch the picker only. The examples are invented. The user's `Isto`, `Aquilo` and `Aqueloutro` are his own test words and serve as invented names. Read this beside `docs/plans/formula-field-chips.md` (D2, D10, D11, As built) and `docs/plans/fx5-formulas-in-a-sentence.md` (2.24).

**Run:** subagent · Plan: done · Plan doc: `docs/plans/formula-name-pills.md` · Executor: opus/medium · Axes: ambiguity low (this plan settles the look, the band and the scope), blast medium (`selection-atoms.ts` runs on every selection in the app; the stylesheet rules are scoped to a formula's text), breadth medium (one stylesheet, one helper, one unit test, two specs and a spec helper, three docs), verify high (pixels in both themes, one line and a wrapped formula) · Why: one CSS decoration of the existing pill plus one line in the selection's atom walk, held by pixel tests. The judgment is in reading the pixels, so it stays on opus.

## 0. Goal and non-goals

**What you get, in plain words.** In a formula, each link to a node draws as one soft pill: the node's name, then its value, faint, inside the same pill. A formula row being edited reads `total=⟦Isto 20⟧*⟦Aquilo 30⟧/⟦Aqueloutro 40⟧ → 15`. The pill sits on the same ground as a property's reference chip, so every name a formula reads looks like one family. A range selection across the formula is one even band, the line's height, with each pill washed whole inside it.

| Where | Today | After |
|---|---|---|
| A formula row being edited | `total=Isto 20*Aquilo 30/…`, each name underlined, its value faint after it, outside the line | `total=⟦Isto 20⟧*⟦Aquilo 30⟧/⟦Aqueloutro 40⟧`, each name and value one pill, no underline |
| A link to a page or a tag in a formula (`fees=SUM(Fees)`) | `Fees`, underlined | `⟦Fees⟧`, a pill with its name alone |
| A sentence's open formula (`we have {=Isto*2} left`) | `Isto 20` underlined, faint value after | `⟦Isto 20⟧` |
| A property's own formula at rest, a formula's page title | the name, underlined | `⟦Isto⟧`, a pill with no value (these places read no values today) |
| A property's reference chip (`⟦THIS │ Price⟧`) | its own chip | unchanged, apart from the band below |
| A formula row at rest | `total = 15` | unchanged |
| A range selection across any of these | the band, plus an underline along its lower edge under each name; a reference chip's band is shorter than the line, with notched corners | one band, the line's height, in every column, on every line of a wrapped formula |

`⟦ ⟧` stands for the pill's ground in these mocks.

Non-goals:

- **Nothing in the text, the file, the index or the main process changes.** The stored text stays `[[id:…][Isto]]`. No IPC channel, statement, migration, `LOAD_VERSION`, snapshot or `.org` fixture changes.
- **No new read.** The value is the one that already arrives as `data-formula-value` (`lib/formula-link-values.ts`). Only a formula row being edited and a sentence's open formula read values today, and that stays so. A formula's page title and a property's formula at rest show pills with names alone.
- **The DOM doesn't change.** A pill stays `span.inline-link`. No wrapper and no new component.
- **No new key behaviour.** The caret crosses a pill in one press and Backspace takes it whole, as for every link pill today. No selected state (section 6, question 2).
- **The phone doesn't change.** It shows no formula editor (`formulaTitle` in the snapshot).
- **No new string, no catalogue gesture, no budget run.**
- **The plain-label surfaces stay as they are** (field-chips D14): `GroupHead`, `PillWidget`, Search results, crumbs.

## 1. Read and measured (2026-12-17)

**The code today.**
- A link in a formula is the ordinary pill: `buildPill` (`src/lib/editor-dom.ts` line 353) and `linkHtml` (`src/lib/render-links.ts` line 345) make `<span class="inline-link" contenteditable="false" data-link-id="…">label</span>`. In a formula's text, `formulaTextParts` (`lib/formula-field-dom.ts`) draws each link through those builders.
- `linkValues` (`lib/formula-link-values.ts`) sets `data-formula-value` on each link while a formula row is edited (`useRowFormula.tsx`, `useLinkValues`) and in a sentence's open formula (`lib/inline-formula-live.ts`). It sets none inside a reference chip (`inFieldBrackets`). It sets none when the value repeats the label or is empty (`linkValueText`). So a link to a page with rows, a tag or a plain number row whose label equals its value gets no value. A pending value shows `…` and an error its token.
- `outliner.css` lines 627 to 660: `.block-title-cell.is-formula .inline-link[data-formula-value]` and `.inline-formula.is-open .inline-link[data-formula-value]` swap the link's hairline for an underline and draw the value in `::after` as an `inline-block`, so the underline skips it.
- The base pill, `.inline-link` (line 2118): accent ink (`--link-ink` with a tag's tint, D52), a 1 px hairline `border-bottom` and `padding-bottom: var(--link-pad)` (1 px), `user-select: none`, `cursor: pointer`.
- A selection's band (D56): `useSelectionAtoms` marks each atom a selection covers with `data-in-selection` (`lib/selection-atoms.ts`). A link takes a positioned `::before`, `1lh` tall (line 2650). A link that wraps (`'wrapped'`) takes `background-image` over its own box (line 2667). A reference chip and a file chip take `background-image` over their box (line 2635).
- `atomsInRange` already skips a pill inside a closed reference chip. It does not skip a pill inside a closed sentence formula, whose children only hide when a value is painted.
- A press on a link inside the formula being edited opens its node (`useLinkClickHoist`, from `useRowPointer.tsx` line 372). Pointing (`lib/formula-pointing.ts`, `pointedAt`) ignores presses in the formula's own row.
- Copy (`copiedSelection`, `editor-dom.ts` line 778) writes `serializeEditorDOM` of the selection, so a pill copies as `[[id:…][label]]`. Rename following (`useAutoRenamePills`) finds `.inline-link[data-link-id]`. Caret offsets, `serializeEditorDOM`, `formulaShownText` and `formulaStoredText` (`lib/formula-text.ts`) and `inline-formula-dom.ts` all read the pill's text, which is its label. None of them reads CSS.
- The grow-to-line rule already exists for highlights: `.em-highlight` (D47) and `.suggestion-row-hit` (D88) set `padding-block: max(0px, calc((1lh - 1em * var(--font-text-box)) / 2))`. `.hoist-title` sets `--font-text-box` to the title face's (line 7533).
- File sizes: `e2e/formula-in-a-sentence.spec.ts` has 948 lines against the 1,000-line limit. `e2e/formula-field-chips.spec.ts` has 724, `src/lib/selection-atoms.ts` 60 and its test 86. `outliner.css` is held by no size ceiling.

**A probe of the band** (a throwaway spec in the planner's scratchpad, on a scratch build, in a formula row `total=Isto*Aquilo/Aqueloutro` reading three named formulas `Isto=20`, `Aquilo=30`, `Aqueloutro=40`, while edited):
- **Today the band's height is even.** In every CSS-pixel column (text, names, values) it runs 22.5 px from the line's top on a 22.5 px line, in both themes. This held for a whole selection set in code, a mouse drag across, Shift+Cmd+→, nine Shift+→, Cmd+A, four Option+Shift+←, a triple press, and at text sizes Large (a 25.5 px line) and Small (21 px). A drag that ends mid-name stops at the pill's edge, cleanly.
- **What breaks the band visually today** is each name's underline, drawn along the band's lower edge under the names and absent under the values and operators. That is the likeliest reading of "irregular". The probe could not reproduce an uneven band height. Section 6, question 3 covers the case where his screenshot showed something else.
- **Candidate looks, as CSS injected into the same build:**
  - The pill, its band over its own box (the reference chip's rule today): in the pills' columns the band ran 21.5 px from 1.5 px below the line's top, with notches at the rounded corners. That is irregular, and the reference chip has the same flaw today (its box is 19.50 px, D159).
  - The pill with the link's positioned `::before` band: the band's extent was even, but the pill's ground painted over the band. An inline element's own background paints after its negative-z children, so each pill read as a pale hole.
  - **The pill grown to its line while covered** (the highlight's rule) with the band over its ground: 22.5 px from the line's top in every column, both themes. On a formula narrowed to wrap onto two lines, each line's band was whole. Inside the band a pill reads 0.047 OKLab deeper than the text's band (the band over its ground, as D56 lays it over a chip's fill).
- **The pill at rest:** box 19.50 px tall (the reference chip's, D159). Ground 0.051 (light) and 0.048 (dark) OKLab from the row's ground. The faint value's ink is 0.304 and 0.269 from the pill's ground. For scale, a colour reads on its own from about 0.07, and the selection band is 0.115 and 0.21.
- **Tokens, resolved:** `--accent-wash` stands 0.050 and 0.049 from `--surface`. `--accent-wash-hover` stands 0.082 and 0.083, and 0.032 and 0.036 from `--accent-wash`, which is too faint to signal a hover.
- **A dead-key accent beside a pill** (CDP `Input.imeSetComposition` `~` then `ã`, then `Input.insertText`, after typing `&"` at the end of `total=Isto*Aquilo`): at the composition's end the two pills were taken out and put back as the same nodes (a MutationObserver saw them removed, and the nodes after were the same objects). They kept `data-formula-value`. The values were read again 300 ms later, and the file held `…[[id:…][Aquilo]]&"ã"`. A sentence's open formula behaved the same way.

**Baselines run once:**
- `pnpm test:guarded src/lib/selection-atoms.test.ts src/lib/formula-field-edit.test.ts src/lib/inline-formula-dom.test.ts`: 3 files, 27 tests passed, 1.3 s.
- E2E on the scratch build: `formula-rows`, `formula-in-a-sentence`, `formula-field-chips`, `formula-picker`, `formula-pointing`, `selection` and `pill-backspace` specs, 96 tests passed in 5.5 minutes.

**On the board:** note #1651 (a cloud session, branch `claude/trusting-bell-j2qh2p`, page icons, covers and a card's picture) may add rules to `outliner.css` and a design-system row. It names none of this item's files.

## 2. Decisions already made

### 2.1 The pill is the link pill, dressed by CSS in a formula's text
Every rule is CSS on `.inline-link` inside a formula's text. No new element and no wrapper.
- **Reason:** rule 10 (decorate, don't duplicate). A reference chip needed a wrapper because a reference spans several tokens (field-chips D2). A link is one token, and its pill is already one atomic box.
- **What this keeps working, by construction:** the DOM is unchanged, so caret offsets, `serializeEditorDOM`, copy, paste, rename following, the picker's offsets, pointing, `linkValues` and the shown and stored conversions read exactly what they read today.

### 2.2 The value stays a CSS decoration, inside the pill's box
The value stays in `::after`, drawn from `data-formula-value`. It is never text in the editor.
- **Reason:** the file never holds a result. As text, the value would enter `textContent`, the caret's offsets, copies and saves.
- **The band still covers it.** The band covers the pill's whole box, and the value lies inside that box (section 1).
- **It stays an `inline-block`.** Hover's line then stays under the name alone, as the value is a decoration and the name is the link. Name and value never split across lines: no break opportunity stands between them.

### 2.3 The look
- **Ground:** `--accent-wash`, the reference chip's ground (D159), so every name a formula reads looks like one family. The tint of a tagged node stays in the name's ink (D52). A tinted ground would read as a selected pill (D51) and would need a new mix.
- **Box:** corners `--radius-xs`, `--space-2` (4 px) of room at each side, no hairline (`border-bottom: none`, `padding-bottom: 0`), `box-decoration-break: clone`, no vertical padding. The box is then the glyph box, 19.50 px at the 15 px body size, the reference chip's own, and the line keeps its height.
- **Name:** the pill's ink as today: `--link-ink`, or the accent for an untagged node. A trashed target keeps its subdued ink and strike-through.
- **Value:** `--ink-faint`, `--space-1` (2 px) after the name, figures of one width, as today.
- **Reason for the ground:** the user named the formula's chips as the model, and D159's ground is that chip's. Section 6, question 1 asks whether he wants both grounds stronger.

### 2.4 Every link in a formula's text is a pill, with or without a value
A link to a named formula or a number row shows its value inside. A link to a page with rows, a tag, or a row whose value repeats its label shows its name alone (`linkValueText`, unchanged).
- **Reason 1:** the value arrives 300 ms after the typing pauses. If the shape depended on the value, a link would change from underline to pill in the middle of typing.
- **Reason 2:** one look for "this names a node" across the formula, as reference chips have.

### 2.5 Where it draws
The scope is `:is(.block-title-cell.is-formula, [data-formula-text], .inline-formula) .inline-link:not(.formula-field .inline-link)`. That covers:
- a formula row's editor (and a property's own formula row at rest, which shows its text);
- a formula in a property's value;
- a formula's page title (`FORMULA_TEXT_ATTR`);
- a sentence's formula, open, or closed with no value painted.

A reference chip's own pills stay its own (D159, inert). This is the set of places a reference chip draws (field-chips plan, section 1), so the two always appear together.

### 2.6 A selection's band: each pill and each reference chip grows to its line while covered
While covered (`data-in-selection`, `''` or `'wrapped'`), a formula's pill and a reference chip take:
- `padding-block: max(0px, calc((1lh - 1em * var(--font-text-box)) / 2))`;
- `border-radius: 0`;
- `background-image: linear-gradient(var(--selection), var(--selection))` over their ground.

The pill's positioned `::before` band stands aside (`content: none`).

- **Reason:** this is the highlight's rule (D47, D88): inline padding moves no text. The band then lies over the chip's fill as D56 lays it. The probe measured it even in every column, on one line and wrapped. A positioned band can't follow a wrap (D56), and a band over the glyph box alone stops 1.5 px short of the line at the top and the bottom, with notched corners.
- **Why the reference chip is in this item:** its band has the same notches today. The outcome's "one even band" holds for a formula only when every chip in it follows one rule.

### 2.7 An atom inside a closed chip takes no band of its own
`atomsInRange` skips an atom whose ancestor is `.formula-field:not(.is-open), .inline-formula:not(.is-open)`. Today it skips only the first.
- **Reason:** the closed chip takes the band once. A closed sentence formula with no painted value shows its text, and its pills would otherwise lay a second band over the chip's.

### 2.8 Hover and press
- **Hover:** the link's line appears under the name in `--link-tint, --accent` (`text-decoration-line: underline`, `text-underline-position: under`, `text-underline-offset: var(--link-pad)`), at once (motion rule 2). This is every link's hover ("the hairline fills in on hover", D52) and field-chips D10's "hairline transparent at rest, shown on hover". A trashed target shows no hover line.
- **Reason against a ground step:** a step to `--accent-wash-hover` measured 0.032 and 0.036, below what reads.
- **Press:** unchanged. A press opens the node; Cmd, Shift and Alt open it elsewhere or in place, as on every link. Pointing is unchanged. The pill is a link with one action, and the press already does it.

### 2.9 Keys, caret, copy, rename, composition: unchanged, and held by tests
- ← and → cross a pill in one press, and Backspace after it or Delete before it takes it whole. These are the browser's behaviour and `deleteLinkBeforeCaret`'s, as for every link amid text.
- A copy carries `[[id:…][label]]`.
- A rename of the node renames its pill's label.
- A dead-key accent beside a pill keeps the pill and its value (measured, section 1).
- Each gets an e2e case because the pill now carries a ground. Any regression there is a stop condition (section 5), never a change this plan makes.

### 2.10 A link to a clipping inside a formula draws no quote mark
The two `.inline-link[data-clipping]` rules gain the formula scope in their `:not()`.
- **Reason:** the mark's room is a transparent border and a mask, and they would cut the pill's ground. The pill's name already reads the clipping's label.

### 2.11 Efficiency
No new read or write path, no IPC call, no statement, no render. The value already arrives as `data-formula-value`. `atomsInRange` makes one `closest` call per atom at each `selectionchange`, as it does now. So no catalogue gesture is added and the budgets aren't run.

### 2.12 Tests live in a new spec with a shared band helper
- The new spec is `e2e/formula-name-pills.spec.ts`, because `formula-in-a-sentence.spec.ts` is at 948 of the 1,000-line limit.
- The band measurement lives in `e2e/selection-band.ts`, used by the new spec and by `formula-field-chips.spec.ts`, so jscpd sees no copy.

### 2.13 Copy and the design-system row
- No new string. `docs/copy-audit.md` gains no row.
- The design-system row takes the next free D-number at commit time (D166 today). The cloud's branch may take D166 first.

### 2.14 States and motion (for the design-system row)

| State | What shows | Motion |
|---|---|---|
| In a formula being edited, with a value | Ground, the name in the pill's ink, the value faint after it | None: typing is still (rule 1) |
| Value pending | `…` faint in the value's place | At once |
| Value arriving or changing (300 ms after a pause) | The value appears or changes inside the pill, and the pill widens | At once (rule 1), as the faint value does today |
| No value (a page, a tag, a label equal to its value; a page's title; a property's formula at rest) | Ground and name alone | None |
| Hover | The name's line in the tint or the accent | At once (rule 2) |
| Press | The node opens | As every link |
| Caret beside it | The caret at the box's edge, outside its room | As every atom |
| Covered by a selection | The box grows to its line, square corners, the band over its ground | At once (rule 6) |
| Removed (Backspace, Delete, a cut) | Gone, the text closes up | At once |
| Target trashed | Subdued ink and strike-through on the ground, no hover line | None |
| Reduced motion | The same | Nothing moves in any state |

## 3. Ordered steps

All in one commit at the end. Each step's check runs before the next step starts. Unit tests go through the guard (`pnpm test:guarded <files>` in `packages/desktop`), never plain `pnpm test`. Each e2e run is against a scratch build: in `packages/desktop`, `node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release`, about a minute, never into `release/`. Then `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test <specs> --workers=1`.

**0. Before starting.**
- Read the board's notes and `git status`.
- Post a `working` note naming `outliner.css`, `selection-atoms.ts` and its test, the three e2e files and the three docs. Put `in-progress` on #1653.
- Don't touch `src/lib/formula-assist.ts` or its test: another session holds uncommitted edits there.
- Run `git fetch` and read whether `claude/trusting-bell-j2qh2p` has landed on main. If it has, merge main first.

**1. The band helper and the two band tests, measured before any change.**
- New file `packages/desktop/e2e/selection-band.ts`, exporting one function:

  ```ts
  /** Each column of a formula row's text where a selection's band fails to cover its line: a CSS px column, from each line's first character to its last, must show the band 0.5 px inside the line's top and its bottom, and nothing above the first line. */
  export async function bandGaps(page: Page, editor: Locator): Promise<{ lineHeight: number; lines: number; columns: number; gaps: Array<{ line: number; x: number; where: 'top' | 'bottom' | 'above' }> }>
  ```

  How it measures:
  - Read in the page: `lineHeight` (`parseFloat(getComputedStyle(editor).lineHeight)`); the cell, `editor.closest('.block-title-cell')`, and its `paddingTop`; the first line's top, `cell.top + paddingTop`.
  - Read the editor's text fragments: `range.selectNodeContents(editor)`, then `range.getClientRects()`. Give each fragment a line number, `Math.floor((rect.top + rect.height / 2 - firstTop) / lineHeight)`. A line's extent runs from its fragments' smallest left to their largest right.
  - Read one `pixelsIn` over the cell. The row's ground is the pixel at the cell's right edge less 4 px, on the first line's middle.
  - For each line, sample each CSS px column from `left + 0.5` to `right - 0.5` at `top + 0.5` and at `top + lineHeight - 0.5`. A column is covered when both pixels stand 0.08 OKLab or more from the row's ground (`colourDistance`). This threshold separates an uncovered pill's ground (0.05) from the band (0.115 light, 0.21 dark).
  - On the first line, `top - 0.5` must stand under 0.03 from the ground.
  - Return every miss.
- In the new spec `packages/desktop/e2e/formula-name-pills.spec.ts`:
  - **Header comment:** what the spec holds, in the house's register (as `formula-field-chips.spec.ts` opens).
  - **The fixture**, built with `drawer` from `test-support/org-headings.ts`. Ids are `f7000000-0000-4000-a000-0000000000NN`. Under `* Root` / `** Home`:
    - `*** Isto=20`, `*** Aquilo=30` and `*** Aqueloutro=40`, each `:KIND: formula`;
    - `*** Fees` with two child rows, `**** 12` and `**** 30`;
    - `*** total=[[id:ISTO][Isto]]*[[id:AQUILO][Aquilo]]/[[id:AQUELOUTRO][Aqueloutro]]`;
    - `*** double=[[id:ISTO][Isto]]*2`;
    - `*** fees=SUM([[id:FEES][Fees]])`;
    - `*** wide=`, then the three links joined by `+`, repeated five times;
    - each of the four rows above with `:KIND: formula`;
    - `*** we have {=[[id:ISTO][Isto]]*2} left`;
    - `*** a plain line`.
  - **Its `withTree`, `row`, `editorOf` and `setTheme` helpers**, as `formula-in-a-sentence.spec.ts` writes them.
  - **Test "a range selection across a formula washes each pill whole, in one even band the line's height, on one line and wrapped, in both themes":**
    - Edit `total` (a press on its `.formula-rest`), and wait for its three links to hold `data-formula-value`.
    - Select the editor's whole contents with `getSelection().setBaseAndExtent(el, 0, el, el.childNodes.length)`, then wait 400 ms.
    - In each theme, `bandGaps` is empty. Log the band's colour inside a pill and on `total=` for the record.
    - Press Escape, then do the same for `wide`. First assert that its cell is at least two lines tall (`cell.height >= 2 * lineHeight`). If it isn't, add repeats to the fixture until it is.
- In `e2e/formula-field-chips.spec.ts`, one test after "a selection's band covers a chip once…": **"a range selection across a formula with reference chips is one even band, the line's height, in both themes"**. Use `withWorkspace(withTotal(TOTAL_FORMULA), …)` and `editTotal`. Select the whole `formulaEditor(page)` as above. In each theme, `bandGaps` is empty.
- Build from main as it is and run both new band tests. Write into the plan's "As built":
  - the gaps found per theme;
  - for each test, the band's top and height in a chip's or pill's columns.
- **Expected before the change:** the formula row's test passes (section 1: 22.5 px in every column). `wide` may fail where a link wraps. The reference chip's test fails, with gaps at the top and the bottom in the chip's columns.
- **Check:** both tests ran on the unchanged build, and their numbers are recorded.

**2. The look tests, failing before the CSS** (in the new spec).
- **"a link to a named value in a formula row is one pill holding its name and value; a link to a page holds its name alone":**
  - Edit `total`. Each `.inline-link` has `data-formula-value` `20`, `30` and `40`.
  - Resolve each token as a colour: a probe span with `style.color = 'var(--accent-wash)'`, read through `getComputedStyle(span).color` (the house's rule: compare resolved colours, never `getPropertyValue`).
  - Each link's computed `background-color` equals resolved `--accent-wash`, and its `border-bottom-style` is `none`.
  - Each link's `::after` has `content` `"20"` (and so on), `display` `inline-block`, and `color` equal to resolved `--ink-faint`.
  - Each link's `textContent` is its name.
  - The editor's text with zero-width spaces stripped is `total=Isto*Aquilo/Aqueloutro`.
  - Press Escape and edit `fees`: its link has no `data-formula-value`, and its ground is `--accent-wash`.
  - The workspace's text is the same before and after.
- **"a pill's ground, name and value stand on the line within 0.75 px, its ground is --accent-wash, and the row keeps its height, in both themes"** (`e2e/ink.ts`). Edit `double`. In each theme:
  - The reference is the digits' ink of the `2` after the pill: `textInk(page, editor, '2')`. The value is a pseudo-element, so the first `2` in `textContent` is that one.
  - The value's ink: `inkIn` over a clip inside the pill's box, right of its label, inset 1 px from the box's top and bottom and 4 px from its right edge, so the clip's corner is the pill's ground. Its centre is within 0.75 px of the digits' centre.
  - The ground's vertical extent in the pill's left room (x = box.left + 2): from the first to the last y standing 0.03 or more from the row's ground. Its centre is within 0.75 px of the digits' centre.
  - `mainColour` of that room is within 0.02 of resolved `--accent-wash`. Log its distance from the row's ground.
  - The value's ink stands 0.2 or more from the pill's ground. Log the number.
  - The cell's height equals `lineHeight + 2 × paddingTop` within 0.5 px (26.5 px at the body size).
- **"hover draws a line under a pill's name alone; a press opens the named value":**
  - Edit `double` and hover the pill.
  - The pill's computed `text-decoration-line` is `underline` and its `text-decoration-color` equals resolved `--accent`. Its `::after` reports `text-decoration-line` `none`.
  - Press the pill with `page.mouse.click` at its box's centre. The page opens on `Isto=20`: `.hoist-title` contains `Isto`. Assert with `toHaveText` on the list, since two titles exist for a moment.
- **"a sentence's open formula and a formula's page title draw the same pill":**
  - Press the sentence's chip to open it. Its body's pill has the `--accent-wash` ground and `data-formula-value` `20`.
  - Open `double`'s page the way `formula-field-chips.spec.ts`'s test "a formula's page title shows its references as chips" opens a formula's page. The title's pill has the `--accent-wash` ground and no `data-formula-value`.
- Build from main as it is and run these four tests. **Check:** each fails there. The ground test fails on its colour, the hover test on its underline colour, and the title test on its ground.

**3. The pill's look** (`packages/desktop/src/styles/outliner.css`).
- Replace lines 627 to 660 with the rules below. Those lines are the comment "While editing: the result faint after the formula…", `.formula-result`, and the three `[data-formula-value]` link rules. `.formula-result` is kept exactly as it is.

  ```css
  /* While editing: the result faint after the formula (FX2, FX5 2.24). */
  .formula-result {
    margin-inline-start: var(--space-2);
    color: var(--ink-faint);
    font-variant-numeric: tabular-nums;
    user-select: none;
  }
  /* A link in a formula's text (backlog #1653, design-system D166): one pill
     on a reference chip's ground (D159), the node's name in the pill's ink and,
     while the formula is edited, its value faint after it, drawn here from
     `data-formula-value` (lib/formula-link-values.ts) so nothing enters the
     text. A decoration of the one pill (rule §10): its box is its glyph box,
     so the line keeps its height. Hover draws the link's line under the name;
     the value, an inline block, takes none. A reference chip's own pills are
     the chip's and stay out. Every state changes at once (motion rules 1, 2
     and 6). */
  :is(.block-title-cell.is-formula, [data-formula-text], .inline-formula) .inline-link:not(.formula-field .inline-link) {
    background-color: var(--accent-wash);
    border-bottom: none;
    padding-bottom: 0;
    padding-inline: var(--space-2);
    border-radius: var(--radius-xs);
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
  }
  :is(.block-title-cell.is-formula, [data-formula-text], .inline-formula) .inline-link:not(.formula-field .inline-link, [data-trashed='true']):hover {
    text-decoration-line: underline;
    text-decoration-color: var(--link-tint, var(--accent));
    text-underline-position: under;
    text-underline-offset: var(--link-pad);
  }
  :is(.block-title-cell.is-formula, [data-formula-text], .inline-formula) .inline-link[data-formula-value]::after {
    content: attr(data-formula-value);
    display: inline-block;
    margin-inline-start: var(--space-1);
    color: var(--ink-faint);
    font-variant-numeric: tabular-nums;
  }
  ```

- At the two clipping rules (line 3519 `.inline-link[data-clipping]:not(.is-virtual-pill .inline-link)` and line 3534, its `'wrapped'` pair), widen each `:not()` to `:not(.is-virtual-pill .inline-link, :is(.block-title-cell.is-formula, [data-formula-text], .inline-formula) .inline-link)`. Add one line to the comment above line 3519: "A link in a formula's text is its pill (D166) and draws no mark: the mark's room would cut its ground."
- **Check:** rebuild and run step 2's four tests. All pass. If the pixel test fails, follow section 5; never nudge a value by eye.

**4. The band's rule** (`outliner.css`, right after `.inline-link[data-in-selection='wrapped']`, line 2667).

```css
/* A formula's pill and a reference chip in a selection (backlog #1653,
   D166): each box grows to its line while covered, square, by half the
   leading above and below its glyph box (the highlight's rule, D47; inline
   padding moves no text), and the band lies over its ground, as over a
   chip's fill (D56). The band then runs at the line's height through the
   text and every chip, on each line of a wrapped one; the link's positioned
   band stands aside. At once (motion rule 6). */
:is(.block-title-cell.is-formula, [data-formula-text], .inline-formula) .inline-link[data-in-selection]:not(.formula-field .inline-link),
.formula-field[data-in-selection] {
  background-image: linear-gradient(var(--selection), var(--selection));
  padding-block: max(0px, calc((1lh - 1em * var(--font-text-box)) / 2));
  border-radius: 0;
}
:is(.block-title-cell.is-formula, [data-formula-text], .inline-formula) .inline-link[data-in-selection]:not(.formula-field .inline-link)::before {
  content: none;
}
```

- Leave `.formula-field[data-in-selection]` in the list at line 2636. Its `background-image` is the same, and the new rule adds the padding and the corners.
- **Check:** rebuild and run step 1's two band tests. Both pass in both themes, for `total` and `wide`. Record the numbers in "As built" beside step 1's.

**5. An atom inside a closed chip** (`packages/desktop/src/lib/selection-atoms.ts`, line 24).
- Replace the comment and the condition with:

  ```ts
  // A pill in a closed chip (a reference's, a sentence's formula): the chip takes the band, once (backlog #1562, #1653); open, its pills take their own (#1640).
  if (atom.parentElement?.closest('.formula-field:not(.is-open), .inline-formula:not(.is-open)') != null) continue
  ```

- Add two cases to `src/lib/selection-atoms.test.ts`, written first, in the existing case's form:
  - **"covers a closed sentence formula once, and no pill inside it (backlog #1653)":** the DOM is `we have <span class="inline-formula" contenteditable="false"><span class="formula-mark" contenteditable="false">{=</span><span class="formula-body"><span class="inline-link" contenteditable="false" data-link-id="a">Isto</span>*2</span><span class="formula-mark" contenteditable="false">}</span></span> left`. A range over all of it gives `['inline-formula']`.
  - **"an open one's pill takes its own band":** the same DOM with `class="inline-formula is-open"` gives `['inline-formula', 'inline-link']`, as today.
- **Check:** `pnpm test:guarded src/lib/selection-atoms.test.ts`. The first case fails before the edit, and both pass after.

**6. The behaviour tests** (new spec). These hold what must not change, so they may pass before the CSS too.
- **"the caret crosses a pill in one key; Backspace after it takes it whole, and undo brings it back with its value; a copy carries the link":**
  - Edit `double`, then press Cmd+→ and ← twice.
  - The text before the caret (a range from the editor's start, zero-width spaces stripped) is `double=Isto`. After one ← it is `double=`. After one → it is `double=Isto` again.
  - Backspace: the editor holds no `.inline-link`. Poll until the file holds `*** double=*2`.
  - Cmd+Z: the pill is back with `data-formula-value` `20`, and the file holds `*** double=[[id:ISTO][Isto]]*2`.
  - Select the whole editor and press Cmd+C. `ws.app.evaluate(({ clipboard }) => clipboard.readText())` is `double=[[id:ISTO][Isto]]*2`.
- **"a dead-key accent after a pill keeps the pill and its value, and the file holds the link":**
  - Edit `double`, press Cmd+→, and type `&"`. Wait 800 ms for the values.
  - Send the composition by CDP, as the dead-key test in `formula-in-a-sentence.spec.ts` (line 928) does.
  - Within 100 ms, before the next 300 ms read: one `.inline-link` holds `data-formula-value` `20`.
  - Type `"` and press Escape. Poll until the file, zero-width spaces stripped, holds `*** double=[[id:ISTO][Isto]]*2&"ã"`.
- **"renaming the named value renames its pill, and the file follows":**
  - Edit `Isto=20` and replace its `I` with `E`, giving `Esto=20`. Press Escape.
  - Edit `total`: its first pill reads `Esto`.
  - Poll until the file's `total` line holds `[[id:ISTO][Esto]]`.
- **Check:** rebuild and run the whole new spec. All pass.

**7. The one existing assertion that changes** (`e2e/formula-in-a-sentence.spec.ts`, the test at line 624, "the result follows the typing…").
- Its `after` helper clips from 2 px above the element's box. Over a pill that clip's corner is the row's ground, so `inkIn` would read the pill's ground as the value's ink.
- Keep `after` for the closing mark. Add a helper for the pill that clips inside its box: from the label's right + 1, the box's top + 1, the box's right − 4 (its room), and the box's bottom − 1. Read the pill's value with it. The 0.75 px bound stays.
- Update the spec's header line 22 ("a node picked stands as a pill with its value faint after it") to "with its value faint inside it".
- **Check:** that spec passes whole.

**8. The whole item** (section 4's commands). Every line there passes as stated.

**9. Docs and the commit.**
- `docs/design-system.md`: a new row after D162, in its form: **D166** (or the next free number). "A link in a formula's text: one pill, its name and its value." List the following:
  - no new primitive and no new token, rule 10;
  - the scope of 2.5;
  - the look of 2.3;
  - hover as in 2.8;
  - the band of 2.6, and that the reference chip now takes the same band;
  - the states and motion of 2.14;
  - the measures printed by step 2's pixel test and step 1's and step 4's band tests, light and dark.
- `docs/design-system.md`, two revisions:
  - D159's sentence "in a range selection the chip takes D56's `data-in-selection` once, its band laid over its ground as a file chip's is (`background-image`; the pills inside take none)" gains "its box grown to its line while covered, square (D166)".
  - D153's "each pill with its faint value after it (FX2's rule, `.inline-formula.is-open .inline-link[data-formula-value]`)" becomes "each link as D166's pill, its value inside".
- `docs/engine.md`, Formulas, right after the paragraph "A reference to a property, drawn as a chip", a new paragraph:

  > **A link in a formula's text, drawn as a pill** (backlog #1653, design-system D166). Every link a formula's text holds draws as the ordinary pill dressed by the stylesheet in a formula's scopes (`.is-formula`, `[data-formula-text]`, `.inline-formula`): the name on a reference chip's ground and, while the formula is edited, the value `linkValues` already sets as `data-formula-value`, faint inside it. Nothing is written, read or kept for it, and the DOM is the pill's, so caret offsets, the save, copies, the picker and a rename's labels read the label alone. A selection grows each formula pill and each reference chip to its line while it covers them, so the band is the line's in every column; `atomsInRange` gives the band to a closed chip once, its pills none. Held by `selection-atoms.test.ts`, `e2e/formula-name-pills.spec.ts` and the band test of `e2e/formula-field-chips.spec.ts`.

- `docs/spec.md` §6.8, "What it shows": replace "it shows the formula, a faint `→ value` after it, and each link's value faint after the link." with "it shows the formula, a faint `→ value` after it, and each link to a node as one pill holding its name and, where the node has a value of its own, that value, faint (backlog #1653)."
- This plan, saved by the main session as `docs/plans/formula-name-pills.md`, gains "As built" with step 1's and step 4's numbers and anything that differed.
- Read `git diff` and stage only this item's files. Never stage `src/lib/formula-assist.ts` or its test.
- Commit as `feat(formula): a link to a named value in a formula draws as one pill holding its name and its value, and a selection washes it in one even band (backlog #1653)`. The body names the reference chip's band as the one change outside the pill. It ends with `Closes macedotavares/aleph-backlog#1653` and the attribution line the session's reminder names.
- The push, the `Status:` comment, the board note's close and rebuilding the user's Aleph are the main session's.
- **Check:** the commit hook passes (lint, typecheck, knip, depcruise, jscpd, the ratchet).

## 4. Verification

**Tests written with the change:**
- `e2e/selection-band.ts`, the helper (new).
- `e2e/formula-name-pills.spec.ts` (new), eight tests:
  - the band, one line and wrapped, both themes (step 1);
  - the look, the pixels, hover and press, and the sentence and title (step 2): each fails on the build from before step 3;
  - the keys and copy, the dead key, and the rename (step 6): these hold what must not change.
- `e2e/formula-field-chips.spec.ts`: one band test. It fails before step 4, with gaps in the chip's columns.
- `src/lib/selection-atoms.test.ts`: two cases. The closed case fails before step 5.
- `e2e/formula-in-a-sentence.spec.ts`: the pill's value clip, changed (step 7).

**Commands, the project's way, with the result to expect:**

| Command | Where | Expect |
|---|---|---|
| `pnpm test:guarded src/lib/selection-atoms.test.ts src/lib/formula-field-edit.test.ts src/lib/inline-formula-dom.test.ts` | `packages/desktop` | 3 files pass: 27 tests today, plus step 5's two, in about 2 s. Never plain `pnpm test`. |
| `pnpm typecheck` | repo root | no error |
| `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js packages/desktop/src/lib/selection-atoms.ts packages/desktop/src/lib/selection-atoms.test.ts packages/desktop/e2e/selection-band.ts packages/desktop/e2e/formula-name-pills.spec.ts packages/desktop/e2e/formula-field-chips.spec.ts packages/desktop/e2e/formula-in-a-sentence.spec.ts` | repo root | no new finding, no `eslint-disable` added |
| `pnpm check:ratchet` and `pnpm check:readmes` | repo root | pass; every spec under 1,000 lines |
| The scratch build (section 3's preamble) | `packages/desktop` | a build in the scratchpad, about 1 min, never into `release/` |
| `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/formula-name-pills.spec.ts e2e/formula-field-chips.spec.ts e2e/formula-in-a-sentence.spec.ts e2e/formula-rows.spec.ts e2e/formula-picker.spec.ts e2e/formula-pointing.spec.ts e2e/formula-shown-links.spec.ts e2e/selection.spec.ts e2e/pill-backspace.spec.ts e2e/web-links.spec.ts --workers=1` | `packages/desktop` | all pass, about 7 minutes (the seven of them run on 2026-12-17 took 5.5 minutes for 96 tests). Stop each test app by its pid. |
| `git diff --stat` | repo root | nothing under `packages/desktop/electron/`, `packages/shared/`, `packages/org/` or `packages/mobile/`; no `.org` fixture |

The full unit suite, the full e2e suite and the budgets are not run (2.11; an item, not a stage).

## 5. Risks and stop conditions

Stop and report what was seen when:

1. **The pixel test of step 2 fails after step 3's CSS as written** (a value, the ground or the row's height off its bound). Don't tune by eye: report the numbers. The glyph box is 1.3 em (`--font-text-box`), and the CSS adds no vertical padding at rest.
2. **A band test still shows gaps after step 4**, on one line or wrapped. That is a case the grow-to-line rule doesn't cover. Report the columns, the line and the theme.
3. **Step 6's dead-key test sees the value drop** (no `data-formula-value` within 100 ms) or the pill go. The fix would be in `useCompositionRepair.ts`, which doesn't know a row is a formula, and that is a decision of its own. Report it.
4. **The rename test fails.** That would be an older bug in `useAutoRenamePills` or `labelOf`, outside this item. Report it for filing, leave the test out of the commit, and say so.
5. **An existing test fails for any reason other than step 7's clip:** for example `formula-shown-links`, `web-links` (the clipping rule's `:not()`), or `selection`. Change an assertion only where it reads the pill's old underline or the value's old clip.
6. **Any file under `electron/`, any TypeScript beyond `selection-atoms.ts`, or any change to `formula-assist.ts` turns out to be needed.**
7. **A ratchet counter would rise, or a spec would pass 1,000 lines.** No `ratchet:` commit, no `--no-verify`, no suppression.
8. **`main` gained `outliner.css` changes from the cloud's branch that conflict with steps 3 and 4.** Merge (never rebase). Stop if the conflict touches the same rules.
9. **A second fix attempt at any failing check fails.** Ask for ground truth (the global rule).
10. **A board note names a file of steps 1 to 9.** Coordinate on the note before touching it.

Known limits, accepted:
- A pill's tone inside the band stands 0.047 deeper than the text's band, as D56 lays a band over a chip's fill.
- Values still read only in a formula row being edited and in a sentence's open formula.

## 6. Decide first

None of these blocks the build. Steps 1 to 9 are the same for every answer. Each answer other than the recommended one is a follow-up item.

**1. How strong the chips' ground is.**
- *What's being decided:* whether the formula pills and the property chips keep today's faint ground, or both move one step stronger.
- *What you see today:* a property chip in a formula, `⟦THIS │ Price⟧`, on a ground that stands 0.05 from the page in both themes. A colour starts to read on its own from about 0.07, and the selection band is 0.115 (light) and 0.21 (dark). This plan gives the new pills the same ground, so the two look alike.
- *A scenario:* in `total=⟦Isto 20⟧*⟦Aquilo 30⟧/⟦Aqueloutro 40⟧`, the names read as pills by their blue ink and the soft ground behind them.

| | For you | To build | Can break, and what catches it | Later |
|---|---|---|---|---|
| **Keep the ground** (recommended) | The chips stay quiet in long formulas. The pill reads first by its ink; the ground is a whisper. | Nothing more. | Nothing new. | A change is one token in two rules. |
| **One step stronger** (`--accent-wash-hover`, 0.082 and 0.083 from the page) | Each pill reads as a block of its own at a glance. A formula of five names becomes a row of five blocks. | Two lines of CSS, and the two pixel tests' expected colour. | Nothing new; the pixel tests hold the colour. | The same. |

- *Recommendation:* keep it. The pill already carries the accent ink, and you named the property chips' look as the model.
- *The from-scratch view:* both options are the same design with a different shade.

Picker labels: "Keep the ground" (quiet; the ink carries it), "One step stronger" (reads alone; busier formulas).

**2. Whether an arrow selects a value pill, as it selects a property chip.**
- *What's being decided:* whether ← and → stop on a value pill and select it, as #1642 made them stop on a property chip, with Enter then opening the named value.
- *What you see today and after this plan:* the caret crosses a value pill in one press, as it crosses any link in a row. A property chip takes two presses: one selects it, a second passes it.
- *A scenario:* the caret at the end of `total=⟦Isto 20⟧*⟦Aquilo 30⟧/⟦Aqueloutro 40⟧`. Reaching the `=` takes 6 presses as built here, and 9 with selection.

| | For you | To build | Can break, and what catches it | Later |
|---|---|---|---|---|
| **Cross in one press** (built here) | Same as every link in your rows. A press opens the pill's node. | Nothing more. | Nothing new. | Selection can be added later without undoing this. |
| **Select, then Enter opens** | Same as the property chips and image chips. One more press per pill on every walk through a formula. | A follow-up item: `useChipSelection`'s model on link pills in a formula, D40's ring, about four tests. | Key order against the picker's and the property chips' keys; the e2e catches it. | Links in a formula then behave differently from links in prose. |

- *Recommendation:* cross in one press. A value pill has one action, open, and a press already does it.
- *The from-scratch view:* both options are complete designs.

Picker labels: "Cross in one press" (as links; fewest keys), "Select, then Enter" (as property chips; a press more each).

**3. Only if your next look still shows an uneven wash: which gesture made it.** The probe measured the band's height even today in eight gestures and three text sizes. The breaks it did see were the names' underlines along the band's lower edge, and this plan removes them. If the rebuilt app still shows an uneven band, the main session asks which gesture made it (a drag, Shift with arrows, Cmd+A) and on which row, so a test can repeat it.

## 7. Try it

For the user's Aleph once it is rebuilt. The main session walks these steps on a scratch build first and corrects any wording to what the build does.

1. **Three named values.** On today's page, on new lines, type `Isto=20`, `Aquilo=30` and `Aqueloutro=40`.
2. **A formula reading them.** On a new line, type `total=`, then `@Isto`, Enter, `*`, `@Aquilo`, Enter, `/`, `@Aqueloutro`, Enter. Expect each name in a soft pill with its value faint inside it (`Isto 20`, `Aquilo 30`, `Aqueloutro 40`), and `→ 15` after the formula.
3. **The wash.** Press Shift+Cmd+←. Expect one band the line's height, with each pill inside it, whole and a shade deeper.
4. **Hover and press.** Press → to drop the selection, then hover `Isto`. Expect a line under the name alone. Press it: `Isto`'s page opens. Go back.
5. **Keys.** Click at the end of the formula and press ← three times. Expect the caret to cross `Aqueloutro 40` in one press. Press Backspace after `Aquilo 30`: it goes whole. Cmd+Z brings it back with its value.
6. **At rest.** Press Esc. Expect the row to read `total = 15`.
7. **In a sentence.** On a new line, type `we have {=`, then `@Isto`, Enter, `*2`. While the formula is open, expect the pill `Isto 20`. Press Esc twice: the row reads `we have 40`.
8. **A rename.** Change `Isto=20` to `Esto=20`, then click the `total` row. Expect its first pill to read `Esto 20`.


- **Decided without the user (2026-12-17, overnight, the recommended answers):** keep the chips' ground as it is (section 6, 1) and cross a value pill in one press (section 6, 2). Each other answer is a follow-up item.

## As built (2026-12-17)

Built as written, steps 1 to 9, the D-number D166.

**Step 1, on the build from main before any change** (`e2e/selection-band.ts`):
- The formula row `total`, light and dark: 252 columns, no gap; the band from the line's top, 22.50 px high on a 22.5 px line, in a pill's column and on the text. `wide` wrapped on two lines: 1,169 columns, no gap, in both themes. The test passed, as expected.
- The property's formula with two reference chips, light: 200 columns, gaps at the top and the bottom in both chips' columns (x 460.5 to 541.5 and 549.5 to 652.5); in a chip's column the band ran from 1.50 px below the line's top, 19.50 px high. The test failed, as expected, on the light theme, so dark was not read.

**Step 2, before the CSS:** the look test, the pixel test (on its colour: the room read the row's white, 0.051 from `--accent-wash`) and the sentence-and-title test failed there. **The hover test passed there:** today's `[data-formula-value]:hover` rule already underlines a valued link in `--accent`, so on `double` (which has a value) the test can't tell the builds apart. It stays as a hold on the new rule.

**Steps 3 to 5 went into one scratch build.** The selection's rules and the `atomsInRange` change apply only while a selection covers a pill, and step 2's tests make none, so their checks ran on the same build.

**Step 4, after the change:** `total`, light and dark: 279 columns, no gap, the band from the line's top and 22.50 px high in a pill's column and on the text; the band over a pill 198,203,240 (light) and 74,80,132 (dark) against 214,217,242 and 70,76,119 on the text. `wide` now wraps on three lines (the pills are wider): 1,287 columns, no gap, in both themes. The reference chips: 200 columns, no gap, the band from the line's top and 22.50 px high in a chip's column, in both themes.

**Step 2's pixel test, after:** light and dark, the value against the digits −0.25 px; the ground's extent in the pill's side room 18.00 px, its centre against the digits −0.34 px (bound 0.75); the ground 0.000 from `--accent-wash`, 0.051 (light) and 0.048 (dark) from the row's; the value's ink 0.304 and 0.269 from the pill's ground; the cell 26.50 px on a 22.5 px line.

**Beyond the plan's one export**, `e2e/selection-band.ts` also exports `bandAt` (the band's top and height in one column, for the numbers above) and `gapRuns` (gaps as runs of columns, for a readable failure).

**Section 4's run:** the ten specs, 121 tests, passed in 7.2 minutes on the scratch build; `formula-in-a-sentence`'s pill value read 0.25 px from the body's digits in both themes with the new clip.

**Try it, walked on the scratch build:** every step does what section 7 says. One wording note for step 5: from the end of the formula the first ← crosses only the zero-width space after the last pill, the second crosses `Aqueloutro 40` in one press, and the third crosses `/`, so after three presses the caret sits after `Aquilo 30` and Backspace takes it whole.
