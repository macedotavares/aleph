# FX5: formulas in a sentence

All paths are from the repository root, `/Users/migueltavares/Documents/claude/aleph/`. Backlog item 1500 of `macedotavares/aleph-backlog`; the parent is item 25. Common rules for every executor: `/Users/migueltavares/.claude/jobs/8f47c3ad/tmp/fx-brief.md`. One commit per step, on `main`, with an "As built" note added under the step in this file in the same commit.

## 0. Goal and non-goals

**Goal.** A row's text can hold `{=…}`. At rest the formula shows its value in place: "we have {=[[Left]]} left" reads "we have 1 240 left". With the caret in it, it shows its formula, with the picker, the signature and pointing FX3 built. The file holds the formula and no result.

**Non-goals.**

- Search by a formula's value (section 6; the same holds for FX2 and FX4 today).
- A value on labels away from the row: a link pill to the row, a crumb, the sidebar, a tab's title show the formula's text. (Lifted by backlog #1641, 2026-12-16: they show the value; the stored labels keep the formula. `docs/engine.md`, Formulas in a sentence.)
- A link to a row holding formulas yields the row's text as written, to another formula. Working the values into it is later.
- "Keep the value as plain text" (the seventh round left it for later).
- Formulas in a note, a tag's name, a search node's query, a code block, or inside a formula row.
- Array constants (`{1;2}`): the scanner leaves room, nothing reads them.
- The picker, the signature and pointing in a hoisted page title (as formula titles today, FX3).
- Releasing cells no window shows (FX4's open item covers these cells too).

## 1. Read and measured

**Org, in plain Emacs** (`emacs -Q --batch`, Emacs 31.1, Org 9.8.7, `org-element-parse-buffer`, 2026-12-11). ZWSP is U+200B.

| Heading | Org reads |
|---|---|
| `we have {=[[id:a][Left]]} left` | text, link, text |
| `we have {=[[id:a][Left]]*2} left, a=.` | verbatim from the formula's `=`: the link is swallowed |
| the same, ZWSP after `{=` | text, link, text |
| `{=2 *3* 4}` | bold `3`; with ZWSP after the first `*`, text |
| `*bold {=[[id:a][L]]} end*` | bold over text and the link |
| `*bold {=2* 3} end*` | bold closes at `2*`; with ZWSP before that `*`, bold over the whole |
| `say =b {=[[id:a][L]]} more` | verbatim `=b {=`; with ZWSP after the first `=`, text and the link |
| `a ~x {=1~ +2} y` | code to the inner `~`; with ZWSP before it, text |
| `{=TODAY()} and {=[[id:a][L]]<=[[id:b][M]]} x=.` | verbatim from the first formula's `=` to the second's |
| `x^{=1+2}`, `y_{=[[id:a][L]]}` | superscript, subscript; ZWSP before `{` stops it |
| `{=[@[[id:p][Price]]]*[[id:l][List]][[[id:q][Qty]]]}` | text with three links |
| `macro {{{n(1)}}} and {=SUM([[id:a][L]];"}")} tail` | the macro stays a macro; the formula is text and a link |
| `{=} bare`, `{={1;2}} nested` | text |
| `~{=1+2}~` | code |

So `{=…}` is plain text to Org with its links followable, once a ZWSP stands where a marker would open or close a span. Org's inline source block and its macro were dropped: a link inside neither is a link in Emacs.

**The live workspace**: no line holds `{=`; 9 lines hold `{{{`. Counts only.

**Costs today** (tsx, 100,000 rows of about 120 characters with one link and one bold run): `linkPieces` 7.3 µs a row; `content.includes('{=')` 0.03 µs a row; a scanner for `{=…}` about 1 µs a row holding one formula; a row holding 20 formulas scans in 4.8 µs; `parseFormula` 2.2 µs a body. For scale: a frame is 16 ms, the project's line for a gesture is 250 ms.

**Files at or near their ceilings** (`docs/quality/file-size-ceilings.json`; a file with no entry stops at 1,000 lines): `src/lib/editor-dom.ts` 1,972 of 1,972; `src/hooks/useBlockEditor.ts` 1,615 of 1,625; `electron/main/services/formula-kept.ts` 1,000 of 1,000; `src/components/OutlineItem.tsx` 997; `src/components/outline-item/useRowContent.tsx` 966; `electron/main/org-sync/snapshot.ts` 914; `electron/main/services/connection-tools.ts` 935; `packages/shared/src/outline-edits.ts` at its ceiling (untouched here).

**Code read**: `packages/shared/src/{org-code,org-inline,row-text,link-spans}.ts`, `formula/{stored,canonical,parse,lex,cell-key}.ts`; `packages/org/src/links.ts`; `packages/desktop/src/lib/{editor-dom,render-links,formula-assist,formula-values,land-changes,formula-ipc,formula-text}.ts`, `src/hooks/{useBlockEditor,useChipSelection,useFormulaAssist,useFormulaRow,useDrawnCaret,useTitleEditor}.ts`, `src/components/outline-item/useRowFormula.tsx`; `electron/main/services/{formula-kept,formula-fields,block-edits,row-facts,connection-formulas,formula-text}.ts`, `electron/main/session/kept.ts`, `electron/main/org-sync/snapshot.ts`; `packages/shared/src/types/snapshot.ts`, `snapshot-format.ts`; `packages/mobile/Aleph/{Snapshot,RowText,RowView}.swift`; the FX2, FX3 and FX4 plans, `docs/engine.md` Formulas, `docs/design-system.md` Motion, the pill and caret memory.

**Baselines, 2026-12-11**: `packages/shared`, `pnpm exec vitest run src/formula src/org-inline.test.ts src/org-code.test.ts src/row-text.test.ts src/link-spans.test.ts`: 19 files, 652 tests, green. `packages/org`, `pnpm exec vitest run src/uniorg-crosscheck.test.ts src/inline-code-crosscheck.test.ts src/links.test.ts`: 3 files, 36 tests, green. `LOAD_VERSION` is 38. The root version is 0.1.73. The design system's last number is D152.

## 2. Decisions already made

### The text and the file

**2.1 The form.** `{=` + the formula's body + `}`. `{` and `=` touch. The body is FX2's stored form with no name and no leading `=` of its own: capitals, `;` between arguments, a point for decimals, links as `[[id:…][label]]`. Reason: the user chose `{=…}` in the seventh round, and one stored form keeps the file the same on every device.

**2.2 Where it ends.** At the first `}` at brace depth 0, outside a link (a `[[…]]` is skipped whole) and outside a string (`"…"`, `""` doubles). Braces nest. No escape for `}` exists or is needed. A `{=` with no such `}` is plain text. Reason: the text decides, as for links; nesting leaves room for array constants.

**2.3 The leftmost wins.** Reading a row's text left to right, a link that starts first holds a `{=` in its label as label text; a formula that starts first holds its links as its own. Reason: a pill's label for a row with a formula is `we have {=Left*2} left`, and it must stay one link.

**2.4 A literal `{=`.** A ZWSP between `{` and `=` makes it plain text. `escapeCodeBody` writes one into inline code holding `{=`, as it does for `[[`; code bodies already drop ZWSPs when read. Reason: the same escape Aleph uses everywhere, readable in Emacs.

**2.5 Escapes for Org, by one rule.** After the writer has put the pieces together, it compares two readings of the heading by Org's span rule (`orgSpanAt`): one with only links as atoms (what Emacs sees), one with whole formulas as atoms too (what Aleph reads). While they differ, it takes the first span Emacs would find that Aleph does not, and inserts one ZWSP:
- its opening marker is inside a formula (the leading `=` counts): right after that marker;
- its opening marker is outside and its closing marker is a formula's leading `=`: right after the outside opening marker;
- its opening marker is outside and its closing marker is elsewhere inside a formula: right before that closing marker.
Then, for each formula whose `{` follows `^` or `_` after a non-space character: a ZWSP before `{`. The loop ends when the readings agree; it throws after as many rounds as the heading has characters. Reason: each insertion is the one measured in section 1, and the loop makes Emacs and Aleph read the same heading (rule 4).

**2.6 ZWSPs inside a body mean nothing.** The lexer already reads one as space outside a string. The reader drops every ZWSP from a body before showing it, a string's included. Reason: an escape must never show in the editor. Cost, stated: a ZWSP typed on purpose inside a string in a sentence's formula is lost.

**2.7 Where a formula can live.** In the text of a row whose editor takes `@` mentions (`mentions` on) and that is no formula row, no code block, no tag's name and no search node's query: plain rows, tasks, quotes, a value that is a plain row, a page's title. `tokenize` takes `{ formulas?: boolean }`, on by default; those other texts pass `false`. Reason: a formula row's braces are its own; code is literal.

**2.8 Plain text of a formula.** `{=` + the body with links flattened to their labels and ZWSPs dropped + `}`. Labels, crumbs, pills, the Graph, the semantic documents and the search words read this. Reason: every one of them is derived from the files, and a value in any of them would be rewritten at each recalculation.

**2.9 Search.** The row is found by its words and by the formula's own words (a linked node's name, a function's name). The value is in no index. Reason: 2.8. Section 6 holds the user's question.

**2.10 The stored form is applied wherever text is written.** The window's serialiser writes each body in the stored form; `updateBlock` does the same for every other writer (the MCP, a paste), only when the content holds `{=`. Both call one shared function, and both end in the one writer, `writeInline` (step 3's As built). Reason: FX2's rule, one form whoever writes.

**2.11 `LOAD_VERSION` rises to 39** (one above what `HEAD` holds when step 2 runs), with corpus headings holding formulas. No migration, no trigger, no new table. Reason: the label and the search text of a heading holding `{=…}` with marker-like text change.

### The value

**2.12 A cell for each formula a reader asks for.** The keeper holds a cell per row and body, made the first time a window's list or the snapshot reads it, kept until its row's text drops it or the keeper is rebuilt. No scan of the workspace at open. Its key is `<row id>=<hash>`: the hash is over the stored body with link labels and ZWSPs dropped, two FNV-1a 32-bit passes written in base 36. A key holds no space, so `cellKeyParts` answers null and the keeper treats it as a formula. Two equal bodies in one row share a cell. Reason: a key from the body stays the same when another formula is typed before it and when a linked node is renamed.

**2.13 What it reads.** `THIS` is the row; `CHILDREN` its rows; `ABOVE` the rows above its first place. A row with no place of its own (a value) takes its first live holder, as a formula value does (FX4 2.8). A clone has one value. A link to the row itself yields the row's text and is no cycle.

**2.14 Targets** (to measure in steps 4 and 13; a frame is 16 ms, the line is 250 ms):

| What | Target |
|---|---|
| Facts for 1,000 rows, one formula each reading one linked number, first read | 30 ms or less, 2 statements beyond the list's own |
| The same, read again | 3 ms or less, 0 statements |
| One row holding 20 formulas, first values | 2 ms or less |
| A digit typed in a number one sentence's formula reads, among 10,000 kept cells | 1 ms or less in the keeper; the same statement count at 100,000 and 1,000,000 blocks |
| A write to a row with no kept cell that names nothing a formula reads | 0 statements (FX2's rule, kept) |
| A write to a row with kept cells | 1 statement (its text read again) |
| Memory | 600 bytes a cell or less: 10,000 cells in 6 MB |
| Each gesture of 2.24 | inside 250 ms; a key typed inside an open formula adds no IPC call beyond the row's save, and one `formula_preview` after a 300 ms pause |

A target missed by less than double is written with its measure in "As built" and in the efficiency ledger. Missed by more: stop.

**2.15 Values reach a window three ways.** With the row's list (`RowFacts.inline`, a record of key to value, on rows whose text holds `{=`); by `read_formula_values` when a change set's `formulas` names a key; by the same call when a chip closes on a body with no value held. A key the main process cannot find in the row's text yet (the save has not landed) answers pending and is remembered for that row; the row's next change set makes its cell and names it. Reason: the first frame shows values with no extra call, and a race with the save heals itself.

**2.16 While open, the result is a preview.** `formula_preview` with the row as `self`, at the caret's arrival and 300 ms after the last key (`LINKS_PAUSE_MS`). It takes a new flag, `inline: true`, which empties its cycle set (2.13). No cell is made until the chip closes. Reason: a cell per keystroke would be made and dropped.

**2.17 The snapshot and the phone.** A formula in a sentence is a `text` run whose `s` is the formula as plain text (2.8) and whose new optional `formula` holds what the Mac worked out (`value`, or `error` with its token and words; empty while none). The phone draws `value` or the error's token where it would draw `s`; a search mark touching the run marks the whole value. `title` stays the plain text, so runs joined still equal the title. The snapshot's version stays 1. Reason: `Snapshot.swift` throws on an unknown kind of run and ignores an unknown key, so an older phone shows the formula's text.

**2.18 The MCP.** `read_node` gains `formulas`: one entry per formula in the node's text, with `formula` (the body as shown, at the workspace's marks) and the keys a formula node already gives (its value, its error, or that it is being worked out). A text written with `{=…}` goes through `updateBlock` (2.10). One line joins the guide. Rule 11: a formula writes nothing, so nothing waits for approval.

**2.19 Everything else holds text.** Copy within Aleph, a template's copies, clones, History and the trash hold the formula. A link inside a formula is a link of the row: References show it, a rename's catch-up relabels it, a trashed target gives `#REF!`. Aleph has no export to cover.

### The editor

**2.20 The DOM holds the formula, never the value.**

```html
<span class="inline-formula" contenteditable="false" data-formula-key="…"
    data-formula-state="value" data-formula-value="1 240"
><span class="formula-mark">{=</span
><span class="formula-body">…text and link pills, in the shown form…</span
><span class="formula-mark">}</span></span>
```

- **Closed** (the caret elsewhere): `contenteditable="false"`; with `data-formula-value` present its three children are `display: none` and the value is drawn by `::after { content: attr(data-formula-value) }`. With the attribute absent the formula's text shows in `--ink-faint`: this is what a surface with no value painter draws, and what an empty result draws.
- **Open** (the caret inside `.formula-body`): the `contenteditable` attribute is removed, class `is-open` is set, the text shows, and `::after` draws `→ ` + the preview.
- Opening and closing change attributes and one class. No node is replaced or remounted (the pill and caret rule).
- Visible offsets count the whole formula in both states (`Range.toString()` reads hidden text), so `contentToVisibleText` gives `{=` + the shown body with links by label + `}`.
- A body that is empty, or that starts or ends with a pill, holds a ZWSP text node at that edge, so a caret is always anchored in a text node.

Reason: an island when closed is the model pills already use (typing beside it lands outside it, a selection takes it whole), and a value drawn by CSS adds no text to count.

**2.21 Keys and the pointer.** All in one new hook, asked after the picker's keys and before the row's.

| Where | Key | What happens |
|---|---|---|
| Caret (collapsed) right before a closed chip | → or Delete | It opens, caret at the body's start. Nothing is deleted. |
| Caret right after a closed chip | ← or Backspace | It opens, caret at the body's end. Nothing is deleted. |
| Closed chip | mouse down | It opens, caret at the body's end. |
| Closed chip | Shift+arrow, Option+arrow, Cmd+arrow, ↑, ↓ | The browser's own: the chip is one atom. |
| Open, caret at the body's start | ← | It closes, caret before the chip. |
| Open, caret at the body's end | → | It closes, caret after the chip. |
| Open | Enter, Esc | The picker takes it first when open. Then it closes, caret after the chip. No row is made. |
| Open, body empty | Backspace or Delete | The whole `{=}` goes. |
| Open, body not empty, caret at its start | Backspace | The bell (D25). Nothing changes. |
| Open, body not empty, caret at its end | Delete | The bell. |
| Open | Tab, Shift+Tab, ↑, ↓ (picker closed) | It closes, then the row's own key runs. |
| Open | the editor blurs, or both ends of the selection leave the chip | It closes. |

At `selectionchange`, a collapsed caret found in a mark or between the chip's children moves to the nearest edge of the body. One chip is open at a time in an editor. On closing, the caret is first set beside the chip with `setCursorBesideChip` (anchored in a text node); then, if the body's text differs from its canonical shown form (`sum(` typed for `SUM(`), the body's children are written again from the pieces.

**2.22 Making one.** `=` typed right after `{` (an `insertText` of `=`, the caret collapsed, in a text node, outside inline code, where 2.7 allows): the editor takes the key itself, writes `{=}` as an open chip with the caret in its body, and tells the row's editor the text changed. A repair pass, run where `repairInlineCode` runs, wraps a balanced `{=…}` found in plain text (a paste, a `}` typed by hand) and unwraps a chip whose marks are broken, leaving its text. An open chip whose body does not scan yet (a string left open) stays a chip in the DOM and is saved as plain text. Inside an open chip the row's own triggers are off: `@`, `#`, `/`, the auto-link, the inline code repair, the `{=` gesture.

**2.23 Copy.** A selection holding a chip writes two flavours: Aleph's own carries the formula; plain text carries each whole chip as its value, or as its formula while it has none. A selection inside an open chip copies the characters selected. Reason: a link already copies as its label to other apps and as a link to Aleph.

**2.24 The picker, the signature, pointing.** `FormulaAssist` gains `options.host` (the row's editor: inserts, the focus check and the popups' anchor go there, with offsets moved by the body's start) and `options.lead` (`'='`: the body holds no `=`, so the text analysed is `=` + body and offsets move by one). A store and a `FormulaPointing` are built on the open body as it opens and disposed as it closes, attached to a `FormulaAssistHandle` the row holds, so the row never draws again for it. Each pill in the open body shows its value faint, by the rule formula rows use. The catalogue gains five gestures: "open a page of sentences with formulas", "type {= in a sentence", "type a formula in a sentence", "leave a formula in a sentence", "a number a sentence's formula reads, typed".

**2.25 States, motion, look** (design system, Motion; D153).

| State | Look | Motion |
|---|---|---|
| Value | the row's ink and face, `font-variant-numeric: tabular-nums`, a dotted underline in `--ink-faint` placed as a link's line is (`text-underline-position: under`, offset `--link-pad`) | appears at once (rule 1) |
| Pending | `…` in `--ink-faint`; `aria-label` "Calculating…" (the string FX2 uses) | at once |
| Error | the token (`#REF!`) in `--danger`; its words show when open | at once |
| Empty result, or no painter | the formula's text in `--ink-faint` | at once |
| Open | marks in `--ink-faint`, body in the row's ink, then `→ value` in `--ink-faint` after a `--space-2` gap, `user-select: none`; an error adds its words in `--ink-muted` | at once (rules 1 and 6: a caret move) |
| Value changes | the new value replaces the old | at once (rule 1) |
| Hover, closed | the text cursor | at once (rule 2) |
| In a range selection | the value painted with the declarations the editor's `::selection` rule holds, by `data-in-range` | at once (rule 6) |
| Reduced motion | nothing moves, so nothing changes | |

Both themes use the same tokens. No new token, no new primitive component: the chip is a decoration of the row's text (rule 10).

**2.26 New window code goes in new files.** `editor-dom.ts` gets room first (step 7); `useBlockEditor.ts` gains at most 6 lines; `OutlineItem.tsx` gains none. Reason: the ceilings in section 1; no `ratchet:` commit is allowed.

## 3. Ordered steps

Each step: re-read the files before editing; run `pnpm find-similar <words>` before writing a helper; ask Codebase-Memory who calls a function before changing its shape; read the folder's `README.md` before adding a file; the commit hook passes with no `--no-verify`; add the "As built" note.

### Step 1. Shared: the scanner, the piece, the writer. fable/high, L

Files: new `packages/shared/src/formula/inline.ts` and `inline.test.ts`; `packages/shared/src/link-spans.ts`; `row-text.ts`; `org-code.ts`; `org-inline.ts`; `formula/stored.ts`; `formula/index.ts` (exports); every desktop file the typecheck names.

1. `link-spans.ts`: export the private function that gives a link's end at `i` as `linkEndAt(content, i): number | null`. `blankLinkSpans` also blanks formula spans.
2. `formula/inline.ts`:
 - `readInlineFormulaAt(content: string, i: number): { end: number; body: string } | null`: null unless `content` holds `{=` at `i`; walks by 2.2 using `linkEndAt`; `body` is the text between, as written.
 - `inlineFormulaSpans(content: string): Array<[number, number]>`: by 2.3, skipping links that start first. Returns at once when `!content.includes('{=')`.
 - `plainInlineFormula(body: string, flatten: (s: string) => string): string`: 2.8.
 - `bareInlineBody(body: string): string`: ZWSPs dropped, each link's label dropped (`[[id:x]]`). The key's input (step 4).
 - `escapeInlineFormulas(content: string): string`: 2.5.
3. `formula/stored.ts`: export `withoutEscapes`.
4. `row-text.ts`: `LinkPiece` gains `{ kind: 'formula'; body: string; em: Emphasis[] }`. `tokenize(content, { formulas = true } = {})` finds a formula as an atom by 2.3 when `formulas` and `content.includes('{=')`. `flattenLabel` and `contentToPlainText` give 2.8. `linkPieces` and `contentPieces` pass the option through.
5. `org-code.ts`: `InlinePiece` gains `{ kind: 'formula'; body: string }`; `escapeCodeBody` puts a ZWSP between `{` and `=`.
6. `org-inline.ts`: `writeInline` writes a formula piece as an atom (`{=` + body + `}`, highlight dropped as for a raw piece), then returns `escapeInlineFormulas` of its result. A text piece holding a live `{=…}` that the reader would take for a formula gets a ZWSP between its `{` and `=`.
7. Desktop: `pnpm typecheck` at the root lists each switch that no longer covers the kinds. Each gets a case that treats the piece as the text `{=` + plain body + `}` (steps 6 and 8 replace the ones that matter). Formula rows, code and tag names pass `{ formulas: false }` where they call `linkPieces`.

Tests (`inline.test.ts`, and cases added to `org-inline.test.ts`, `row-text.test.ts`, `link-spans.test.ts`, `org-code.test.ts`): every row of section 1's table as a case of `escapeInlineFormulas` (the escaped text equals the measured fix); the scanner on a `}` in a string, in a link's label, nested braces, an unbalanced one, `{`ZWSP`=`; a link whose label holds `{=x}` stays one link; write then read gives the same pieces for 200 generated headings mixing text, emphasis, code, links and formulas with marker-heavy bodies (`*`, `/`, `=`, `~`, `_`, `+`); `escapeInlineFormulas` applied twice equals once.

Check: `cd packages/shared && pnpm exec vitest run src/formula src/org-inline.test.ts src/org-code.test.ts src/row-text.test.ts src/link-spans.test.ts` green, 652 tests plus the new ones; `pnpm typecheck` at the root green; `cd packages/desktop && pnpm test:guarded electron/main/org-sync/load-version.test.ts` green. If that last one is red, step 2's version raise and corpus headings join this commit.

**As built (2026-12-11).**

- **The scanner lives in `link-spans.ts`.** `readInlineFormulaAt` and `inlineFormulaSpans` sit beside `linkEndAt`, and `formula/inline.ts` imports them. `blankLinkSpans` needs the scanner, and `formula/inline.ts` reaches `link-spans.ts` through `stored.ts`, `canonical.ts` and `parse.ts`: the scanner in `formula/inline.ts` would close an import circle, which dependency-cruiser refuses. `formula/inline.ts` holds `plainInlineFormula`, `bareInlineBody` and `escapeInlineFormulas`.
- **A piece's body holds no ZWSP.** `tokenize` gives `withoutEscapes(body)`, so the editor never sees an escape (2.6), and `writeInline` puts the escapes in again each time. An escape that a heading needs no longer goes at the next write.
- **Parse a body only after `withoutEscapes`.** An escape can sit inside a name (`x_2` is written `x_` ZWSP `2`, below), where the lexer would read a space. The piece's body is clean already. Step 4 and every reader of a body from the file's text follow this.
- **`inlineFormulaText(body)`** (`row-text.ts`, exported) is 2.8 for one piece: `plainInlineFormula(body, flattenLabel)`. The desktop's and the site's interim cases call it.
- **The escapes, where 2.5 was filled in.**
  - Two readings by one walker (`spansOf`). Emacs's keeps links whole and runs code and verbatim over a link, as measured. Aleph's keeps links and formulas whole, ends code before one, and reads `==highlight==` and a pair of backticks, as `org-inline.ts` does.
  - Every ZWSP is tried first (`escaped`). A ZWSP after a marker can let the next marker open a span (`=*b* {=…}`), and one before a formula's `{` can let the marker before it close: each such span takes a ZWSP of its own, until Aleph reads the spans it read before. When no text is reached, the ZWSP is left out and Emacs keeps its own reading at that place. Measured: 1 heading in 40,000 generated ones (a highlight's closing `==` right before a formula holding `<=`).
  - A closing `=` right after `{`, `<` or `>` gets no ZWSP before it: the formula would stop being one, or the operator would split for a reader that skips `withoutEscapes`. The opening marker outside takes it, as the plan's second rule does for a formula's leading `=`.
  - Emacs tries underline before subscript: `*_{=1}_*` is an underline over the formula and takes no ZWSP.
- **Taken default, 2026-12-11: superscripts and subscripts inside a body are escaped too.** The plan's rule covered a formula whose `{` follows `^` or `_`. Emacs and uniorg also read `{=2^3}`, `{=x_2}` and `{=[[id:a][L]]^2}` as holding a superscript or a subscript, and section 4 asks that none start or end inside a formula. The same ZWSP, right after the `^` or the `_`, stops each: `{=2^` ZWSP `3}`. It also goes after a mark outside whose braces or parentheses end inside a formula (`a^(1 {=2)+(3}`). A `^` or `_` with a space on either side needs none. FX2's formula rows (`Rent =2^3`) read a superscript in Emacs today, outside this item.
- **The samples** are `formula/inline-samples.ts`: `INLINE_FORMULA_MEASURED` (section 1's table, typed and escaped) and `inlineFormulaSamples(count, seed)`, for the tests here and step 2's crosscheck. Text that holds markers goes unstyled in them: at `HEAD`, before this step, a highlighted text under another style that starts with that style's marker (`+)` struck and highlighted) is written so that it reads back without its highlight. Reported, untouched.
- **The interim cases** (step 1.7). The window has one seam: `drawnPieces(content)` in `render-links.ts` gives `linkPieces` with each formula piece as a text piece (its type is `DrawnPiece`), and `editor-dom.ts` (`setEditorContent`, `renderEditorHtml`, `insertContentAtCursor`, `appendPieces`), `piecesHtml`, `renderLinksHTML` and `contentToVisibleText` draw from it. A case inside `appendPieces` would have taken `editor-dom.ts` past its ceiling and the function past the complexity the lint allows. Step 8 replaces `drawnPieces`. Elsewhere: `snapshot.ts` `runOf` (a text run) and `formulaTitle` (passes `{ formulas: false }`); the site's `cms-export.ts` `plain` and `pieces`. `joinContent`, `withFileNodes` and `removeAttachmentLink` keep a formula piece whole through `writeInline`. `readInline` and `backtickPieces` now say they return text and code only.
- **The editor's own calls take no option yet.** `drawnPieces` reads every row with formulas on, since the editor's calls carry no kind. Step 8 passes `{ formulas: false }` for a formula row, a tag's name and a search node's query, after step 7 makes the room.
- **Between this step and step 9 no build goes to the user.** The editor shows a formula as the text `{=Left*2}`, so a row edited in that state is written with its formula as literal text (`{` ZWSP `=`) and its links as their labels.
- **Measured in Emacs** (31.1, Org 9.8.7, scratch): each of the 15 measured rows reads as the table says before the escapes, and as text and links after. Over 40,000 generated headings written by `writeInline`, the one left-out heading above is the only markup that starts or ends inside a formula; 6 headings hold a superscript or a subscript that takes a whole formula inside its braces, which the criterion allows.
- **Tests**: the shared run of the check, 20 files, 680 tests (652 before); the whole of `packages/shared`, 58 files, 1,063; `packages/org`, 35 files, 416; the desktop's `load-version`, `snapshot`, `unlinked-mentions`, `editor-dom`, `render-links`, `web-links`, `inline-code` and `inline-emphasis` tests, 8 files, 209. The load version stays 38 here: no corpus heading holds `{=`.

### Step 2. The org package's twin, the load version. fable/high, S

Files: `packages/org/src/links.ts`, `links.test.ts`, new `packages/org/src/inline-formula-crosscheck.test.ts`; `packages/desktop/electron/main/org-sync/load-version.ts`, the corpus under `electron/main/org-sync/corpus/workspace/`, `load-version.test.ts`.

1. `flattenBytes` reads a formula as `flattenLabel` does: at the bytes `{=` it decodes the rest and calls shared `readInlineFormulaAt` (the way `walkWebLink` calls `readWebLinkAt`), and writes 2.8.
2. The crosscheck: for the headings of step 1's generated set and of section 1's table after `escapeInlineFormulas`, uniorg's parse holds no markup object that starts or ends inside a formula's span except links, and `flattenOrgLabel` equals shared `flattenLabel`.
3. Add three headings to a corpus file with invented text: one formula with a link; two formulas in one heading; one inside bold. Raise `LOAD_VERSION` by one and record the digest as the test asks.
4. Add the same three headings to the org package's round-trip fixture (find it with `grep -ln "round" packages/org/src/*.test.ts`): load then save gives the same bytes.

Check: `cd packages/org && pnpm exec vitest run src` green; `cd packages/desktop && pnpm test:guarded electron/main/org-sync/load-version.test.ts` green.

**As built (2026-12-11).**

- **`links.ts`**: `inlineFormulaAt` reads a formula at the bytes `{=` with shared `readInlineFormulaAt` and gives `plainInlineFormula(body, flattenOrgLabel)`, escaped again as a web link's text is, since `flattenOrgLabel` unescapes the whole at its end. `flattenBytes` tries a link first, then a formula, at each byte, which is 2.3.
- **The crosscheck** (`inline-formula-crosscheck.test.ts`, 3 tests). uniorg gives a place only for an object's contents, so the test works each object's own place out from its siblings' and throws when a walk ends anywhere but at its parent's end. The 15 measured rows hold no markup starting or ending inside a formula once escaped, and the 8 that needed an escape do hold some as typed. Of the 200 generated headings, 138 are compared, holding 155 formulas; the labels of all 200 and of the measured rows are the same in `flattenOrgLabel` and `contentToPlainText`.
- **Two places where uniorg reads otherwise than Emacs, both outside section 1's table.**
  - A marker beside another `=` or `~`: uniorg reads one Emacs does not, the difference `inline-code-crosscheck.test.ts` already skips by the same rule. 62 of the 200 headings are left to the measure in Emacs for it.
  - An underlined formula, `_{=1}_`: uniorg tries a subscript first at a `_` and takes the formula's braces for its own; Emacs 31.1 tries the underline first (step 1's measure). The test lets through a subscript that is exactly the `_` and the formula after it, when Aleph reads that formula as underlined. No ZWSP could satisfy both: one after the `_` would end the underline in Emacs.
- **The org package holds no round-trip fixture of its own** (`packages/org/fixtures/` is empty). Its tests read the load version's corpus (`parse.test.ts`, `part.test.ts`, `uniorg-crosscheck.test.ts`), which gained the three headings, and `links.test.ts` gained a case that writes them with `serialize`, reads them with `parse` and writes the same bytes again. The desktop's `folder.test.ts` loads and saves the corpus both ways.
- **The corpus**: three rows under Budget in `home.org`, written as `writeInline` writes them: one formula with a link, two in one heading (each with its ZWSP after `{=`), one inside bold (a ZWSP before its `*`). Emacs reads the three as text and links, the third bold whole.
- **`LOAD_VERSION` is 39**, digest `5f7d76371fbeb25d`, with its reason in `load-version.test.ts`. The test was green after step 1 with the corpus as it was, and red only once the headings were in.
- **Tests**: `packages/org`, 36 files, 422 tests (35 and 416 before); the desktop's 11 test files that read the corpus (`change-sets`, `clone-repairs`, `folder`, `kept-index`, `load-version`, `properties-outline`, `reload-drawer-keys`, `reload-files`, `reload-parts`, `reload-plan`, `snapshot-format`), 435 passed and 1 expected failure, as before.

### Step 3. One stored form. fable/high, S

Files: `packages/shared/src/formula/inline.ts` (+ test), `packages/shared/src/row-text.ts` (+ test); `packages/desktop/electron/main/services/formula-text.ts` (+ test), `block-edits.ts`.

1. Shared: `storedInlineBody(shown, options)` = `canonicalFormula('=' + withoutEscapes(shown), options).slice(1)`; `shownInlineBody(stored, options)` = `withoutEscapes(displayFormula('=' + stored, options)).slice(1)`; `storedInlineText(content, options)` (in `row-text.ts`): the text read as pieces (`contentPieces`), each formula's body through `storedInlineBody`, the whole written by `writeInline`; returns `content` itself when it holds no formula (revised 2026-12-11, As built below).
2. Main: `storedRowText(db, content)` in `formula-text.ts`. In `updateBlock`, a row that is no formula, no code and no tag row stores `storedRowText(db, named)`. Every other place that calls `storedFormulaText` gains the same branch for such rows (`grep -rn storedFormulaText packages/desktop/electron`).
3. Window: `keptInlineBody(shown)` and `shownInlineBody(stored)` in `src/lib/formula-text.ts`, at the workspace's marks, written in step 9, which first calls them (As built below).

Tests: stored then shown then stored is stable at both decimal marks; `storedInlineText` applied twice equals once at both marks; the test file that holds `updateBlock`'s cases (find with `grep -ln "updateBlock" packages/desktop/electron/main/**/*.test.ts`) gains: a text with `{=sum([[id:a][A]] , 2)}` is stored as `{=SUM([[id:a][A]] ; 2)}` (FX2's stored form keeps spacing) with the escapes 2.5 gives, and a text with no `{=` is written byte for byte.

Check: the shared run of step 1 green; `pnpm test:guarded` on the test files touched, green.

**As built (2026-12-11).**

- **Taken default, 2026-12-11 (the main session's decision): the stored text is written by the one writer.** The plan's first definition, each body through `storedInlineBody` and then `escapeInlineFormulas`, met stop condition 4. Over 50,587 marker-heavy texts, 176 came out otherwise the second time (0.35%), at either decimal mark, and 19 of 10,000 texts written by `writeInline` changed under it. The cause: `escapeInlineFormulas` only adds zero-width spaces, and one it adds early can be made needless by a later one, which a second pass, starting with the outside ones in place, never adds. Smallest case: `==/{=*{==}`. The definition built: `storedInlineText` reads the text as pieces, puts each formula's body through `storedInlineBody`, and writes the whole with `writeInline`. Measured in scratch: twice equals once on all 101,174 checks (both marks), every one of 30,000 writer outputs comes back as it is, and the result differs from the first definition's in 266 of those texts. So `updateBlock` stores exactly what the window's serialiser writes.
- **Its cost, accepted:** the rest of a row that holds a formula is written as its next edit would write it. A pair of backticks becomes `~code~`, and a zero-width space the text needs no longer goes. A text with no formula is untouched, the same string.
- **Where the functions live.** `storedInlineBody` and `shownInlineBody` are in `formula/inline.ts`. `storedInlineText` is in `row-text.ts`, beside `contentPieces`: in `formula/inline.ts` it would import `org-inline.ts`, which imports `formula/inline.ts`.
- **The plan's example corrected:** `{=sum([[id:a][A]] , 2)}` is stored as `{=SUM([[id:a][A]] ; 2)}`. FX2's stored form keeps spacing.
- **Stored, shown, stored** is stable for a body that lexes at the workspace's marks, which the tests hold at both. A body typed with points in a comma workspace (`sum(1.5, 2.5)`) does not lex there: it is stored as typed, shown as `SUM(1,5; 2,5)` since the file's marks read it, and stored from then on as `SUM(1.5; 2.5)`. FX2's formula rows do the same.
- **Main.** `storedRowText(db, content)` in `formula-text.ts` reads the index's number settings only when the text holds `{=`. `updateBlock` picks the form in `storedText`: a formula row by `storedFormulaText`, code and a tag's name as they are, every other row by `storedRowText`. `updateBlock` was the one caller of `storedFormulaText` (Codebase-Memory and grep agree), so no other site gained the branch.
- **The window's two functions are left to step 9.** `keptInlineBody` and `shownInlineBody` in `src/lib/formula-text.ts` have no caller before it, and knip's count of unused exports holds at its baseline. They are two lines each over `storedInlineBody` and `shownInlineBody` at `workspaceFormulaOptions()`.
- **Tests**: `formula/inline.test.ts` 18 (2 more: the stored body, and stored, shown, stored at both marks); `row-text.test.ts` 4 more (the stored text, a text with no formula byte for byte, the rest of the row, twice equals once and writer outputs unchanged over the 200 seeded samples at both marks); the shared run of step 1's check, 20 files, 686 tests; `packages/shared` whole, 58 files, 1,069. Desktop: `formula-text.test.ts` 8 (4 more: stored with its escape and the same when written again, no `{=` byte for byte, a comma workspace, a formula row's and a code block's braces left alone), and with it `outline-edit`, `canonical`, `code-blocks`, `content-kind`, `formula-kept`, `sole-link-normalize`, `tag-fields`, `paste-rows` and `rename-undo`, 10 files, 127 tests. A tag's name holding `{=` has no test: `canonicalTagName` leaves it no brace.

### Step 4. The keeper's cells for a sentence. fable/high, L

Files: `packages/shared/src/formula/cell-key.ts` (+ test); new `packages/desktop/electron/main/services/formula-pass.ts`, `formula-inline.ts`, `formula-inline.test.ts`; `formula-kept.ts`, `formula-fields.ts`, `formula-columns.ts`, `formula-perf.test.ts`; the `formula_preview` channel's handler and `src/lib/formula-ipc.ts`.

1. `cell-key.ts`: move `rowHash`'s body here as `fnv1a32(text, basis = 0x811c9dc5)` (same result for the default basis; `rowHash` in `formula-columns.ts` becomes a call to it). `inlineCellKey(block, body)` = `` `${block}=${h1}${h2}` `` with `h1 = fnv1a32(bare)`, `h2 = fnv1a32(bare, h1)`, each `(n >>> 0).toString(36).padStart(7, '0')`, `bare = bareInlineBody(body)`. `inlineKeyParts(key): { block: string; hash: string } | null`: null when the key holds a space or no `=`.
2. `formula-pass.ts`: `class Pass` moves here unchanged, exported; `formula-kept.ts` imports it. This frees the lines the wiring below needs. `formula-kept.ts` must end at 1,000 lines or fewer.
3. `formula-fields.ts`: the body of `selfOf` that reads `HOLDERS_OF_VALUE` becomes an exported function `firstHolderOf(db, id): { placed: boolean; holders: string[]; self: string }` that `selfOf` calls.
4. `formula-inline.ts`, `class KeptInline`:
 - state: `byBlock: Map<string, Map<string, KeptF>>` (cells by key), `waiting: Map<string, Set<string>>`;
 - `cell(key)`, `has(block)`, `idle()`, `size()`, `reset()`;
 - `ensureRows(db, rows: ReadonlyArray<{ id: string; content: string }>): string[]`: for each formula in each row's text, a cell when none (`{ id: key, content: '=' + body, parsed: parseFormula('=' + body, FILE_FORMULA_OPTIONS), value: null, stale: true, reads: null, placed: true, self }`); `self` for the rows new to it comes from one statement naming which of them have a placement, and `firstHolderOf` for the others; returns every key of those rows;
 - `ensureKey(db, key)`: reads the row's text in one statement and calls `ensureRows`; when the text holds no formula with that key, adds the key to `waiting` and returns undefined;
 - `take(db, named: readonly string[], places: ReadonlySet<string>, mark: (id: string) => boolean, drop: (f: KeptF) => void): void`: for the named rows that have cells or waiting keys, one statement reads their texts (`json_each`); a cell whose body the text no longer holds is dropped through `drop`; a waiting key the text now holds gets its cell and is marked; a row gone drops all; a row named in `places` has its cells' `self` read again and each marked. `waiting` for those rows is cleared.
5. `formula-kept.ts`: `entry` ends with `?? this.inline.cell(id)`; `take`'s early return also asks `this.inline.idle()`; `take` calls `this.inline.take(...)` after `takeNamed`, with `drop` = `setReads(f, null)`; `valuesOf` answers an inline key through `ensureKey` then `resultFor` (pending when undefined), and leaves such keys out of `asked`; new `inlineFacts(ctx, rows: ReadonlyArray<{ id: string; content: string }>): Map<string, Record<string, KeptFormula>>`, which calls `ensureRows`, reads the cells of every link the new cells name that `direct` lacks in one `readCells` statement, then gives each key's `resultFor`; `reset` and `sizes` gain their line (`inlineCells`). `preview` takes `inline?: boolean` and passes an empty set to `transient` when true; the channel and `formulaPreview` carry it.

Tests (`formula-inline.test.ts`, on a real index as the FX2 keeper tests build one): a value for a formula reading a linked number; the number changes and `take` returns the key; the row's text changes its body: the old cell goes, a new key answers; two equal bodies in one row share a cell; a key asked before its text lands answers pending, and the row's next `take` returns it; `ABOVE` and `CHILDREN` read from the row; a value with no place reads from its first holder; a link to the row itself is no cycle; a trashed target gives `#REF!`; a rename's relabel keeps the key; a rebuild drops every cell and the next read makes them again.

Perf (`formula-perf.test.ts`): the first five lines of 2.14 and the memory line, each printed with its target.

Check: `cd packages/shared && pnpm exec vitest run src/formula` green; `cd packages/desktop && pnpm test:guarded electron/main/services/formula-inline.test.ts` and the keeper's existing test files (every `formula-*.test.ts` in `services/`) green; `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf` prints the lines; `wc -l electron/main/services/formula-kept.ts` is 1,000 or less.

**As built (2026-12-11).**

- **The key.** `inlineCellKey` and `inlineKeyParts` are in `cell-key.ts` with `fnv1a32`, which `rowHash` now calls. `inlineKeyParts` asks for an `=` exactly 14 characters before the end and no space, so a block id written outside Aleph that holds `=` is read as a key only when it ends in that shape. The key is built by a join: a template literal leaves a rope the keeper would hold for every cell.
- **The cells of a row are one cell, or an array from the second** (the plan's map of maps cost more for one formula a row, the common case). `KeptInline.cell(key)` reads the row from the key and finds the cell among the row's few.
- **A cell is lean** (`InlineCell`): its key, its text, THIS, its value, and what it read, kept as the linked ids alone when it read nothing else. Its parse is held from the read that asks for its links to the end of its evaluation, and made again by the next (2 µs a body, section 1). It has no `placed`: `self` is read once, when the row's first cell is made, and again when a change set names the row in `places`.
- **`ensureKey` is built as a batch**, inside `KeptInline.valuesOf(ctx, keys)`: the rows of every key with no cell are read in one statement, a key the text lacks waits. `KeptInline.facts(ctx, rows)` is the list's read. Both sit in `formula-inline.ts` behind `InlineHost` (the keeper's `resultFor`, `keptCell` and `decimalMark`, its `direct` map and `byValue`, and whether it is open), so `formula-kept.ts` gained 15 lines after `Pass` left: 995 of 1,000.
- **`take` returns the cells let go** and the keeper takes their reads away (the plan's `drop` callback, one line fewer). One statement reads the named rows that have cells or keys waiting: text, kind, and whether the row has a place. A row whose text keeps a key keeps its cell and its value.
- **A formula row and a code block hold no such formula** (2.7): the row's read answers them an empty text, so a key asked of one waits and is dropped at the row's next change set.
- **A relabel keeps the cell.** The same key with another text (a linked node renamed) rewrites the cell's text at the next list read; its value stands.
- **Before an open** (and between a rebuild and its open) `facts` is empty and every key asked is pending: no cell is made, as FX2's `valuesOf` does.
- **The scan** is `inlineFormulaSpans` and then `withoutEscapes` on each body, as `tokenize` reads a row.
- **"A link to the row itself is no cycle" is tested on a text written straight into the index**, as a load leaves it: `updateBlock` turns a link to the row itself into its label (`canonicalizeContentLinks`), so no write through Aleph makes one. The preview's `inline` flag has its own test: a formula row that reads the sentence's row makes the plain preview `#REF!` and the inline one a value.
- **Tests.** `cell-key.test.ts` 8 (5 new: FNV's vectors, the key's shape, stable through a rename and an escape, other bodies and rows, what is no key). `formula-inline.test.ts` 19: the plan's eleven, and the first read in 2 statements and none after; no statement for a write naming nothing read and one for a write to its row; rows of several keys read in one statement; `[@Price]*[@Qty]`; a first holder changing, both keys named; none in a formula row or a code block; a key no id and no property cell shares; the preview; and two walks of 300 steps over the writer's operations (one with the lists past the keeper's lengths and read late), each sentence's values equal to a keeper's opened after every write. With them: shared `src/formula` 16 files, 603 tests; the keeper's files (`formula-inline`, `-kept`, `-fields`, `-columns`, `-candidates`, `-field-candidates`, `-rows-asked`, `-text`, `-world`) `statement-scans` and `connection-formula`, 11 files, 200 tests.
- **Measured** (`formula-perf.test.ts`, "the sentences' cells", `ALEPH_PERF=1`, on the Mac under the measuring lock, 2026-12-11, three runs: its describe alone, its file alone, and beside `formula-perf-fields.test.ts`; 10,000 sentences each reading a number row of its own, and five rows of 20 formulas; each time the fastest of a run's tries, the three runs' range):

| Line | 100,000 blocks | 1,000,000 blocks | Target |
|---|---|---|---|
| Facts for 1,000 rows, first read | 2 statements, 7.7 to 9.9 ms | 2 statements, 7.4 to 9.8 ms | 2, 30 ms |
| The same, read again | 0 statements, 1.1 to 1.5 ms | 0 statements, 0.9 to 1.2 ms | 0, 3 ms |
| One row holding 20 formulas, first values | 0.24 to 0.35 ms | 0.20 to 0.40 ms | 2 ms |
| A digit typed in a number one sentence reads, among 10,100 cells | 1 statement, 0.05 to 0.07 ms | 1 statement, 0.04 to 0.07 ms | 1 ms, as many statements |
| A write naming nothing a formula reads | 0 statements | 0 statements | 0 |
| A write to a row with kept cells | 1 statement | 1 statement | 1 |
| Memory a cell | 571 to 583 bytes | 481 to 578 bytes | 600 bytes |

- **How the memory line got there.** The first build measured 1,311 bytes a cell. The parse kept for each cell and the array each row grew by a push were 629 of them; the key and the text held as ropes over the row's text 58; the two read fields folded into one 10. That left 614 with the code compiled while the cells were counted and one collection at each end. The perf describe now runs the reads once on a keeper of its own first and collects twice, as `formula-perf-fields.test.ts` does: the table's numbers. A probe that emptied the keeper part by part gave, a cell: the row's map entry, the cell and its key 244; its text 72; the linked id 56; the value 33; the reverse map's entry 45; the linked node's cell and its map entry 86. That is 536, and the rest stayed after the keeper was reset.
- **Two lines of FX3 and FX4 in the same perf files are red today, at HEAD as with this step** (a scratch worktree at fdebdcda, the same lock): the picker's candidates at 1,000,000 blocks where a number is taken, 51 ms at HEAD and 44 to 73 ms with this step against 40 ms, its search alone 40 to 59 ms; and the first snapshot's cost a node added, 3.17 and 3.34 µs at HEAD, 3.09 to 3.47 µs with this step, against 3 µs (recorded 2.82 to 2.85 on 2026-12-10). Neither path runs code this step changed. Reported to the main session; left as they are.
- **Left out of the plan's list**: `KeptInline.ensureRows`, `ensureKey` and `has`, which nothing calls. The list's read and the keys' read go through `facts` and `valuesOf`; step 6's snapshot read joins them.

### Step 5. Values reach the windows. fable/high, M

Files: `packages/shared/src/types/row-facts.ts`; `packages/desktop/electron/main/services/row-facts.ts` (+ its test); `packages/desktop/src/lib/land-changes.ts` (+ test).

1. `RowFacts.inline?: Record<string, KeptFormula>`, present only on a row whose text holds `{=`, where a keeper runs.
2. `attachRowFacts`: its rows' type gains `content?: string`; the rows whose content includes `{=` and whose kind is no formula and no code go to `ctx.formulas.inlineFacts` in one call; each gets its record.
3. `landFormulas`: a key with `inlineKeyParts(id) !== null` adds its topic and is left out of `listed` (no row is read again for it).

Tests: a list of rows, two with formulas, gets `inline` on those two alone, with the statement count of 2.14; a change set naming an inline key raises its `formula:<key>` topic and names no list.

Check: `pnpm test:guarded` on the two test files, green.

**As built (2026-12-11).**

- **`RowFacts.inline`** is a record of key to value, present on a row whose text holds at least one formula, where a keeper runs and is open. A row whose text holds `{=` and no formula carries none. Nor does any row between a rebuild and its open; that open ends by telling the windows every value changed (`heard('all')`), every list on screen is read again, and the rows carry them then.
- **`attachRowFacts`** sends the rows whose text holds `{=`, a formula row and a code block aside, to `ctx.formulas.inlineFacts` in one call (`batchInlineFacts`). It passes no word on which rows have a place: a list of entries (References, a tag's page, the Trash) can hold a value with none, so the keeper's one statement says it for the rows new to it. The three callers (`getChildren`, `finishWindow`, `finishRows`, by Codebase-Memory and grep alike) pass rows whose blocks carry their text.
- **Rows past `ROW_FACTS_CAP`** carry no facts, as before; a chip there reads its key (step 8's hook, by `read_formula_values`).
- **`landFormulas`** leaves a sentence's key out of the blocks whose rows are read again. Before, the key itself joined that set and matched no row, so the outcome is the same; the set no longer takes an entry that names nothing.
- **Tests**: `row-facts.test.ts`, "a sentence's facts": two rows of five carry `inline` (a row with an open brace alone, a code block and a plain row carry none), none with no keeper or before its open, the list's own statements plus 2 the first time and the list's own alone after. `land-changes.test.ts`: a sentence's key raises `formula:<key>`, no list and no row, with the row on screen; beside a formula row's id, that row's list alone. The two files: 78 tests, 2 of them new.

### Step 6. The snapshot and the MCP. fable/high, M

Files: `packages/shared/src/types/snapshot.ts`, `packages/shared/src/snapshot-format.ts` (+ test); new `packages/desktop/electron/main/org-sync/snapshot-inline.ts`; `org-sync/snapshot.ts`, its test; `docs/formats/snapshot-and-captures.md`; `electron/main/services/connection-formulas.ts`, `connection-tools.ts` (+ test).

1. `SnapshotRun`'s `text` variant gains `formula?: { value?: string; error?: { token: string; words: string } }`. The format check accepts it on a `text` run only.
2. `runOf` writes a formula piece as `{ t: 'text', s: <2.8>, formula: {}, em }`. A row with a formula always has runs.
3. `snapshot-inline.ts`: `inlineNodesOf(snapshot)` (the ids of nodes with a run holding `formula`) and `withInline(snapshot, worked: ReadonlyMap<string, SnapshotFormula[]>)`, which fills the runs in order. The keeper gains `inlineSnapshotOf(ctx, ids)`: `ensureRows` from one statement reading those rows' texts, then each cell's value through `snapshotFormula`, pending ones left empty. `workedOf` and the three places that call it carry it beside `formulas`, and `withInline` runs where `withFormulas` does. The build's result names the nodes the way it names `formulaNodes`.
4. The format doc gains the key, with an invented example.
5. `connection-formulas.ts`: `inlineFormulasOf(ctx, id, content)` gives 2.18's list; `read_node` adds `formulas` when the list is not empty; `read_node`'s description gains "For a sentence that holds formulas, each with its value."; the guide gains, after the line on formula nodes: "- A sentence can hold a formula between {= and }, as in We have {=[[Left]]*2} left. read_node lists each with its value; the file holds the formula alone." Write both with the UX copy skill `docs/voice-and-words.md` names; keep these words unless the guide's rules ask for a change.

Tests: the snapshot of a workspace with one such row holds the run with its value, and `title` equals the runs joined; a pending cell leaves `formula: {}`; the format check passes it and refuses `formula` on a link run; `read_node` lists the formula with its value; a write through the MCP's text tool with a lower-case body is stored in the stored form.

Check: `pnpm test:guarded` on the snapshot's, the format's and the connection tools' test files, green; `wc -l` of `snapshot.ts` and `connection-tools.ts` under 1,000.

**As built (2026-12-11).**

- **The run.** `SnapshotRun`'s `text` variant holds `formula?: SnapshotRunFormula`, a node's `SnapshotFormula` less its `name`. `snapshotProblems` takes it on a `text` run alone, with a value, an error or neither, and names one on another kind of run, one that is no object, a value that is no string, an error with no token and words, and both at once. `runOf` writes `formula: {}` on every formula piece, so a row holding a formula always has runs and its `title` is its runs joined.
- **Added to the plan's shape: each worked formula carries its plain text.** The keeper answers `Map<node, SnapshotInline[]>`, `SnapshotInline` being `{ s, formula }` (shared types), and `withInline` fills a run only while its `s` is the formula's. The build reads the index at one moment and the keeper answers at the write, after the searches ran: a row edited in between would have taken the values of other formulas by position. From the first run that differs the row's runs stay empty, and the snapshot after its save fills them.
- **The keeper.** `KeptInline.snapshotOf(ctx, ids, options)`: one statement reads the named rows' texts with whether each has a place, cells are made for the formulas new to it, the linked nodes' cells come in a second statement, and each formula of each text is answered in the text's order (two equal bodies answer twice from their one cell). A value that is no error is shown by `formulaShown`; an error goes through `snapshotFormula`, whose words read the formula again. `FormulaKeeper.inlineSnapshotOf` is one line over it, and `formula-kept.ts` stands at 999 lines. Nothing is answered before an open: the runs stay `{}`.
- **The plumbing.** `SnapshotBuilt.inlineNodes` (`inlineNodesOf`), `SnapshotWorked.inline`, the thread's `write` message and `snapshot-worker.ts` carry it; `SnapshotBuilder.write` and `SnapshotWriter.flush` run `withInline` after `withFormulas`; `workedOf` takes the context and the built snapshot's two lists; the session gives `inline: (ctx, ids) => s.formulas.inlineSnapshotOf(ctx, ids)` (`session/copies.ts`). `snapshot.ts` is 917 lines.
- **The phone's fixture is left to step 12**, which gives it the run. `Snapshot.swift` reads a run through a keyed container naming `s`, `em`, `t`, `id`, `href` and `path`, so a key it does not name is passed over. That was read in the code here; no phone test was run. Stop condition 11 is not met by that reading, and the phone's tests are step 12's check.
- **The MCP.** `inlineFormulasOf(ctx, block)` takes the block for its kind: a formula node's and a code block's braces are their own. Each entry is `formula`, the body at the workspace's marks with its links as links (`shownInlineBody`), and `value`, `error` or `calculating`. With a keeper not open yet every entry says `calculating`; with no keeper the list is left out, as a formula node's value is. `read_node` adds `formulas` when the list holds any. The description's sentence and the guide's line are the plan's words, checked against `docs/voice-and-words.md` with the UX copy skill: no rule asked for a change. `connection-tools.ts` is 962 lines.
- **The format doc** has the key, in the run's paragraph and in one of its own, with an invented example.
- **Tests.** Shared `snapshot-format.test.ts` 13 (1 new: the key on a text run in its three states, and the five wrong shapes). New `org-sync/snapshot-inline.test.ts` 4: the runs with a value and an error, `title` the runs joined, the nodes named, the format's check, and the next snapshot after the number changed; a keeper not open leaves `formula: {}`; a row edited between build and write; the same file from the snapshot's thread as from the main process. `connection-formula.test.ts` 15 (4 new: the list with a value and an error and none for a formula node; a comma workspace's marks, `calculating`, and none with no keeper; `edit_node` with `{=sum(1, 2)}` stored as `{=SUM(1; 2)}`; the guide's line). With `snapshot`, `snapshot-format`, `snapshot-thread`, `snapshot-reopen`, `connection-tools`, `formula-inline`, `formula-kept`, `formula-fields` and `row-facts`: 11 files, 200 tests.
- **Measured, with no target in 2.14** (`formula-perf.test.ts`, the same describe, under the lock): the snapshot's read of 10,000 sentences is one task on the main process, 92 ms and 2 statements by a keeper that holds none of their cells, 31 ms and 1 statement after (122 and 54 ms before errors alone read their formula again). That is under the 250 ms line and over a frame from about 5,000 formulas. FX4 slices its properties' values for the snapshot (`ComputedReads`); this read is whole. For step 13's ledger and the main session's call.
- **Not verified here**: a session's own snapshot carrying the runs (the wiring in `session/copies.ts` is held by the type alone until an e2e reads a snapshot), and the phone.

### Step 7. Make room in `editor-dom.ts`. opus/high, S

Files: `packages/desktop/src/lib/editor-dom.ts`; new `src/lib/code-editor-dom.ts`; every importer.

Move, unchanged, the section "A code block's editor" (`isCodeEditor`, `readCode`, `codeHtml`, `setCode`, `codeSelection`, `setCodeSelection`, `normalizeCode`, `applyCodeEdit`, with its comment), plus `escapeText` and `rangeIn`, to `code-editor-dom.ts`. `editor-dom.ts` imports what it still calls from there; nothing in the new file imports `editor-dom.ts`. Repoint every importer (`grep -rn "codeSelection\|applyCodeEdit\|normalizeCode" packages/desktop/src packages/desktop/e2e`). Ask Codebase-Memory for each moved function's callers first. No behaviour changes; this is a move with every edge known.

Check: `pnpm test:guarded src/lib/editor-dom.test.ts src/lib/code-editor.test.ts` green; `pnpm depcruise` and `pnpm knip` green; `wc -l src/lib/editor-dom.ts` is 1,895 or less.

**As built (2026-12-11).**

- **Moved**: the section, `escapeText` and `rangeIn` to `src/lib/code-editor-dom.ts` (96 lines). `editor-dom.ts` imports `codeHtml`, `isCodeEditor`, `normalizeCode`, `rangeIn`, `readCode`, `setCode` and `setCodeSelection` from it, and stands at 1,874 lines (1,972 before; its ceiling is left as it is). Nothing in the new file imports `editor-dom.ts`.
- **Repointed**: `useBlockEditor.ts` (1,613 lines, 2 fewer), `useCodeBlock.ts` and `code-editor.test.ts`. Codebase-Memory's callers and grep named the same three.
- **Two lines written otherwise, same behaviour**: in a new file the lint's frozen violations of `editor-dom.ts` don't follow, and two moved lines broke `prefer-optional-chain`. `rangeIn` returns null first when there is no range; `setCodeSelection` reads `text?.nodeType`. The new file is in Prettier's form.
- **Tests**: `editor-dom.test.ts`, `code-editor.test.ts` and every test under `src/hooks`, 22 files, 169 tests; `pnpm depcruise`, `knip`, `check:readmes` and the typecheck green.

### Step 8. The chip at rest. opus/high, L

Files: `src/lib/render-links.ts` (+ test); `src/lib/editor-dom.ts` (+ test); new `src/lib/inline-formula-dom.ts` (+ test), `src/hooks/useInlineFormulas.ts`; `src/components/outline-item/useRowEditor.tsx` (the hook's call); `src/styles/outliner.css`; new `e2e/formula-in-a-sentence.spec.ts`.

1. `inline-formula-dom.ts`: `formulaChipHtml(piece)` and `appendFormulaChip(parent, piece)` build 2.20's closed chip with the body in the shown form (`shownInlineBody`, then `linkPieces(body, { formulas: false })` through the existing piece renderers); `readFormulaChip(chip): ReadPiece[]` reads the body's children with the editor's own walk, joins them to the shown body, turns it to the stored form, and returns one formula piece, or text and link pieces when `{=` + stored + `}` does not scan as one whole formula; `chipKey(blockId, chip)`; `paintChip(chip, kept | undefined)` sets `data-formula-key`, `data-formula-state`, `data-formula-value`, `data-formula-words` and `aria-label` by 2.25, using `formulaShown` as `FormulaRest` does.
2. `render-links.ts`: `piecesHtml` calls `formulaChipHtml`; `contentToVisibleText` gives 2.20's count.
3. `editor-dom.ts`: `appendPieces` calls `appendFormulaChip`; `readEditor` calls `readFormulaChip` at a `.inline-formula`; `ReadPiece` and `toInlinePiece` carry the piece; `ATOMIC_ISLANDS` gains `.inline-formula:not(.is-open)`; `locateVisibleOffset` lands beside a closed chip and inside an open one's body.
4. `useInlineFormulas({ divRef, blockId, content, facts, readOnly, assist })`: on by 2.7. Part one, here: after each draw of the row and on each change of the value store, paint every chip of the editor from `formulaValueOf(key)`, first noting `facts.inline`, and `holdFormulaValue(key, fact, subscribe)` for each key, with the `subscribe` `useFormulaValue` uses.
5. CSS by 2.20 and 2.25, beside the formula row's rules.

Tests: `inline-formula-dom.test.ts` and `editor-dom.test.ts`: content to DOM to content is byte-equal for each heading of section 1's table (escaped) and for a body at a comma decimal mark; the visible length equals `contentToVisibleText`'s; an unpainted chip shows its text. The e2e spec's first cases, on a workspace file written with invented rows: the sentence reads "we have 1 240 left" at rest; the file's bytes are unchanged after a focus and a blur of the row; the linked number changes and the sentence follows with no reload; the value's digits and the next word's digits sit on one baseline within 0.75 px by `e2e/ink.ts`, in the light and the dark theme; an error shows its token in `--danger` (resolved colour compared, as the token probe does).

Check: the unit files green by `pnpm test:guarded`; the spec green against a scratch build (`docs/testing.md`, the scratch build): `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph pnpm exec playwright test e2e/formula-in-a-sentence.spec.ts --workers=1`.

**As built (2026-12-11).**

- **`inline-formula-dom.ts`** imports neither `editor-dom.ts` nor `render-links.ts`, which import it (dependency-cruiser refuses a circle). The body's pills are drawn by the caller's own builder, passed in: `appendFormulaChip(parent, stored, appendPiece)` and `formulaChipHtml(stored, pieceHtml)`. The body is split by `formulaBodyPieces(stored)`: `shownInlineBody`, then text and each `[[…]]` link whole (`linkPieces(link, { formulas: false })`). Its text is never read for markup or addresses, so `{=2 *3* 4}` keeps its stars and a URL in a string stays text.
- **`readFormulaChip(chip, em)`** gives one formula piece or null. Null (broken marks, or a body that no longer scans) makes the editor's read walk the chip as nested text and pills, which is the unwrap 2.22 asks for, with the caret's points placed as for any text. The formula piece carries `label`, the chip's text as counted, so the editor's units, lengths and selection code treat it as an island beside pills (`isAtom`, now a type guard).
- **The edge spaces are counted.** A body that starts or ends with a pill, or is empty, holds a zero-width space at that edge, and `contentToVisibleText` counts them, as the DOM does: `{=[[id:a][Left]]*2}` counts as `{=` ZWSP `Left*2}`. The plan's count without them would put every caret offset after such a chip one off.
- **2.7 in the editor.** `takesInlineFormulas(el)`: no chip in an editor inside a formula row's cell (`.is-formula`); a code block's editor is caught before (`isCodeEditor`). The first paint takes `renderEditorHtml(content, { code, formulas })`, through `usePillModeEditor`'s new `formulas` (`useRowContent` passes `!isFormula`, one line). A hoisted formula's title (`useTitleEditor`) still draws a `{=` inside its strings as a chip: step 11 gives the title its rule.
- **`drawnPieces` and `DrawnPiece` are gone**; `piecesHtml` takes `LinkPiece`s. `contentToVisibleText(content, options?)` gives the chip's text. `locateVisibleOffset` counts a closed chip once and moves an offset inside an open chip's mark into its body or out beside the chip (`besideMark`); `ATOMIC_ISLANDS` gains closed chips, so a cut from inside one puts it whole in one half. `ensureTrailingTextNode` and the first paint put a space after a chip at a row's end, as after a pill.
- **`useInlineFormulas({ divRef, blockId, content, facts, on })`** (`useRowEditor.tsx`, on where `decoration.mentions` and the row is no formula, code or tag's name). It paints after each draw of a row whose text holds `{=`, at each change of the value store, and when the editor's nodes change with no draw (a `MutationObserver` on child lists: an undo, a merge, a redraw of mentions). Each key is held once a row (`holdFormulaValue`), so a pending key is asked once and then heard. `readOnly` and `assist` join it in steps 9 and 10, which use them. FX2's window check (`useShownCheck`) is not run for a sentence's values.
- **`paintChip(chip, key, kept)`**: `data-formula-key`, `-state` (`value`, `pending`, `error`, `empty`), `-value`, `-words`, and `role="img"` with an `aria-label` (the value, "Calculating…", or the token and its words) while something is drawn in its place. An empty result draws nothing and leaves the formula's text, faint. Attributes are set only when they change.
- **CSS** (`outliner.css`, after the formula row's rules), by 2.25: closed with a value, the children hide and `::after` draws it in the row's ink, figures of one width, a dotted `--ink-faint` line under it at `--link-pad`; pending faint with no line; an error's token in `--danger`; with no value the chip's text in `--ink-faint`; the text cursor. Every state changes at once (motion rules 1, 2 and 6). No new token.
- **`keptInlineBody` and `shownInlineBody`** (window, `src/lib/formula-text.ts`) are written here, where they are first called.
- **Measured from the pixels** (`e2e/formula-in-a-sentence.spec.ts`, with the dotted line left out while the digits are read): the value's digits against the next word's digits, 0.00 px in light and 0.00 px in dark (bound 0.75). The error's token's colour equals the theme's resolved `--danger` in both. Screenshots of both themes looked at in the scratchpad.
- **Tests**: `inline-formula-dom.test.ts` 10 (section 1's 15 headings, escaped, byte for byte from both draws and counted as `contentToVisibleText` counts; the closed chip's shape; a comma mark; a formula row's braces; broken and unscannable chips; a caret offset inside a chip; the key; the four paints; an unpainted chip); `editor-dom.test.ts` 1 more (a chip pasted live and cut whole); `render-links.test.ts`'s step 1 case now holds the chip. With the neighbours (`editor-seed`, `pill-link-click`, `pill-slots`, `useAutoRenamePills`, `useFormulaAssist`, `useTitleEditor` and its formula file, `code-editor`, `drawn-caret`, `formula-assist`, `-picker-values`, `-pointing`, `-text`, `-values`, `inline-code`, `inline-emphasis`, `web-links`, `services/history`, `src/styles`): 38 files, 512 tests. E2E on a scratch build: the new spec, 4 tests, and `formula-rows`, `formula-picker`, `inline-code`, `inline-emphasis`, `code-blocks`, `pill-backspace`, `pill-to-editor`, `caret-continuity`, `delete-caret`: 46 passed.

### Step 9. Under the caret. opus/high, L

Files: `src/lib/inline-formula-dom.ts`, `src/hooks/useInlineFormulas.ts`, `src/hooks/useBlockEditor.ts` (at most 6 lines: the repair pass beside `repairInlineCode`, and the triggers' guard), `src/lib/editor-dom.ts` (`serializeSelection`), the row's key chain where `onFormulaKeyDown` is asked; the e2e spec.

**First, a probe**, a scratch spec in the scratchpad (never beside the suite): in the packaged scratch build, a row with a chip; flip `contenteditable` off and on by script with the caret beside it and inside it; read `document.activeElement`, the selection's anchor node and the drawn caret's box after each flip. Go on only if the editor keeps the focus and the caret stays where it was set.

Then: `openChip`, `closeChip`, `openChipIn(el)`, `repairInlineFormulas(el)`, `wrapTypedFormula(el)` in `inline-formula-dom.ts`; the keys, the pointer and `selectionchange` of 2.21 and the `beforeinput` of 2.22 in the hook, with `data-in-range` set at `selectionchange`; after an edit the hook makes itself, it tells the row's editor through the path `insertInto` uses (`INSERT_EVENT`, `src/lib/insert-link.ts`); the drawn caret is measured again after a close (schedule it the way `useDrawnCaret` hears a mutation: toggle goes through an attribute its observer filters, so add `data-formula-open` to the chip beside the class and to the observer's `attributeFilter`); 2.23 in `serializeSelection` and the copy handler.

Tests: unit cases for wrap, repair, unwrap, open and close on a jsdom editor. E2E, each with the caret's place read back: every row of 2.21's table; `{` then `=` makes a chip and `1+2` then `→` shows `3`; Backspace on an empty one removes it; the bell on a non-empty one; paste of `a {=1+2} b` as plain text makes a chip; copy of the sentence gives the value as plain text and the formula in Aleph's flavour, and pasting in another row gives the formula; undo and redo across making and editing one; Enter beside a closed chip splits the row with the chip whole; typing right before and right after a closed chip lands outside it; a range selection across a chip paints it.

Check: unit files green; the spec green as in step 8; `wc -l src/hooks/useBlockEditor.ts` is 1,621 or less.

**As built (2026-12-11).**

- **The probe** (a scratch spec in the scratchpad, on the packaged scratch build): with the caret after a closed chip, before it, and inside an open body, each flip of `contenteditable` left `document.activeElement` on the editor and the selection's anchor where it was set, and the drawn caret where it stood. Typing in the open body landed in it (`1/0` to `12/0`). A chip closed with the caret still inside keeps the anchor in its hidden body, so the close always sets the caret beside it first, as 2.21 says. A band laid by `data-…` over the `::after` value drew the selection's colour (214,217,242 in light, the words' own). One read seemed to leave the drawn caret behind an arrow over a closed chip; read again 50 ms later it stood after the chip, as after a pill: the first read came two frames after the key, before the caret's measure.
- **A new file, `src/lib/inline-formula-edit.ts`**, holds the gestures (`openChip`, `closeChip`, `openChipIn`, `caretInOpenChip`, `formulaKeyDown`, `followSelection`, `openChipAtPress`, `wrapTypedFormula`, `repairInlineFormulas`). The plan put them in `inline-formula-dom.ts`, which `editor-dom.ts` imports to draw and read a chip, so it cannot import the editor's caret helpers (`setCursorBesideChip`, `getCursorOffset`, `chipBesideCursor`) or `insert-link.ts` without a circle dependency-cruiser refuses. Shape and paint stay in `inline-formula-dom.ts`. `appendBodyPiece` is exported from `editor-dom.ts` so a close draws the body again with the editor's own pills; `chipBesideCursor` takes the kind of chip as an optional third argument (its one caller keeps file chips and web links).
- **The marks are closed to typing** (`contenteditable="false"` on each, open or closed). The first e2e run showed why: a key typed with the caret at the open body's start went into the `{=` mark's text node (Chromium puts an insert at a text node's start into the text before it), the marks no longer read `{=`, and the repair pass unwrapped the chip into text. With the marks closed, the caret can't stand in one, the insert stays in the body, and a selection can't cut a mark. 2.20's DOM gains the attribute on the two marks; step 8's draws and `render-links.test.ts` follow.
- **The selection's band uses D56's marker.** `lib/selection-atoms.ts`'s atoms gain `.inline-formula`, so a closed chip a selection covers takes `data-in-selection`, as a chip and a link do, and its band is the link's `::before` (`1lh`, from the chip's box, which has no pad below). The plan named a new `data-in-range` set by this hook; one marker for every atom keeps one rule (rule 10). Measured: the band over the value stands at the words' band's top (0.00 px) and is the line's height (22.50 px on a 22.5 px line), in both themes.
- **The open state** (2.25): the marks in `--ink-faint`, the body in the row's ink, then `→ value` after `--space-2`, faint. The value is drawn after the closing mark, which holds it too (`paintChip` writes `data-formula-value` there as well), so the caret's end of the body is the text's. An error's token is in `--danger` and its words follow in `--ink-muted`, from the chip's own `::after`. While open, a chip is not painted again (its key changes at each key typed, and a paint would ask for it): it shows the value it had when it opened, or none for a new one, until it closes; the live result is step 10's. Opening and closing change at once (motion rules 1 and 6). Measured: an open chip's value against its body's digits, 0.25 px in light and in dark.
- **The hook** (`useInlineFormulas`) gains `editable` and returns `onInlineFormulaKeyDown`, asked in `useRowEditor`'s key chain after the formula picker's. Its listeners: `beforeinput` (the `{=` gesture), `mousedown` (a press on a closed chip, plain left button, first click), `focus` and `blur`; `selectionchange` is heard only while the editor has the focus, so one editor listens at a time. A chip open as the editor loses the focus closes. The paint's observer also hears `data-formula-open`, so a chip closing on a new body is painted and its key held at once (2.15's third way). `useDrawnCaret`'s observer hears `data-formula-open` too.
- **`useBlockEditor.ts` gains 6 lines (1,613 to 1,619)**: the two imports, `caretInOpenChip` read once per input, the repair pass beside `repairInlineCode` (both off inside an open chip, with the triggers and the auto-link), and the copy's second flavour. A paste reads Aleph's flavour first, in the line that read `text/plain`.
- **Copy (2.23)**: `copiedSelection(el)` in `editor-dom.ts` gives Aleph's text and the plain text, each whole chip in the plain one as its value or its error's token, its formula while it has neither. The copy writes `text/plain` and, when they differ, `TEXT_CLIPBOARD_MIME` (`application/x-aleph-text`, `@aleph/shared`'s `rows-clipboard.ts`), which a paste in a row reads first. `serializeSelection` counts a chip as a link, so a selection holding one takes no link. Rows copied whole (the outline's selection, `ROWS_CLIPBOARD_MIME`) are unchanged: their `text/plain` holds the formula.
- **Known limits.** A key beside a chip inside emphasis does not open it (`chipBesideCursor` reads the editor's own children). The repair pass wraps a formula standing in one text node: a `{=` typed as text before a pill and closed after it stays text. An open body that no longer scans (a string left open) is saved as text, which the writer escapes, as 2.22 accepts.
- **No new string.** "Calculating…" and the error's words are FX2's.
- **Tests**: `inline-formula-edit.test.ts` 18 (`{` then `=`, and where it makes nothing; wrap, an unended formula, unwrap; each key of 2.21 open and closed, with the modifiers left to the browser; one chip open at a time; a close drawing the body again; the selection's two rules; a closed chip as an atom of a selection; copy with a value and with none). With the neighbours of step 8 and `selection-atoms`, `plain-paste`: 41 files, 541 tests. E2E on a scratch build, `formula-in-a-sentence.spec.ts` 11 (step 8's 4; every row of 2.21 with the caret's place read back, a press, a press elsewhere, Tab; `{` `=` `1+2` `→` shows 3, undo and redo across it; the bell and an empty one's Backspace; copy and paste both ways and a plain paste; Enter beside a chip and typing beside one; the band in both themes; the open value's line in both themes), with `formula-rows`, `formula-picker`, `inline-code`, `inline-emphasis`, `code-blocks`, `pill-backspace`, `pill-to-editor`, `caret-continuity`, `delete-caret`, `drawn-caret`, `cut-links`, `attachments`, `rows-clipboard`, `right-click-caret`: 93 passed.

### Step 10. The picker, the signature, pointing, the live result. opus/high, M

Files: `src/lib/formula-assist.ts` (+ test), `src/lib/formula-pointing.ts`, `src/hooks/useFormulaAssist.ts`, `src/hooks/useInlineFormulas.ts`, `src/components/outline-item/useRowContent.tsx` or `useRowFormula.tsx` (the popups), `src/styles/outliner.css`; the e2e spec.

`FormulaAssist`'s options gain `host` and `lead` (2.24); `FormulaPointing` takes the host for its listeners and its focus check. The handle's making moves out of `useFormulaAssist` into `useAssistHandle()`, which both hooks call. On open the hook builds the store and the pointing and attaches them to its handle; on close it disposes and detaches. `<FormulaAssistPopups>` is drawn for a row whose text holds `{=`; the first `{=` typed in a row draws the row once, by the `bump` the formula row's gestures use. The pills' faint values use `useRowFormula`'s reader, moved to a function both call, and the CSS selector gains `.inline-formula.is-open .inline-link[data-formula-value]`. The live result follows 2.16.

Tests: `formula-assist.test.ts` gains the same cases it has for a row, run with `host` and `lead` on a body inside a sentence (offsets, a pick's insert, the signature's slot). E2E: type `{=su`, the picker offers SUM, Enter picks it and the signature shows; type a node's name, pick it, a pill stands in the body with its faint value; point at a row with the pointer and it lands as a link; `→ 3` follows 300 ms after `1+2`; Esc closes the picker, then the chip. Ink: the `→ value` text and the body's digits within 0.75 px, both themes.

Check: `pnpm test:guarded src/lib/formula-assist.test.ts` and the FX3 unit files green; FX3's own e2e spec and this one green.

**As built (2026-12-11).**

- **`FormulaAssist` takes a fifth argument, `place: { host?, lead? }`.** The store reads the open body (`splitAtCursor(body)`), puts `lead` before its text, and takes the visible text and the caret from `host`, the row's editor. Its offsets back from the caret then count in the host's text with no shift of their own: a word, an `@` and a function's name all stand inside the body. An offset into the lead is clamped to the body's start. Inserts, `setCursorAt` and the focus check go to the host. `FormulaPointing` needed no change: its editor is the host, which keeps its own row out of what a press can link.
- **The handle and the keys.** `useAssistHandle()` and `pickerKeyDown(handle, e)` are exported from `useFormulaAssist.ts`, which both hooks call. `assistOpenFormula(chip, host, self, handle)` there builds the store and the pointing on an open chip, reads at each input and caret move inside its body, and sets the picker's ARIA on the host. `useInlineFormulas` asks the picker's keys before 2.21's, so Enter, Tab, the arrows and Esc are the picker's while it shows: a first Esc closes the picker, a second the chip.
- **Opening and closing are heard by the chip's attribute.** While the editor has the focus, a `MutationObserver` on `data-formula-open` and the child lists follows the one open chip: as it opens, the store, the pointing and the live result start; as it closes, or an undo takes it away, they stop. A blur ends them with the chip.
- **The row draws once, by a state of the hook.** The plan named the formula rows' `bump`, which reads the row's list again. `useInlineFormulas` sets a state once, as the row's first chip opens, and returns its handle from then on (from the first draw for a row whose text holds `{=`). `useRowEditor` hands `formulaAssist ?? inlineAssist` to `useRowFormula`, which draws `<FormulaAssistPopups>` for a row that is no formula when it has one. One draw of the row, and no read.
- **The live result** (`lib/inline-formula-live.ts`, `liveFormula`): `formula_preview` with the row as `self` and `inline: true`, as the chip opens and 300 ms after the last input or pick (`INSERT_EVENT`, which fires no input). Its answer is painted on the open chip by `paintChip`, so the closing mark draws `→ value` by step 9's rule; an older answer and one arriving after the close are dropped. An empty body or one that no longer scans asks nothing and shows no result. A result too long to work out shows `…`.
- **The links' values** moved out of `useRowFormula` into `lib/formula-link-values.ts` (`linkValues`, with `LINKS_PAUSE_MS`), which both call. A formula row reads them as before: at the caret's arrival and at each pause. An open chip reads them as it opens and again only when a link names a node not read yet, so a key typed in it adds one call beyond the row's save, the preview (2.14). The three CSS rules for a link's faint value gain `.inline-formula.is-open .inline-link[data-formula-value]`.
- **Found by the e2e, fixed here: the drawn caret stood where the text was before a value appeared.** A pill's faint value, drawn by CSS after the caret's measure, moved the words after it by 30 px, and the drawn caret stayed behind (the caret's own place was right). `useDrawnCaret`'s observer now hears `data-formula-value` too, so any value painted in the line (a pill's, a chip's at rest or open) measures the caret again. The spec's check failed before the fix (29.9 px off) and passes after. A formula row's links had the same gap.
- **No new string.**
- **Tests.** `formula-assist.test.ts` 38 (3 new, a body inside a sentence: a function at the body's start anchored at the row's offset, its pick and the signature's anchor and slot; a word past a pill in the row, a closed chip before it and a pill in its own body, with a node's sum picked; `@` and a pointed node). New `inline-formula-live.test.ts` 3 (asked at the open with the row and the flag, painted; asked again after the pause, an older answer dropped, a pick asks too; nothing for an empty body, `…` for a result too long, nothing painted once stopped). With `useFormulaAssist`, `useTitleEditor.formula`, `drawn-caret`, `formula-picker-values`, `formula-pointing`, `formula-text`, `formula-values`, `inline-formula-dom`, `inline-formula-edit`, `editor-dom`, `render-links`: 13 files, 202 tests. E2E on a scratch build, `formula-in-a-sentence.spec.ts` 15 (4 new: `{=su`, Enter and the signature, Esc twice; a node picked as a pill with `800` faint after it, `→ 1 600`; a press on another row linked, the caret kept; the result 376 ms after the last key, the drawn caret after the last key typed, and the inks), with `formula-picker`, `formula-pointing`, `formula-rows` and `drawn-caret`: 52 passed. `pnpm knip`, `pnpm depcruise`, the typecheck and the lint green.
- **Measured from the pixels**, both themes: the live result against the body's digits 0.25 px in light and in dark, a pill's faint value against them 0.25 px in each (bound 0.75). Screenshots of both looked at in the scratchpad.

### Step 11. The page title. opus/high, S

Files: `src/hooks/useTitleEditor.ts`, the title's component; the e2e spec.

The hoisted title calls `useInlineFormulas` with `assist: null`: values at rest, open under the caret, the keys of 2.21, saved in the stored form (`keptInlineBody` runs inside the shared serialiser already). E2E: a page whose title holds a formula shows its value as its title, opens on a click, and the file keeps the formula.

Check: the title's unit test file and the spec green.

**As built (2026-12-11).**

- **The title's rule for 2.7.** `useTitleEditor` sets `data-no-inline-formulas` on the title while it is a formula's or a tag's name, before its first paint, and `takesInlineFormulas` reads it beside `.is-formula`. Such a title draws a `{=` as text, inside a formula's string too: the gap step 8 left. The attribute lives in the hook, which paints the title, so its unit test holds it with no component.
- **The hook.** `useTitleEditor` calls `useInlineFormulas` with `assist: false` (a new input, true by default), on for every other title but a code block's, before its paint effect, so the hook's watch sees the first paint. The title has no row facts: each key is read by `read_formula_values` as it is held (2.15's third way). With `assist` off, an open chip starts no store, no pointing and no popups; it keeps its live result (step 10), the open look's `→ value`. `onInlineFormulaKeyDown` is returned, and `HoistTitle` asks it before the title's own keys, so the keys of 2.21 are the chip's.
- **Inside an open chip in the title** the repairs (`repairInlineCode` and now `repairInlineFormulas`, which 2.22 puts where `repairInlineCode` runs), the `#` menu and the auto-link are off. A paste of `{=…}` as text is wrapped at its input, as in a row; no test here holds it in the title.
- **Saved in the stored form** by the shared serialiser (`keptInlineBody` reads each chip), and by `updateBlock`'s `storedRowText`.
- **Found, outside this step: a formula row's text, or a formula title's, holding `{=` inside a string is saved with a zero-width space between `{` and `=`** (`writeInline` escapes a live `{=` in a text piece, step 1, and a formula's stored form keeps its strings as they are). The string's value then holds the zero-width space. At `HEAD` before this step the same, for rows. Reported, untouched; the unit test reads what the title shows and leaves the save out.
- **No new string.**
- **Tests.** `useTitleEditor.formula.test.tsx` 9 (3 new: a plain title's chip at the workspace's comma and saved with a point; a formula title's string draws `{=` as text; a tag's name too). The two `{=`-as-text cases fail before the change. With `useTitleEditor`, `inline-formula-dom` and `inline-formula-edit`: 4 files, 38 tests. E2E on a scratch build, `formula-in-a-sentence.spec.ts` 16 (1 new: the page's title shows `1 240` in place, a press opens it with `→ 1 240`, no picker for a word typed, `*2` and → show `2 480`, and the file holds `{=[[id:…][1240]]*2}`), with `formula-rows`, `title-row`, `title-enter`, `hoisted-web-link` and `serif-titles`: 40 passed, 2 failed, both older than this stage's last two steps. `title-row`'s "the title's menu is the row's menu" fails at 714de731 too, 3 runs of 3 (the title's menu lacks "Put under a new row" and "Unwrap"). Step 9's band test fails now and then in the dark theme, the words' band and the value's both measured 20 px on a 22.5 px line: 4 runs of 8 at 714de731, 1 of 4 with these steps.
- **Measured from the pixels**: the title's value against its own digits, 0.00 px in light and in dark (bound 0.75). Screenshots of both looked at in the scratchpad.

### Step 12. The phone. opus/high, S

Files: `packages/mobile/Aleph/Snapshot.swift`, `RowText.swift`, `packages/mobile/AlephTests/FormulaTests.swift`, `ContractTests.swift`.

`SnapshotRun` decodes the optional `formula` (the struct the node's formula already uses, name left out). `RowText.pieces` draws a run with a value as that value in the row's ink, with an error as its token in the danger colour `FormulaRest` uses, and with neither as `s`; `add` still counts `s`'s length, and a mark that touches the run colours the whole of what is drawn. Tests: a decoded run with a value draws it; with `formula: {}` draws `s`; a mark inside the run colours the value; the contract test's fixture gains the run.

Check: the phone's test command in `docs/testing.md` (In the cloud and the phone, `xcodebuild … test`), green. The device install is the session's.

**As built (2026-12-11).**

- **The run.** `SnapshotRun` decodes `formula` into the node's `SnapshotFormula`, its `name` left nil, on a `text` run alone; another kind of run passes the key over. The snapshot's version stays 1.
- **The drawing.** `RowText.formulaShown(run)` gives the value as text in the row's ink, or the error's token in `Ink.danger`, the ink `FormulaRest` and `FieldsView` use; nil while the Mac works it out, and the run draws `s`. `attributed(run)` draws it, so the run's emphasis holds, and a done task's strike and muted ink go over it as over any run. `add` counts `s`'s length and, for a run drawn as a value (`whole`), colours the whole value when a mark touches `s`. The value takes the row's font as it is: FieldsView's figures of one width were left out, since the row's font differs from page to search line.
- **Added to the plan's files: `MatchLine.swift`.** A search's cut stopped inside any text run, a formula's too, and `add` would then have cut the value by `s`'s offsets. `cut` now treats a formula run as it treats a link: it moves out of it. The test for it fails without that line.
- **Not drawn: links inside a formula.** A formula's run is text, so a node it links gets no backlink on the phone, and the formula's links can't be pressed there. Reported, untouched.
- **The fixture** (`packages/shared/fixtures/snapshot.json`, by hand as FX2's and FX4's were) gains a row under the Budget, `We spend {=Monthly*12} a year and {=Monthly/0} a guest`, its two formula runs holding `11 580` and `#DIV/0!` with its words.
- **Tests.** `FormulaTests.swift` gains 5: a run with a value draws it and the title keeps the formula; one in error draws its token in the danger ink; `formula: {}` draws `s`; a mark inside the formula marks the whole value, and marks in the words around it only those letters; a search's cut never lands inside a formula. `ContractTests.swift`'s fixture test decodes the new row's two runs and draws `We spend 11 580 a year and #DIV/0! a guest`. `xcodebuild … test` on the iPhone 18 Pro simulator (iOS 27.0): "✔ Test run with 69 tests in 0 suites passed" (64 before). The desktop's `snapshot-format.test.ts`, which checks the fixture: 8 passed. Stop condition 11 is not met: the phone decodes the key.
- **Seen in the simulator**: the fixture's Budget page, launched with `-AlephFolder` on a scratch copy and `-AlephRoute` the Budget, light and dark: the row reads `We spend 11 580 a year and #DIV/0! a guest`, the token in the danger ink. No mark sits beside the text, so no pixel measure.
- **No new string.**

### Step 13. The catalogue and the ledger. opus/high, M

Files: `packages/desktop/audit/gestures.spec.ts`, `audit/budgets.json`, `docs/efficiency-audit.md`.

Add 2.24's five gestures after FX4's, with a set-up through the channels (as `setUpFx4`): 200 rows on the day, each "Audit line N {=[[…]]*2}" reading one of 200 number rows, removed to the trash after the steps. Set each budget with `env -u ELECTRON_RUN_AS_NODE AUDIT_APP=… pnpm test:budgets --set --only "<gesture>"`, then `--read --only "<gesture>"` exits 0. The ledger gains an FX5 section: each gesture's calls, statements and time at both workspaces, against 2.14, and the perf lines of step 4.

Check: each `--read --only` exits 0; the whole `--read` is red only on what item 1491 already names.

**As built (2026-12-11).** Two commits: part 1 slices the snapshot's read of the sentences (`52160186`), part 2 is the catalogue, the budgets and the ledger.

- **Part 1, the snapshot's read in slices** (the main session's call on step 6's flagged line). `inlineValues` in `org-sync/snapshot-inline.ts` reads the sentences 128 at a time through the session's read (`SnapshotSession.inline`, now the type `InlineRead`), looks at the clock between batches and gives the loop a turn once a slice has run 8 ms, as FX4's `ComputedReads` does; a stop or a closed index ends it with null, and the run puts its searches back as for any other stop. The run reads the sentences after the properties, and `workedOf` takes what was read. A write with no time to wait (a flush, a quit past its wait) reads for a quarter second at most (`inlineValuesNow`), the sentences left carrying no value until the next snapshot. `nextTurn` is exported from `snapshot-computed.ts` for it. A batch of 128 sentences of one formula is about 1.2 ms of the keeper's work the first time; one of 128 rows holding 20 formulas each would be about 4 ms.
- **Measured** (`formula-perf.test.ts`, the sentences' describe, which now times the sliced read with the loop's longest turn and holds it to 16 ms; `ALEPH_PERF=1 pnpm exec vitest run --project main electron/main/services/formula-perf.test.ts -t sentences`, under the measuring lock, three runs, one of them beside `formula-perf-fields.test.ts`):

| Line of 2.14, or the read | 100,000 blocks | 1,000,000 blocks | Target | Held |
|---|---|---|---|---|
| Facts for 1,000 rows, first read | 2 statements, 6.3 to 6.7 ms | 2 statements, 5.5 to 7.1 ms | 2, 30 ms | met |
| The same, read again | 0 statements, 0.82 to 0.90 ms | 0 statements, 0.71 to 0.75 ms | 0, 3 ms | met |
| One row holding 20 formulas, first values | 0.17 to 0.24 ms | 0.13 to 0.17 ms | 2 ms | met |
| A digit typed in a number one sentence reads, among 10,100 cells | 1 statement, 0.04 to 0.05 ms | 1 statement, 0.03 to 0.06 ms | 1 ms, as many statements | met |
| A write naming nothing a formula reads | 0 statements | 0 statements | 0 | met |
| A write to a row with kept cells | 1 statement | 1 statement | 1 | met |
| Memory a cell | 572 to 582 bytes | 528 to 571 bytes | 600 bytes | met |
| The snapshot's read of 10,000 sentences, first | 158 statements, 90 to 112 ms; the longest turn 9.3 to 9.4 ms | 158 statements, 84 to 116 ms; the longest turn 9.2 to 10.1 ms | 16 ms a turn (no target in 2.14) | met |
| The same, their cells kept | 79 statements, 35 to 38 ms; the longest turn 8.8 to 9.0 ms | 79 statements, 34 to 37 ms; the longest turn 8.7 to 9.2 ms | 16 ms a turn | met |

- **Part 2, the catalogue.** The five gestures of 2.24 joined `audit/gestures.spec.ts` after FX4's, with a set-up through the channels and the trash after, as the plan lists. What differs from it:
  - **Taken default, 2026-12-11: the rows sit under one row of the day, "Audit sentences", a number row followed by the sentence reading it, 200 of each.** That row is the page "open a page of sentences" opens, so the page holds the 400 rows alone, and a number and the sentence reading it stand on one screen for the digit's step. After the steps the row goes to the trash with its rows, one entry.
  - **Taken default, 2026-12-11: the last gesture is "a number a sentence's formula reads typed", with no comma.** `AUDIT_ONLY` splits its names at commas, so the plan's name could not run alone; FX4's "a number a SUM over a tag's property reads typed" is named the same way.
  - The steps: the page opened until the first sentence's value is painted; "type {= in a sentence" at the end of the first sentence, after ` and ` typed in the set-up, until a chip is open; "type a formula in a sentence" types `12+30` at 60 ms a key until the open chip shows `→ 42`; "leave a formula in a sentence" presses →; the digit's step types `5` at the end of the first number. The file then holds `Audit line 1 {=[[id:…][10]]*2} and {=12+30}`, which the run checks and prints.
- **The budgets.** The five steps ran alone (`AUDIT_ONLY`, `AUDIT_PEER=0`, `AUDIT_INDEX_MINUTES=0`) on each budget workspace against a scratch build of part 1 (`52160186`, a worktree under `.claude/worktrees`, the search model moved out), under the measuring lock, 2026-12-11 12:33 to 12:48. Their results went into the last whole runs (FX3's of 2026-12-10, with FX4's merged in), after FX4's, and `pnpm test:budgets --read --set --only` wrote the eight entries (the five and three waits after; "leave a formula in a sentence" saves nothing). Counts are calls / trips / statements / files / bytes / renders; answer and hold in ms:

| Gesture | 9,847 blocks | 28,397 blocks | Answer, hold (small; grown) | Ceiling |
|---|---|---|---|---|
| open a page of sentences with formulas | 97 / 69 / 327 / 0 / 0 / 1,603 | 97 / 69 / 327 / 0 / 0 / 1,637 | 72, 18; 74, 21 | the small size's |
| type {= in a sentence | 14 / 11 / 480 / 2 / 73,880 / 149 | 14 / 11 / 494 / 2 / 73,880 / 163 | 11, 31; 9, 36 | the small size's |
| type {= in a sentence, after | 0 / 0 / 1 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 | –, 20; –, 18 | the small size's |
| type a formula in a sentence | 13 / 11 / 477 / 2 / 73,884 / 213 | 13 / 11 / 491 / 2 / 73,884 / 213 | 10, 35; 5, 28 | the small size's |
| type a formula in a sentence, after | 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 | –, 110; –, 22 | the small size's |
| leave a formula in a sentence | 2 / 1 / 3 / 0 / 0 / 0 | 2 / 1 / 3 / 0 / 0 / 0 | 11, 12; 10, 13 | the small size's |
| a number a sentence's formula reads typed | 21 / 16 / 603 / 2 / 73,999 / 377 | 21 / 16 / 617 / 2 / 73,999 / 377 | 9, 26; 11, 39 | the small size's |
| a number a sentence's formula reads typed, after | 0 / 1 / 0 / 0 / 0 / 0 | 0 / 1 / 0 / 0 / 0 / 0 | –, 18; –, 20 | the small size's |

  Every answer and hold is under the 250 ms line (2.14's last line), no statement reads a large table whole, and no count differs between the sizes by more than its slack, so no entry has a ceiling of its own at the grown size. `type a formula in a sentence` asks one `update_block` and one `formula_preview` for its five keys, with the save's landing (two search nodes on screen run again, the row's list, its unlinked mentions): no call a key. The digit's step saves two rows, the number and the sentence whose link's label follows it (2.19). No other entry of `audit/budgets.json` moved.
- **Checked.** The five FX5 entries alone, checked by `budget-check.ts`'s `check` against the merged runs: 0 failures, 0 notes (`--read --only` is refused by the runner without `--set`, so the check ran from a script in the scratchpad). `pnpm test:budgets --read`: 93 failures, the same 93 lines as before the merge, compared line by line (#1491); none names an FX5 gesture.
- **The older red lines**, which belong to another item, measured beside it: the picker's candidates at 1,000,000 blocks where a number is taken read 34.1 and 39.9 ms (40 ms), and the first snapshot's node 2.63 and 2.68 µs (3 µs), both met in this run. In the run of both perf files in one process, FX4's "a key in Total's formula, a formula reading each node's rows" at 1,000,000 invoices read 19.6 ms against 16; its describe alone read 13.7 ms right after. Neither path runs code this step changed.
- **The ledger** (`docs/efficiency-audit.md`) has an FX5 section: the keeper's lines, the snapshot's slices, the gestures.
- **No new string.**

### Step 14. Ship. opus/high, M

1. Ask the user before the full unit suite; then run it once, and the FX2, FX3, FX4 and FX5 e2e specs against one scratch build.
2. `docs/engine.md`, Formulas: a part "Formulas in a sentence" (the form, the escapes, the cells and their keys, the three ways a value travels, the rules and the tests that hold them). Re-read the file first: a cloud session edits it.
3. `docs/spec.md` 6.8: the heading's list gains FX5; a part on the sentence. `docs/copy-audit.md`: the MCP's two strings. `docs/voice-and-words.md`: the word "a formula in a sentence". `docs/design-system.md`: D153 (the next free number then), 2.25's table. `docs/architecture-audit.md`: a line saying the chip is a decoration of the row's text.
4. `docs/roadmap.md`: FX5 marked shipped with the date, the queue's arrow, the phase's summary clause; the FX write-up moves to `docs/archive/roadmap-shipped.md`. `docs/repo-map.md` by `pnpm repo-map`. `pnpm check:readmes` green.
5. "Left for later" at the end of this file: search by value (section 6); a value on labels away from the row; a link to a sentence yielding its values; the picker in a title; find-in-page marks inside a closed chip; cells kept until a rebuild (FX4's open item); one FNV-1a for `document.ts` too.
6. Until here no build went to the user: between step 1 and step 9 the editor shows a formula as text, and a row edited in that state is written with its formula as literal text (step 1's As built). Root `package.json` to 0.1.74; the commit message ends with `Closes macedotavares/aleph-backlog#1500`; a local tag `v0.1.74`. No push. The session posts the Status comment, closes item 25, and rebuilds the user's Aleph and phone.

Check: `git tag -l v0.1.74` prints it; `pnpm check:ratchet` shows no number above its ceiling.

**As built (2026-12-11).** One docs commit, with the version; no fix commit was needed, since the full unit suite found no regression from FX5.

- **The docs.** `docs/engine.md`, Formulas, gains "Formulas in a sentence" (the form, the escapes, the stored form, the plain text, the cells and their keys, the three ways a value travels, the snapshot and the MCP, the editor, efficiency) and three rules with the tests that hold them; steps 3 to 13 had written nothing there. `docs/spec.md` §6.8: the heading names FX5, a part "In a sentence", and "Not built" says what a sentence still lacks. `docs/copy-audit.md`: a section "Formulas in a sentence (FX5)" with the MCP's two strings (FS1, FS2); every other string a sentence shows is FX2's. `docs/voice-and-words.md`: the row "formula in a sentence". `docs/design-system.md`: D153, the chip at rest and under the caret, with 2.25's states, ARIA, motion and the measures of steps 8 to 11. `docs/architecture-audit.md`: the chip under "What's healthy", a decoration of the row's text. `docs/roadmap.md`: FX5 marked shipped in the table, the queue and phase 1's summary, with FX complete (FX1 to FX5, item 25); FX5's row and the queue's rationale for FX's place moved to the archive's write-up. `docs/efficiency-audit.md` holds FX5's section since step 13. `pnpm repo-map` left `docs/repo-map.md` unchanged; `pnpm check:readmes` and `pnpm check:ratchet` pass.
- **No new string** in this step. Step 6's two are the only words FX5 adds.
- **The version is 0.1.74**, with the local tag `v0.1.74` on this commit.
- **The reminder "no build goes to the user between step 1 and step 9" is satisfied.** No build went to the user during the stage: steps 1 to 8 drew a formula as text in the editor, and step 9 made it a chip. The main session rebuilds the user's Aleph and phone after this commit.
- **The summary.** FX5 built, in fourteen steps: the scanner, the piece and the writer with its escapes (1); the org package's reading and `LOAD_VERSION` 39 (2); one stored form (3); the keeper's cells for a sentence (4); values with a list's read and by key (5); the snapshot's runs and the MCP (6); room in `editor-dom.ts` (7); the chip at rest (8); under the caret (9); the picker, the signature, pointing and the live result (10); the page title (11); the phone (12); the snapshot read in slices, and the catalogue's five gestures with their budgets (13); and this release (14). Every line of 2.14 is met at 100,000 and 1,000,000 blocks, and no ceiling rose.
- **Left for later** (the main session files each that has no item yet):
  - finding a sentence by its formula's value (section 6, the taken default of 2026-12-11: Search finds no sentence by its value), one item for every kind of formula;
  - a value on labels away from the row: a link pill to it, a crumb, the sidebar, a tab's title (section 0);
  - a link to a sentence yielding its values to another formula (section 0);
  - the picker, the signature and pointing in a hoisted formula's title (section 0), and in a page title's formula in a sentence (step 11: the title opens with no picker);
  - the copy flavours of a formula in a page's title (step 11 holds the title's chip; the two flavours of 2.23 are tested on a row only);
  - formula links on the phone: a formula's run is text there, so a node it links gets no backlink and its links can't be pressed (step 12);
  - `role="img"` stays on a chip while it is open (step 8 sets it while a value is drawn in its place; an open chip shows its text and should drop it);
  - rows copied whole (`ROWS_CLIPBOARD_MIME`) carry the formula in their `text/plain` too (step 9: only a text selection gives other apps the value);
  - a key beside a chip inside emphasis does not open it (`chipBesideCursor` reads the editor's own children, step 9);
  - an open body that no longer scans (a string left open) is saved as text, which the writer escapes (step 9, as 2.22 accepts), and a `{=` typed as text before a pill and closed after it stays text;
  - find-in-page marks inside a closed chip are hidden (section 5);
  - cells kept until a rebuild, about 580 bytes each (FX4's open item covers them);
  - one FNV-1a for `document.ts` too (`fnv1a32` in `cell-key.ts`);
  - macedotavares/aleph-backlog#1549: a formula row's or title's string holding `{=` is saved with a zero-width space between `{` and `=`, which the string's value then holds (step 11's finding);
  - macedotavares/aleph-backlog#1550: `title-row`'s "the title's menu is the row's menu" red at `714de731`, and step 9's band test flaky in the dark theme (step 11's finding);
  - macedotavares/aleph-backlog#1551: FX3's picker line at 1,000,000 blocks and the first snapshot's cost a node, red at `fdebdcda` (step 4's finding);
  - FX2's formula rows read `2^3` as a superscript in plain Emacs (step 1's taken default covers sentences only).
- **Release checks.**
  - *The full unit suite* (`pnpm test:guarded --full`, at `1810c3f3`, the tree as step 13 left it, under the measuring lock, 31 minutes): 484 files, 6,575 tests: 6,536 passed, 5 failed, 1 expected fail, 33 skipped. None is FX5's:
    - `long-reload.test.ts`' "a try whose texts pass a million characters reads its files in one task and compares in the next" and `scripts/quality/depcruise-gate.test.ts`' "lists no more violations of a rule than the baseline counts", red at FX3's ship already (FX4's Left for later).
    - `activity-channels.test.ts`' two cases: the channel `tips_text`, which `339e0d3b` (backlog #72, a cloud session, 2026-12-10) routes, has no entry in the activity log's channel map. Red alone too.
    - `place-on-day.test.ts`' "places the node last on a day it makes": the test orders a node's places by `created_at` alone, and the day's placement and the Library's, made in one write, can tie, so their order is the database's (`6892d86c`, backlog #128, a cloud session). It passed run alone right after.
  - *`e2e/packaged-app.spec.ts`* against a scratch build of this release's code (a worktree under `.claude/worktrees`, packaged to the scratchpad, version 0.1.74, under the measuring lock): 4 passed (the windows' settings, the page's reach, the CSP, the fuses).
  - *The FX e2e specs* on the same build, `formula-rows`, `formula-picker`, `formula-pointing`, `formula-fields` and `formula-in-a-sentence`: 54 passed, 1 failed. The failure is step 9's band test in the dark theme, the band 20 px on a 22.5 px line, which is #1550's flaky case: run alone four more times, 2 passed and 2 failed with the same measure.
  - *Not run here*: the measure in plain Emacs of a file the e2e saved (section 4's last line; steps 1 and 2 measured the writer's headings in Emacs 31.1), and the phone's tests (step 12 ran them).

## 4. Verification for the whole item

| Command (from) | Expect |
|---|---|
| `pnpm exec vitest run src` (`packages/shared`) | green, more than today's count |
| `pnpm exec vitest run src` (`packages/org`) | green |
| `pnpm typecheck` (root) | green |
| `pnpm test:guarded <each test file a step names>` (`packages/desktop`) | green |
| `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf` (`packages/desktop`) | 2.14's lines printed, each inside its target or recorded |
| the four FX e2e specs with `E2E_APP` on a scratch build, `--workers=1`, `env -u ELECTRON_RUN_AS_NODE` | green |
| `pnpm test:budgets --read --only "<each of the five>"` with `AUDIT_APP` | exit 0 |
| the phone's `xcodebuild … test` | green |
| `pnpm knip`, `pnpm depcruise`, `pnpm jscpd`, `pnpm check:ratchet`, `pnpm check:readmes` (root) | green, no number raised |
| the full unit suite, once, after asking | green |
| Emacs: `emacs -Q --batch` on a file the e2e spec saved, parsed as in section 1 | each formula reads as text and links; no bold, code, verbatim, superscript or subscript starts or ends inside one |

Never package into `release/` while the user's Aleph runs. Stop a test's app by its pid.

## 5. Risks and stop conditions

Stop and report, with what was seen, when:

1. Step 9's probe shows the editor blurred or the caret lost on the `contenteditable` flip. Do not try another DOM shape.
2. A caret bug on this surface survives one informed fix: ask for live DevTools data (the pill and caret rule).
3. uniorg and Emacs disagree on a case of section 1, or the escape loop reaches its guard in a test.
4. `storedInlineText` applied twice differs from once at either decimal mark.
5. A file would pass its ceiling, or 1,000 lines with no entry, after the room the plan makes. Never raise a ceiling, never write a `ratchet:` commit, never edit a gate's configuration.
6. A target of 2.14 is missed by double or more, or a statement count differs between 100,000 and 1,000,000 blocks.
7. `load-version.test.ts` is red for a reason other than the headings added.
8. An existing test must be deleted or loosened: read `docs/test-audit.md` first, then stop if it still must.
9. Any need to touch `packages/desktop/electron/main/session/save.ts` or `save-away.test.ts`: a cloud session holds them.
10. `git status` shows edits the executor did not make in a file the step names.
11. The phone's older build cannot decode a snapshot holding the new key (the contract test fails): do not raise the snapshot's version; report.

Known risks, accepted and written down: cells are kept until a rebuild (600 bytes each, FX4's open item); a ZWSP typed inside a string in a sentence's formula is lost (2.6); `~{=1}~` written by hand outside Aleph reads as code in Emacs and as a formula between code marks in Aleph, as a link there does today; find-in-page marks inside a closed chip are hidden.

## 6. Open questions

**Should Search find a sentence by the value its formula shows?** Taken default, 2026-12-11: no.

- **What is decided, and why now.** Whether typing "1 240" in Search finds the row that reads "we have 1 240 left". FX5 is where a value first sits inside ordinary text, so the gap shows.
- **Today and with each answer.** Today a formula row and a computed property are found by their formula's words, never by their value. With "no", a sentence behaves the same: found by "we have", by "left", and by "Left" (the linked node's name). With "yes", it is also found by "1 240".
- **A scenario.** A row "Trip budget: {=[[Flights]]+[[Hotel]]} so far" shows "Trip budget: 1 870 so far". You remember the figure and search "1 870". With "no", nothing comes up; searching "trip budget" does.
- **"No": gains and costs.** For you: the miss above. For development: nothing to build; the search index stays what a load of the files builds, which is the rule that lets Rebuild Index heal anything.
- **"Yes": gains and costs.** For you: values are findable, on the Mac. For development: a second set of search words written by the keeper each time a value changes, for sentences, formula rows and computed properties alike; every recalculation becomes a write to the index (a number typed in one row can rewrite thousands of rows' search words); the index is no longer rebuilt from the files alone, so a load must work every formula out before search is whole. About a stage of work (a new kept table, its upkeep, its tests at a million blocks), and a new way for search to go stale.
- **Recommendation.** "No" for FX5, with "find by a formula's value" filed as one later item covering all three kinds of formula. The reason that decides it: the cost lands on every edit of a number, for a search few rows need.
- **From scratch.** Built today from nothing, values would still live outside the file-derived index, in a kept table of their own that search reads beside it. "No" leads toward that: it adds nothing that table would have to undo.

## 7. Try it

Walked end to end on 2026-12-11, on a scratch build of 0.1.74 (`1cff1b1e`), by a Playwright hand typing and clicking as a person would: each step below passed as written, and each *Expected* is what the screen held. Every name is invented.

The page the steps start from: a page "invoices" holding two nodes tagged #invoice, "Invoice 1" (Unit price 12, Quantity 4) and "Invoice 2" (Unit price 10, Quantity 2), whose number property Total is Set by Formula `=[@Unit price]*[@Quantity]` (48 and 20); then a row "a sentence with a formula" and two more plain rows.

1. Click at the end of "a sentence with a formula" and type ` we have {` and then `=`. *Expected:* `{=}` appears, the caret between its braces. Typed whole, closing brace included, `{=1200+40}` ends as steps 1 and 2 end: the `}` closes it.
2. Type `1200+40`. *Expected:* a moment after you stop, `→ 1 240` shows faint after the formula. Press → or type `}`. *Expected:* the row reads "a sentence with a formula we have 1 240", the figure over a faint dotted line, the caret after it. Type ` left`.
3. Press ← five times (the caret stands just after the figure), then once more. *Expected:* the formula opens, `{=1200+40}` with `→ 1 240` faint after it. Press ← until the caret is at the formula's start, then once more. *Expected:* it closes, the caret before the figure.
4. A sum over a tag. Press Enter at the end of that row and type `the invoices total {`, then `=`, then `SUM(invoice`. *Expected:* a list opens; its first row is "#invoice" with "2 nodes" (under Tags), highlighted (since backlog #1567 the tag is listed once; walked on its own build, 2026-12-11). Press Enter. *Expected:* `invoice` stands in the formula as a link. Type `[`. *Expected:* the list shows Unit Price, Quantity and Total. Press ↓ twice, Enter, then type `)`. *Expected:* `→ 68` faint after the formula. Type `}` (or press →) and type ` so far`. *Expected:* "the invoices total 68 so far".
   - The letters `invoice` typed and left unpicked give #ERROR! (macedotavares/aleph-backlog#1563).
5. A node that holds a number. Press Enter, type `=40`, press Cmd+←, type `Hours ` and press Esc. *Expected:* a formula row, its bullet fx, reading "Hours 40". Click at the end of "the invoices total 68 so far", press Enter and type `we charge {`, `=`, `Hours`. *Expected:* the list offers Hours with 40. Press Enter. *Expected:* a link Hours in the formula, 40 faint after it. Type `*2`. *Expected:* `→ 80`. Press Esc. *Expected:* the formula closes; the row reads "we charge 80".
6. Click the name "Hours" in its row, change 40 to 50 and press Esc. *Expected:* "we charge 100", with no reload.
7. A node's own property. On the page invoices, click at the end of the words of the row "Invoice 1" itself, just before its tag: the sentence goes in the invoice's own row. Type ` costs {`, `=`, `[@`. *Expected:* the list shows Unit Price 12, Quantity 4 and Total 48. Press Enter, type `*2` and press →. *Expected:* "Invoice 1 costs 24". Press Cmd+Z once. *Expected:* "Invoice 1" again.
   - `[@…]` reads the row the sentence is in. In a row with no properties `[@` lists nothing, and a name typed there shows #NAME?.
   - A row under the invoice is a row of its own. Double-click the bullet of "Invoice 1" to open its page, click the + below its Properties, and type `costs {`, `=`, `[@`. *Expected:* the list says "This node has no properties.", and `→ …` shows after the formula while it is half typed. Press Esc twice. *Expected:* "costs #ERROR!". Click #ERROR!. *Expected:* `{=[@} → #ERROR! This formula stops after “[@”. Finish it there.` (macedotavares/aleph-backlog#1575; walked on a scratch build, 2026-12-12). Press Esc.
8. An error. Click at the end of a plain row and type `, each share {`, `=`, `100/0`, press → and type ` a head`. *Expected:* "each share #DIV/0! a head", the token in red. Click the token. *Expected:* `{=100/0} → #DIV/0! This formula divides by zero.` Press Esc.
9. The picker and Esc. Click at the end of the last plain row and type ` {`, `=`, `su`. *Expected:* SUM is offered first. Press Enter. *Expected:* `SUM(` stands in the formula and `SUM(number, …)` shows above the line (`;` where the workspace's decimals take a comma). Type `Hours`. *Expected:* the list offers Hours. Press Esc. *Expected:* the list closes and the formula stays open. Press Esc again. *Expected:* the formula closes, showing #ERROR!, since its `)` is missing.
10. Press Enter for a new row, type `{` and `=`, then Backspace. *Expected:* the braces go and the row is empty. Click the figure 1 240, press ← until the caret is at the formula's start, and press Backspace. *Expected:* nothing changes (the bell). Press Esc.
11. Click the figure 1 240, press Backspace and type `1`. *Expected:* `→ 1 241`. Press →. *Expected:* "we have 1 241 left". Press Cmd+Z twice. *Expected:* 1 204, then 1 240 again.
12. Copy and paste. Select "a sentence with a formula we have 1 240 left" with the mouse and press Cmd+C. Paste in TextEdit. *Expected:* the words with 1 240 in place. Click at the end of "each share #DIV/0! a head", press Enter and Cmd+V. *Expected:* the same sentence, showing 1 240; the file holds its formula, `{=1200+40}`.
13. Renames. Click the name "Hours", press Cmd+←, type `Work ` and press Esc. Click the figure in "we charge 100". *Expected:* `{=Work Hours*2}` with `→ 100`. Press Esc. In Properties (sidebar), rename Total to "Grand total", then go back to invoices and click 68. *Expected:* `{=SUM(invoice[Grand total])}` with `→ 68`. Press Esc.
14. A page's title. Double-click the bullet of "the invoices total 68 so far". *Expected:* the title reads "the invoices total 68 so far". Click at the title's end and type `, budget {=1200*2}`, its closing brace included. *Expected:* "…, budget 2 400". Click 2 400. *Expected:* `{=1200*2} → 2 400`. Press Esc.
   - In a title, as in a row, `{` then `=` opens the formula with the caret between its braces, `→ 2 400` shows as you type, and the `}` you type closes it.
15. Open `home.org` in the workspace folder in Emacs. *Expected:* each heading holds its `{=…}` and no result, its links followable: `the invoices total {=SUM([[id:…][invoice]][[[id:…][Grand total]]])} so far, budget {=1200*2}`.
16. Press Cmd+F and type `we charge`. *Expected:* the row, listed as `we charge {=Work Hours*2}`. Type `68` in its place. *Expected:* no row: a value is never searched (section 6).

How each was read: the screen from the editor's DOM and screenshots at every step; step 12's TextEdit from the clipboard's plain text, which is what TextEdit pastes; step 15 from `emacs -Q --batch` parsing the saved file, each heading reading as text and links alone. Re-walked on 2026-12-11 after the three fixes below (steps 1, 2, 3, 4 and 14, Enter at the end of a row ending in a formula, and each fix's repro), on a scratch build of `a30b4808`, with every formula closed by a typed `}`: each passed, but for one line of step 4. With the list's first row "invoice" picked, the open formula showed `→ 0` after the `)`, and the closed one showed 68; the build before the fixes shows the same, so it is reported, untouched. Held by tests only, walked by no one: the MCP's `read_node` formulas (step 6's tests) and the phone's drawing (step 12's `FormulaTests.swift`).

**Fixed after the walk (2026-12-11)**, one commit each, from the walk's findings:

- **A `}` typed at the end of an open formula closes it** (macedotavares/aleph-backlog#1566). The brace went into the body, so the chip read as no formula and the file held `{<ZWSP>=1200*2}}` as text. `closeTypedBrace` (`inline-formula-edit.ts`), asked at `beforeinput` after the `{=` gesture, closes the chip with the caret after it, as → does, when the caret stands at the body's end and the body with that `}` reads as one whole formula by 2.2. Inside a string (`{="x}"}`), inside a brace the body opened, or before the body's end, the brace is a character of the formula, as 2.2 has it. Held by `inline-formula-edit.test.ts` (2 cases, failing before) and the e2e case typing ` we have {=1200*2}` and ` and {=SUM(1,2)}` key by key: chips at rest, the file holding `{=1200*2}` and `{=SUM(1;2)}`.
- **A row ending in a formula keeps the caret's place after it** (macedotavares/aleph-backlog#1564). `{` then `=` typed at a row's end puts `{=}` in by a range insert, which leaves an empty text node after the chip, and `ensureTrailingTextNode` took any text node there as the caret's foothold. With none, Chromium put a click past the end, Cmd+→ and the caret after a close before the chip, so typing landed before the formula and Enter carried it to the new row. `ensureTrailingTextNode` now looks past empty text nodes and puts the zero-width space into one, after a pill or a chip, open or closed. End moves no caret on a Mac (it scrolls), so the walk's End case was the caret left where the click put it. Held by `inline-formula-edit.test.ts` (2 cases, failing before) and an e2e case: a click past the end and just right of the figure, Cmd+→, End, Backspace opening the chip and Esc closing it, Delete at the end, and Enter opening an empty row below with the formula kept. A formula row's pointed link at its end had the same gap (`formula-assist.test.ts` now reads the caret after the link and the space after it).
- **`{` then `=` in a page's title opens a formula, as in a row** (macedotavares/aleph-backlog#1565). The gesture writes `{=}` through the editor's own insert (`INSERT_EVENT`), which only the row's editor heard: in a title `wrapTypedFormula` found no chip and returned false, the text stayed plain, and the file held `{=1200*2` until a `}` typed by hand was wrapped. The listener moved out of `useBlockEditor` into `takeInserts` (`insert-link.ts`), which the row and `useTitleEditor` both call; the title takes no `data-accepts-links`, so Cmd+F still links no node into a title. The empty formula's Backspace, which takes `{=}` out through the same insert, works in a title too. Held by `useTitleEditor.formula.test.tsx` (1 case, failing before) and an e2e case in a hoisted title: `{` then `=` opens the chip with the caret in its body, `1200*2` shows `→ 2 400` and is saved as `{=1200*2}` while open, and `}` closes it showing `2 400`.
  - Found, untouched: a space typed after a chip at a title's end is saved as a no-break space (U+00A0), since the title's text is `white-space: normal` and Chromium types a trailing space as `&nbsp;`. The same holds after a pill there.
- **A word typed before `[` with no link says how to link a list** (macedotavares/aleph-backlog#1563). `{=SUM(invoice[Total])}` typed in letters showed `#ERROR! This formula can’t be read from “[Total])”`: a list is a link, and the bare word `invoice` names none. The parser now stops at such a `[` with the word (`FormulaSyntaxError`'s `unlinked`, carried on `ParsedFormula.error`), and `errorDetail` gives it to the words: `#ERROR! “invoice” isn’t linked to a node or a tag. Type @ and pick it from the list.` (copy audit F27, written with the UX copy skill in FF6's shape). A word that names a list (`CHILDREN[…]`) and a link before `[` parse as before. Taken default (2026-12-11): a bare word is never resolved to a tag by its name, since a rename of the tag would break the formula (rule 12); the picker writes the link. Held by `words.test.ts` (1 case, failing before) and an e2e case that types the formula key by key and reads the closed chip's words.
- **An open formula over a tag previews what it shows closed** (macedotavares/aleph-backlog#1567). Typing `{=SUM(` in a sentence, picking `invoice`, then `[`, Total and `)` showed `→ 0`, closed 68. Reproduced on a scratch build: both rows the picker offered ("invoice", the tag's own block found as a node, "1 node", and "#invoice", "2 nodes") wrote the same link, `[[id:<tag>][invoice]]`, and both previewed 0 open. The cause is the preview: `Previewing.listOf` (`formula-evaluating.ts`) read a list no formula keeps as the node's own rows, so a tag nobody had summed yet read its block's one row, Fields; the keeper reads a tag as its carriers. The preview now asks `listKindOf` for a list of 5,000 rows or fewer and reads a tag's carriers with `readTagColumns`, past 5,000 carriers too long, so a refusal still costs one statement. The walk's "#invoice gave 68 open" was a list some earlier formula had kept. The two rows meant one thing, and the block's row counted the wrong rows: a tag whose own block the nodes hold now takes that row's place (`withTags`, `formula-candidates.ts`), and the window lists the Tags ahead of the nodes when a tag is ranked first (`inGroups`, `formula-assist.ts`), so `#invoice`, "2 nodes", stands first and highlighted, and Enter picks it. Held by `formula-inline.test.ts` (the preview over a tag no formula reads equals the closed value, keeping nothing), `formula-candidates.test.ts` (the tag once, in its block's place; FX4's "after the nodes" assertion now reads the tag first, its block named exactly), `formula-assist.test.ts` (a tag ranked first leads), each failing before, and an e2e case that picks `#invoice` and the page `invoices` and reads `→ 68` open and 68 closed.
  - Found, untouched: the tag's Fields block (`:KIND: fields`) is offered as a node ("Fields, 3 nodes, Tags › invoice"); a link to it sums nothing a person means.

**Fixed on 2026-12-12**, from the Inbox and the #1568 probe, one change set:

- **A paste of several lines keeps each line's formula** (macedotavares/aleph-backlog#1570). Walked first on a scratch build: rows copied in Aleph pasted with their formulas (the clipboard's Org), and plain lines from another app, at a row's end or indented into an empty row, kept no chip: each line held its formula as `{<ZWSP>=3+4}`, text. A paste of one line made a chip, through the editor's repair. `textToContent`, the editor's rule for typed text, read backtick pairs alone and the writer escaped the rest. It now reads each whole `{=…}` outside code as a formula, its body at the workspace's marks in the stored form, as `repairInlineFormulas` wraps one, and its callers pass the marks (`textFragmentRoots` in the window and in `paste-rows.ts`, the multi-line paste in `useBlockEditor` and `useRowEnter`). Held by `org-inline.test.ts`, `fragment.test.ts`, `plain-paste.test.ts` and `paste-rows.test.ts` (a comma workspace, the saved file loaded again), each failing before, and an e2e case pasting two lines at a row's end and an indented pair into an empty row.
- **A press right of a formula row's name and value puts the caret at its end** (macedotavares/aleph-backlog#1574). The row the Inbox named is a formula row (FX2), its rest view as wide as its words: a press in the cell's blank beside it did nothing, since the marquee took it as a press on no row's text. The cell's blank of a formula row is now the text's, as beside a row's inline tags (`onTextCellMouseDown`, `canvasHooks.ts`), at rest and while editing. A row holding only `{=1+2}` already put the caret after the chip at such a press; both are held by e2e cases, on Home and nested.
- **A half-typed formula's words name where it stops** (macedotavares/aleph-backlog#1575). A formula that ends early said `This formula can’t be read from “”`. Its words are now `This formula stops after “[@”. Finish it there.` (copy audit F28), for rows and sentences alike, and an open sentence shows `→ …` while what is typed can't be read yet, as a formula row's result does (FX2 2.6); opened by a press, it shows the error and its words. Step 7 above says which row, and its second line walks the row under the invoice. Held by `words.test.ts` and `inline-formula-live.test.ts`, each failing before, and an e2e case.
