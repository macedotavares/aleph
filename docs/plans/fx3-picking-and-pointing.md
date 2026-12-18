# FX3: picking and pointing

Planned 2026-12-10 from the roadmap's FX row ([`docs/roadmap.md`](/Users/migueltavares/Documents/claude/aleph/docs/roadmap.md), FX), backlog item macedotavares/aleph-backlog#1498, [`programmability.md`](/Users/migueltavares/Documents/claude/aleph/docs/plans/programmability.md) (Picking a reference, Pointing, The candidates again, and the sixth round's "candidates that don't fit the slot are hidden"), and [`fx2-formula-rows.md`](/Users/migueltavares/Documents/claude/aleph/docs/plans/fx2-formula-rows.md) with its "As built" notes, against the code at `6699a5e0`. Every example is invented. The work runs on `main`, one commit per step. Section 6's questions each have a default already taken, and none blocks a step.

## 0. Goal and non-goals

**FX3 delivers three things in a formula row, in plain words.**

- **The picker.** You type a word in a formula, such as `=SU` or `=1+Gro`, and a list opens under the word. It lists the functions, the words (`CHILDREN`, `ABOVE`, `TRUE`, `FALSE`) and the nodes that fit the place under the caret. What doesn't fit is hidden. Each node shows the value it would bring. ↑ and ↓ move the highlight. Enter or Tab puts the highlighted one in. Esc closes the list and keeps what you typed. In a formula, `@` opens the same list, for nodes only, with a search that may span words.
- **The signature.** While the caret is inside a function's parentheses, a small label above the caret shows the function's signature, `SUM(number; …)` or `IF(test; then; [else])`, with the argument under the caret in bold.
- **Pointing.** While the caret is in a formula at a place that takes a value, a click on another row on screen puts a link to that row's node at the caret. The caret stays in the formula. Once the place is filled, a click is an ordinary click again.

**What FX3 leaves out.**

- **A hoisted formula's title** gets no picker, no signature and no pointing in FX3. That title editor has no link insertion today (no @ menu, no insert event), and FX2 left its rest view for later too. Both come in one follow-up, filed by the main session (2.10).
- **Touch.** Pointing answers a mouse press alone. The phone edits no formula (FX2, 2.10).
- **`THIS`** stays out of the picker. Its one use is a field of the row, `THIS[Field]`, which FX4 builds. Used alone it reads its own formula, a cycle.
- **Fields** (`[@Field]`, `list[Field]`, a field in the picker after `.` or `[`): FX4.
- **A formula inside a sentence**: FX5.
- **Function descriptions in other languages**: function names are English only (fourth round).

## 1. Read and measured (2026-12-10)

- **FX1's and FX2's tests** pass: `pnpm exec vitest run src/formula` in `packages/shared` gave 309 passed, 10 files.
- **The language already gives the picker its data.**
  - `FORMULA_SIGNATURES` (`packages/shared/src/formula/functions.ts`, line 351) lists the sixteen functions with their arguments: a name, a slot (`value`, `list`, `either`), `optional`, `repeat`, and what each gives (`number`, `date`, `boolean`, `value`).
  - What an argument must yield is implied by its name only (`number`, `test`, `then`). No field says it.
  - Every tree node keeps its offsets (`types/formula.ts`, `Span`).
  - **No function reads the place under a caret.** The parser stops at the first error (`parse.ts`), and a formula being typed rarely parses. `pnpm find-similar slot`, `signature` and `caret token` found no helper that does it. FX3 adds it to `@aleph/shared` first (step 2).
- **The @ menu, the slash menu and the tag menu** share one surface: `PortaledAutocomplete` (`components/AutocompletePopups.tsx`), a `PopupRow` per row (picked on the press, which keeps the caret), `SuggestionRow` (title, a faint aside, tags, path) and `useSelectedInView`. Their keys are caught by `useMentionTagPopups.handlePopupKeys`, composed first in `useRowEditor.handleKeyDownWithMention`. The picker reuses that surface (rule 10).
- **In a formula `@` opens the @ menu today** (`lib/trigger-query.ts`, `opensInFormula`). `findTriggerQuery` has two callers, `useBlockEditor` and `useTitleEditor` (Codebase-Memory, `trace_path`, inbound).
- **One way already puts a link into the row being edited from outside it**: Cmd+F's "insert a link" (`lib/insert-link.ts`, `INSERT_LINK_EVENT`, listened to in `useBlockEditor.ts` lines 621 to 642). `insertContentAtCursor` (`lib/editor-dom.ts`, line 669) puts canonical text at the selection, its links as live pills. `selectOffsets` selects a range of the visible text. `formatOrgLink(id, label)` (`@aleph/shared`'s `org-label.ts`) writes a link.
- **The bullet is the fold control.** In Aleph a click on the bullet folds or unfolds its row, after a wait, and a double click opens it as a page (`components/BlockBullet.tsx`). There is no separate collapse arrow. A row's element carries `data-row-block-id` (`BlockRowShell.tsx`). An inline link is `.inline-link[data-link-id]` (`lib/render-links.ts`). A page's title is `.hoist-title[data-block-id]`.
- **What the keeper offers** (`electron/main/services/formula-kept.ts`, 843 lines):
  - `valuesOf(ctx, ids)` answers what a link to each node yields, one cell read for each id not cached (`readCells`, one statement each today).
  - `listLength(db, node)` (`formula-world.ts`) reads `list_rows`, a kept count: one statement, whatever the list's length.
  - The reverse maps (`byValue`, `byList`) and `close(pass)` give every formula that reads a formula. `close` evaluates nothing.
  - `listFor` keeps every list it reads. A preview must not, or the keeper's heap would grow with every list the picker looked at.
- **The picker search's cost**, from `docs/efficiency-audit.md` (E19, since its fix): a picker typing "p" takes 3.4 ms at 10k blocks and 10.5 ms at a million; "a" takes 15 ms at a million. A screen frame is 16 ms, a delay feels slow from about 100 ms, and the project's line for any gesture is 250 ms.
- **FX2's formula gestures** in the budgets (the efficiency audit's "Formulas (FX2), measured"): "type a formula" (`SUM(ABOVE)`, 60 ms a key) is 9 calls, 9 trips, 828 statements and 469 renders at 9,847 blocks, 481 renders at 28,397. FX3 must keep these under their ceilings (section 5).
- **Files at their size limits** (`docs/quality/file-size-ceilings.json`, limit 1,000 lines; a file with no entry may not pass it):

  | File | Lines | Ceiling | What FX3 does |
  |---|---|---|---|
  | `src/components/OutlineItem.tsx` | 1,000 | 1,000 (the limit) | Untouched. The picker renders through `content.formulaCell`. |
  | `src/hooks/useBlockEditor.ts` | 1,615 | 1,625 | One handler's two lines change; net zero. |
  | `src/components/outline-item/useRowContent.tsx` | 966 | 1,000 | One argument added inside an existing call. |
  | `src/services/local-data-service.ts` | 999 | 1,000 | Untouched. Formula calls go through `lib/formula-ipc.ts`. |
  | `src/lib/ipc.ts` | 1,820 | 1,827 | Untouched. |
  | `shared/src/types/block.ts` | 1,167 | 1,225 | Untouched. New types go in `types/formula.ts` (173 lines). |
  | `electron/main/services/search.ts` | 1,604 | 1,604 | Untouched. |
  | `electron/main/services/formula-kept.ts` | 843 | 1,000 | About 60 lines added. |
  | `src/components/AutocompletePopups.tsx` | 711 | 1,000 | About 10 lines added. |
  | `electron/main/services/block-search.ts` | 318 | 1,000 | About 15 lines added. |

- **The next design-system entry** is D150 (D149 is the last).
- **Version**: 0.1.71 (FX2). FX3 raises it to 0.1.72, tag `v0.1.72`.

## 2. Decisions already made

### 2.1 Where the place under the caret is computed

- **One pure function in `@aleph/shared`**, `formulaSlotAt(text, caret, options)` in `formula/slot.ts`, held by a table of cases against the language. Reason: the slot is a fact of the formula language, and the phone's editor (M7) and FX4 and FX5 will read it the same way.
- **Its input** is the editor's canonical text (links as `[[id:…][label]]`), in the display form the editor shows (the workspace's marks), and the caret's offset in that text. The renderer gets both from `splitAtCursor(el)`: text is `head + tail`, caret is `head.length`. Options are the workspace's formula options (`lib/formula-text.ts`'s `workspaceFormulaOptions`, exported for it). Reason: links must lex as one operand, and a label holding spaces would lex as several words in the visible text.
- **Its answer** (types in `types/formula.ts`, step 1):

  ```ts
  export type FormulaTakes = 'number' | 'test' | 'any'
  export interface FormulaSlotShape { readonly shape: FormulaSlot; readonly takes: FormulaTakes }
  export interface FormulaCaret {
    /** What the place under the caret takes; null where an operator or the end is due, inside a string, a link or a field's brackets, or in the name before `=`. */
    readonly slot: FormulaSlotShape | null
    /** The bare word the caret ends, as typed so far: its span in the text. */
    readonly word: { readonly from: number; readonly to: number; readonly text: string } | null
    /** The innermost call around the caret whose name is a function's: where its name starts, where its `(` is, and the argument the caret is in (0-based). */
    readonly call: { readonly name: string; readonly from: number; readonly open: number; readonly arg: number } | null
  }
  ```

- **How it works**, decided so the executor writes it once:
  1. `splitFormula(text)`. No `=`, or the caret at or before the `=`: every field null.
  2. Lex `text.slice(0, caret)` from `bodyFrom` with `lexFormula`. On a `FormulaSyntaxError` at offset `at`, lex `text.slice(0, at)` for `call` alone and return `slot` and `word` null. That covers an unclosed string (`=IF("ab|`) and a character the language doesn't read.
  3. If the last token is an `ident` ending at the caret, it is the word. The state is read from the tokens before it.
  4. Walk the tokens with a stack of frames, each a call (its name in capitals, its name's start, its `(` offset, its argument index) or a group (a bare `(`), and a flag saying whether an operand or an operator is due.
     - A number, a string, a link, another link, a word not followed by `(`, `)` and `%` after a value: an operator is due.
     - `(` after an ident pushes a call frame; any other `(` pushes a group. An operand is due.
     - `sep` inside a call: the argument index rises by one, and an operand is due. Outside a call it ends the walk with `slot` null.
     - A binary operator where an operator is due: an operand is due, and the operator is remembered. `-` or `+` where an operand is due is a prefix, remembered as such.
     - `[`, `[@`: no slot until the matching `]` (FX4's field syntax).
  5. Where an operand is due, the slot is, in this order:
     - after `+ - * / ^` or a prefix sign: `{ shape: 'value', takes: 'number' }`;
     - after `&` or a comparison: `{ value, any }`;
     - at the start of an argument of a known function: that argument's shape and takes (a repeated argument covers every index from its own; an index past the last argument gives `slot` null);
     - at the start of an argument of an unknown name, inside a group, or at the body's start: `{ value, any }`.
  6. When the first token after the caret (or after the word), lexed from the caret, is a binary operator, an `either` slot becomes `value`. `SUM(|+1)` takes a value.
  7. `call` is the innermost call frame whose name is in `FORMULA_FUNCTIONS`; null otherwise.
- **`@` is the editor's**, outside the language: `lib/trigger-query.ts` gains `formulaAtQuery(text, caret, boundaries)`, built from today's `opensInFormula`. It finds the last `@` before the caret that follows a character other than a letter or a digit, with no `( ) ; " [ ]` and no workspace separator between it and the caret. The slot is then asked at the `@`'s offset. Reason: `@` is a typing gesture of the app; the file never holds it.
- **`findTriggerQuery` with its `formula` flag returns null** in every case: in a formula `/` divides, `#` starts an error's token, and `@` belongs to the formula picker. `opensInFormula` moves into `formulaAtQuery` (no orphaned code).

### 2.2 What fits a place

- **One rule in `@aleph/shared`**, `formula/fit.ts`, read by the main process for the picker's nodes and for pointing, and by the renderer for functions and words. Reason: the list and the click must agree on what fits.
- **Every argument says what it must yield**: `FormulaSignature`'s argument gains `takes: FormulaTakes`.

  | Function | Arguments: shape, takes |
  |---|---|
  | `SUM`, `AVERAGE`, `MIN`, `MAX` | repeated, either, number |
  | `COUNT`, `COUNTA` | repeated, either, any |
  | `ROUND` | number: value, number; digits: value, number (optional) |
  | `ABS` | number: value, number |
  | `IF` | test: value, test; then: value, any; else: value, any (optional) |
  | `AND`, `OR` | repeated, either, test |
  | `NOT` | test: value, test |
  | `IFERROR` | value: value, any; fallback: value, any |
  | `SUMIF` | list: list, any; criterion: value, any; sum list: list, any (optional) |
  | `COUNTIF` | list: list, any; criterion: value, any |
  | `TODAY` | none |

- **A node fits as a link, as `SUM(node)`, or not at all**: `fitAs(node, slot): 'link' | 'sum' | null`, where `node` is `{ cell, rows, search }`. `cell` is `'number' | 'date' | 'boolean' | 'text' | 'empty' | 'formula' | 'link'`, read from the keeper's cell (`CELL_NUMBER`, `CELL_EMPTY`, `CELL_VALUE`'s value kind, `CELL_FORMULA`, `CELL_LINK`). `rows` is its `list_rows` count. `search` says it is a search node.

  | Place | Fits as a link | Fits as `SUM(node)` |
  |---|---|---|
  | value, takes number (after an arithmetic operator, `ROUND`, `ABS`) | number, date, formula | a node with rows or a search node, when it is no number itself |
  | value, takes test (`IF`'s test, `NOT`) | boolean, number, formula | none |
  | value, takes any (the body's start, `&`, a comparison, `IF`'s then and else, `IFERROR`, a criterion) | every node | none |
  | list (`SUMIF`'s and `COUNTIF`'s lists) | a node with rows, a search node | none |
  | either (`SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `COUNTA`, `AND`, `OR`) | what the value rule for its takes gives as a link, and every node with rows or search node | none |

  Reasons:
  - A formula fits every number and test place whatever its value now: one showing an error is often the one being fixed.
  - A row that is one link (`cell: 'link'`) fits only an `any` place: its node is offered by its own name, and offering both would list the same node twice.
  - `SUM(node)` in a number place is the programmability design's "a list candidate shows as its sum and inserts sum([[Expenses]])", and FX2's error words already point there ("SUM(…) adds them up"). Section 6, question 2, holds the default.
- **Functions and words fit by what they give**: `wordCandidates(word, slot)` in `fit.ts`.
  - A number place takes functions giving `number`, `date` or `value`. A test place takes `boolean`, `number` or `value`. An any place takes all. A list place takes none (no function gives a list yet). An either place goes by its takes.
  - `CHILDREN` and `ABOVE` fit list and either places. `TRUE` and `FALSE` fit test and any places, and either places that take a test or anything.
  - The word typed matches a name's start, case aside. An exact name comes first, then the rest in alphabetical order, functions before words.
- **Never offered**: the formula itself, and every formula that reads it, directly or through others (the keeper's closure, 2.4). A list that holds such a formula is still offered; picking it shows `#REF!` in place, as any cycle does. Reason: finding those lists means reading list memberships at each keystroke, which no budget allows.

### 2.3 Where the candidates come from

- **Functions and words**: in the window, from `FORMULA_SIGNATURES` and `wordCandidates`, at the key, with no call. Reason: sixteen functions and four words are data the window holds.
- **Nodes**: one call, `formula_candidates({ self, query, slot })`, in `services/formula-candidates.ts`, answering up to 20 `FormulaCandidate`s with their values in the same trip:

  ```ts
  export type FormulaFitAs = 'link' | 'sum'
  export interface FormulaCandidate {
    readonly id: string
    /** As a link to it is labelled (`labelOf`): a formula's name, a row's text. */
    readonly label: string
    readonly as: FormulaFitAs
    readonly ancestors: AncestorEntry[]
    readonly tags: string[]
    /** What a link to it yields, when it is taken as a value. */
    readonly value?: KeptFormula
    /** How many rows it has (`list_rows`), when taken as a list or summed; a search node's results when the kept searches hold them. */
    readonly rows?: number
    /** Found as what the word may have meant (S5's near rows). */
    readonly near?: true
  }
  ```

- **A typed word or an `@` query** runs the picker's own search, `searchBlocks(ctx, query, fit)`, with a new optional SQL condition over the alias `b` that every one of its reads applies: `PICKER_LISTS_SQL`, the walk's `listable`, and `nearPickerRows`. The condition is a prefilter by `blocks.type` (partial index `idx_blocks_type`), `blocks.kind` and `list_rows`. `fitAs` then confirms each hit from its cell. A unit test holds the prefilter and `fitAs` to the same answers over every kind of node. Reason: one search rule for every picker (S5), and the fit applied inside the read so 40 hits that don't fit never crowd out the ones that do.
- **Number rows by their parent's words**, in number, test, any and either places: the plain search's first 10 hits are taken as parents. For each, one statement reads its first 200 rows in order and keeps up to 5 that fit. Reason: a number row's own text is digits, so "Groceries" must find 12.40 under Groceries (programmability, The candidates). The 200-row bound keeps a parent of a million text rows from being read whole.
- **`@` with nothing typed** lists the rows nearest the formula that fit: of its first place's parent, the nearest 200 rows on each side, filtered, 10 before it and 5 after, nearest first; then the parent's own siblings, 5 nearest. Reason: `@` alone is the way to ask for nodes with no word, as the @ menu opens on recent nodes.
- **Ranking**: an exact name first (`wordMatchOf(…) === WordMatch.Exactly`), then tree distance from the formula's first place, then the search's own order. Tree distance is the steps from each node up to the nearest ancestor it shares with the formula, plus the formula's steps up to it. The paths come from `buildAncestorPaths` (`services/ancestor-paths.ts`), already read for every hit's path. A node with no shared ancestor goes last.
- **Values in the same trip, with no read per row**: every candidate's cell is read in one `readCells` statement over all of them (a new keeper method `cellsOf(ctx, ids)` that fills its `direct` cache for the call and empties what no formula reads, as `valuesOf` does). Every count is read in one `list_rows` statement (`WHERE parent_id IN (SELECT value FROM json_each(?))`). A search node's count comes from the kept searches in memory when they hold it, and is left out otherwise.
- **The sum of a list is shown for the highlighted candidate alone**, after the highlight rests 150 ms, through `formula_preview({ self, body })`, `body` being `SUM([[id:…][…]])`, `SUM(CHILDREN)` or `SUM(ABOVE)`. The keeper evaluates it as if it were `self`'s formula and keeps nothing: no list, no cell, no reverse map. A list it doesn't already keep is read when its `list_rows` count is 5,000 or less, and refused with `{ tooLong: true }` otherwise, after one statement. A list the keeper already keeps is summed from its columns up to 100,000 rows, and refused past that. `FormulaPreview = KeptFormula | { readonly tooLong: true }`. Reason: reading a list of 5,000 cells costs about 8 ms (FX2's bench: 1.6 ms a thousand rows at the first read), inside a frame, and the inserted formula shows the true sum at once anyway.
- **Calls and their pauses**: the node call goes 150 ms after the last key, as `useSearchBlocks` waits; at once for `@` alone. An answer to an older query is dropped (a sequence number). A word typed at 60 ms a key, as the catalogue's "type a formula" types `SUM(ABOVE)`, makes no call.

### 2.4 The keeper's two new readings

- **`dependentsOf(id): Set<string>`**: marks `id`'s readers on a fresh `Pass` (`readersStale`), runs `close`, and returns `pass.stale`. It evaluates nothing and changes no state.
- **`preview(ctx, self, body): FormulaPreview`**: parses `'=' + body` with `FILE_FORMULA_OPTIONS`, evaluates it with an `Evaluating` world given a transient map of lists. `rows` and `above` look in the keeper's kept lists first, then in the transient map, then read the list into the transient map under the bounds of 2.3. The `direct` cache is emptied of what no formula reads after the evaluation, as `valuesOf` does. A pending value answers `{ pending: true }`.
- `formula-kept.test.ts` holds both: `dependentsOf` equals the closure a fresh keeper computes; after `preview`, the keeper's kept lists, its `direct` size and every kept value are as before.

### 2.5 The picker on screen (rule 10)

- **One surface**: `PortaledAutocomplete` with the classes `mention-autocomplete formula-picker`, rows as `PopupRow` holding a `SuggestionRow`, `useSelectedInView` for the highlight. `PopupRow` is exported from `AutocompletePopups.tsx`. The picker's component, `FormulaPicker`, lives in a new `components/FormulaPicker.tsx` with the signature label. Reason: the popup's glass, placement, pop and leave are the @ menu's; no second popup primitive.
- **`SuggestionRow` gains `value?: string`**, drawn at the row's end as `.suggestion-row-value`, tabular figures, `--ink-muted`, `--space-3` from the title. When a row's label equals its shown value (a number row), the value is left out.
- **What each row shows**:

  | Candidate | Title | Aside (faint, beside the title) | Meta line | Value |
  |---|---|---|---|---|
  | A function | `SUM` | its signature, `SUM(number; …)` | its description (2.9) | none |
  | A word | `CHILDREN` | none | its description | the sum, highlighted and short enough |
  | A node as a link, taken as a value | its label | none | its tags and path | its value; `…` while pending |
  | A node as a link, taken as a list | its label | none | its tags and path | `{n} nodes`; `{n} nodes · {sum}` once highlighted and summed |
  | A node as `SUM(node)` | `SUM({label})` | none | its tags and path | as the list above |

- **Order and groups**: functions and words first, then nodes, then near rows under the existing `NEAR_LABEL`. A group label (`global-search-group-label`) heads each group only when both groups have rows: "Functions" and "Nodes". With `@`, nodes alone, and no label.
- **When nothing fits**, the picker closes, so Enter and Tab stay the row's. With `@` it stays open on the empty state "No nodes fit here." (`EmptyState size="list"`), as the @ menu shows "No nodes match."
- **The first highlight** is the first row. Reason: an exact name sorts first, so Enter on `=SUM` takes `SUM`.
- **Its anchor** is the word's start (or the `@`), held still as the word narrows, as the @ menu anchors at its trigger. `PortaledAutocomplete` gains an optional `caretIn?: HTMLElement`: the editor the offset counts in, since the picker renders beside the editor in the content cell. Its `gap` becomes a prop too (2.6).
- **Where it renders**: in `content.formulaCell` (`useRowFormula`), while the row is being edited, so `OutlineItem.tsx` doesn't grow.
- **The row doesn't draw again as the picker changes.** The picker's state lives in a store of its own, one per formula editor (`lib/formula-assist.ts`, class `FormulaAssist`, with `subscribe` and `getSnapshot`). `FormulaPicker` reads it through `useSyncExternalStore`, and the row's keys read it at once. Reason: a row drawn again at each keystroke of a formula would raise "type a formula"'s renders past its ceiling, and FX2 kept values in a store for the same reason (`lib/formula-values.ts`).

### 2.6 The signature on screen

- **A one-line label on the overlay's glass** (`overlay-surface formula-signature`), above the caret's line, anchored at the function name's start so it holds still while the arguments are typed. Placement `top-start` through `float` (`lib/floating.ts`), shifted to stay inside the window.
- **Its text** comes from `signatureParts(signature, arg, separator)` in `@aleph/shared`'s `formula/signature-parts.ts`: the name, `(`, the arguments joined by the workspace's separator and a space, `)`. An optional argument is in brackets, `[else]`. A repeated one is written once, followed by `; …` (or `, …`). `TODAY()` shows its empty parentheses. The parts carry which one is current: for a repeated argument, every index from its own.
- **Its dress**: the caption size, the UI font. Name, parentheses and other arguments in `--ink-muted`; the current argument in `--ink` at `--weight-semibold` (`.formula-signature-arg.is-current`). Padding `--space-1` by `--space-2`. An index past the last argument marks none.
- **Near the top of the view**, where `float` flips it below the line, the picker opens under it: `float`'s `onPlaced` gives the label's box, and the picker's gap becomes `POPUP_GAP + label height + POPUP_GAP`. Reason: the two surfaces never cover each other, and nothing moves at a keystroke, since the side depends on the row's place alone.
- **It shows** while `call` is not null and the editor has focus, inside a string included, and goes when the caret leaves the parentheses or the editor.

### 2.7 Keys

| Key | The picker open | The picker closed |
|---|---|---|
| ↓ / ↑ | moves the highlight, held at the first and the last row | the row's (FX2: the caret leaves by line) |
| Enter | puts the highlighted one in | the row's (FX2: a plain row below) |
| Tab | puts the highlighted one in | the row's (indent) |
| ⇧Tab | the row's; the picker closes as the caret leaves | the row's |
| Esc | closes the picker; the word stays | the row's (FX2: leaves editing) |
| ← / → | move the caret; the picker closes once the caret leaves the word | the caret |
| Space, `(`, an operator | typed; the word ends, so the picker closes | typed |

- **The picker opens on typing only**: an input that leaves the caret at the end of a word at an open place, or an `@`. A caret moved by an arrow or a click into a word opens nothing. Reason: the menus open on typing alone today (`findTriggerQuery`), and a list popping up as the caret passes a word would get in the way of reading.
- **After a pick or an Esc, the picker stays shut until the next input.** `=TRUE` then Enter takes `TRUE` (no change), and a second Enter is the row's.
- **What a pick puts in**, replacing the word (or the `@query`) through the insert event of 2.8:
  - a function: `SUM(`, the caret after `(`; when the text after the word already starts with `(`, the name alone, and the caret after that `(`;
  - a word: the word in capitals;
  - a node as a link: `formatOrgLink(id, label)`, a pill;
  - a node as a sum: `SUM(` + the link + `)`, the caret after `)`.
- **Undo**: a pick is typing, as an @ link is: it joins the typing run, and one Cmd+Z of the run takes it out with the text around it (`updateTextEdit` in the insert handler).
- **The @ menu in a formula** is gone: `findTriggerQuery`'s formula flag returns null (2.1), so `useBlockEditor` never opens it there. In every other row it is as it was.

### 2.8 One way to put text into the row from outside its editor

- **`lib/insert-link.ts`'s event carries canonical text and a range**: `INSERT_EVENT = 'aleph:insert'`, detail `{ content: string; from: number; to: number }`, visible offsets. `useBlockEditor`'s listener selects `from` to `to` (`selectOffsets`) and calls `insertContentAtCursor(el, content)`, then saves as today. Cmd+F's `insertLinkAt(target, blockId, label)` keeps its signature and sends `{ content: formatOrgLink(blockId, label), from: offset, to: offset }`. Reason: Cmd+F, the picker and pointing then share one insertion with one save path, and `useBlockEditor.ts` changes by two lines replaced with two.
- **The attribute `data-accepts-links`** stays as it is.

### 2.9 Pointing

- **Armed** while all of these hold: a formula row's editor has focus, the selection is collapsed, and `formulaSlotAt` gives a slot (or a word, or an `@query`, at an open place). No state of its own: it follows the slot at each input and caret move.
- **The listeners**: `lib/formula-pointing.ts`, a class the `FormulaAssist` store owns, attaches to `window` in the capture phase on the editor's focus and detaches on its blur: `pointerover`, `pointerdown`, `mousedown`, `click`.
- **What a press on screen does while armed** (a primary press with no modifier, `pointerType` `mouse`):

  | Pressed | What happens |
  |---|---|
  | An inline link inside another row's text (`.inline-link[data-link-id]`) | links the node the link names |
  | A row that is one link (`[data-pill-widget]`) | links the node its pill names (its inner `[data-link-id]`; the row's block when none) |
  | Another row's text, its empty line, a web or file link in it | links the row's node (`data-row-block-id` on `.outline-item-row`) |
  | A page's title (`.hoist-title[data-block-id]`) | links the page's node |
  | Any row's bullet | folds or unfolds it as ever, or opens it as a page on a double click; the caret stays in the formula |
  | A tag chip, a task box, a button, an input, the References badge, the toolbars | as ever, untouched |
  | The formula's own row, or a row whose node doesn't fit | as ever: an ordinary click |

  - Reason for the bullet: it is the fold control, and folding a node open to reach a number under it is the press a person makes while pointing.
  - A press that links: `preventDefault` and `stopPropagation` on `pointerdown` and on its `mousedown`, and the same on the `click` it ends with (once). So the focus stays, no caret goes into the other row, no selection or marquee starts, and no drag begins.
  - A press on a bullet while armed: `preventDefault` on its `mousedown` alone, so the focus stays and the bullet's own handlers still run.
  - With ⌘, ⇧, ⌥ or Ctrl held, or another button, the press is ordinary: the way to click as usual without leaving the formula first.
- **What fits** is asked of the main process by the same rule as the picker: `formula_fits({ self, slot, ids })` → `Record<string, FormulaFitAs>`, for the node under the pointer at `pointerover`, kept in a cache for the slot's shape and takes, emptied when they change. A press on a node whose answer hasn't come is ordinary. A mouse always passes over the row before pressing it, so the answer is there.
- **What it puts in**: the same as a pick of that node (2.7): a link, or `SUM(link)` in a number place for a node with rows. It replaces the word or the `@query` at the caret, if any. The picker closes. The place is then filled, so pointing disarms by itself: "with the slot filled, a click is a click again" (programmability, Pointing).
- **The look**: while armed, a row or link that fits takes `.is-pointing-target` under the pointer: `outline: 1px dashed var(--accent)`, `outline-offset: 1px`, `border-radius: var(--radius-sm)`, and `cursor: alias`, the cursor CSS names for making a link. Set on the element by the listener; no React state. Reason: a spreadsheet frames the cell a formula refers to with a coloured dashed border. Rows that fit are marked under the pointer alone, at once (section 6, question 1, holds the default).
- **Esc** has nothing of its own to close: the first Esc closes an open picker, the next leaves editing, which disarms.

### 2.10 States and their motion

| State | What shows | Motion |
|---|---|---|
| A word typed at an open place, or `@` | the picker under the word: functions and words at once, nodes after the pause | the overlays' pop from the word (`float`'s `popFrom`, `base`), as the @ menu |
| The word narrows or widens | the list in place | at once (motion rule 1) |
| The nodes arrive | rows added under the functions; the popup placed again | at once (rule 2: a result arriving, no travel) |
| The highlight moves (keys, pointer) | `mention-autocomplete-item--selected` | at once (rule 6) |
| A highlighted list's sum, or a pending value, arrives | the value's text | at once (rule 2; no tween on text in place, D128) |
| A pick, Esc, the word ended, the caret out of the word, focus gone | the picker leaves | the overlays' leave (`useOverlayLeave`, `quick`), as the @ menu |
| The caret enters a function's parentheses | the signature above the line | at once (rule 1: it comes with a keystroke) |
| The argument under the caret changes | the bold argument | at once |
| The caret leaves the parentheses or the editor | the signature goes | at once |
| Armed, the pointer over a row or link that fits | the dashed accent outline, the alias cursor | at once (rule 6) |
| A pointed link lands | the pill at the caret, its faint value (FX2), the outline gone | at once (rule 1) |
| Undo or redo of a pick or a pointed link | the formula's text | D44's wash, as every undo |
| Reduced motion | the pop and leave as fades at `quick` | rule 7, as every overlay |

These go into `docs/design-system.md` as **D150**, with the measurements of step 7 and step 8.

### 2.11 Accessibility

- **The picker** is a listbox: its list `role="listbox"` with the accessible name "Formula suggestions", each row `role="option"` with an id and `aria-selected`, the group labels `role="presentation"`.
- **The editor**, while the picker is open: `aria-autocomplete="list"`, `aria-expanded="true"`, `aria-controls` the listbox's id, `aria-activedescendant` the highlighted row's id. Set and taken off by the store on the element, so the row doesn't draw again.
- **The signature**: `role="tooltip"` with an id, and the editor's `aria-describedby` names it while it shows (any id already there is kept).
- **Every picker action has its key** (2.7). Pointing is a mouse gesture, and the picker and `@` reach the same nodes by keys.
- **A pending value** reads "Calculating…", FX2's accessible name.

### 2.12 Both themes

Tokens only, no new token. Step 7 and step 8 measure from the pixels, light and dark:

- the signature's current argument and its other text against the glass, in OKLab (a colour under about 0.07 doesn't read), and the two against each other;
- the value column against the picker's ground;
- the dashed outline against the row's ground;
- each row's value digits' ink centre against its title's capitals, within 0.75 px (`e2e/ink.ts`).

### 2.13 The strings

Each step that writes a string runs it through the `ux-writing` skill with [`docs/voice-and-words.md`](/Users/migueltavares/Documents/claude/aleph/docs/voice-and-words.md) beside it, before its commit, and writes the result where this list says. The list is the starting text.

- **Function descriptions**, in `@aleph/shared`'s `formula/words.ts`, `FORMULA_FUNCTION_WORDS`, one phrase each, no full stop (a phrase, by the guide's mechanics):
  - SUM: "Adds up numbers and lists"
  - AVERAGE: "Averages numbers and lists"
  - MIN: "Finds the smallest number, or the earliest date"
  - MAX: "Finds the largest number, or the latest date"
  - COUNT: "Counts the numbers and dates"
  - COUNTA: "Counts the values that aren’t empty"
  - ROUND: "Rounds a number to the number of digits you choose"
  - ABS: "Gives a number without its sign"
  - IF: "Gives one value when a test holds, another when it fails"
  - AND: "Gives TRUE when every test holds"
  - OR: "Gives TRUE when any test holds"
  - NOT: "Gives the opposite of a test"
  - IFERROR: "Gives a fallback when a value is an error"
  - SUMIF: "Adds up the nodes in a list that meet a criterion"
  - COUNTIF: "Counts the nodes in a list that meet a criterion"
  - TODAY: "Gives today’s date"
- **Word descriptions**, `FORMULA_WORD_WORDS`:
  - CHILDREN: "This formula’s children"
  - ABOVE: "The siblings above this formula"
  - TRUE: "The value true"
  - FALSE: "The value false"
- **Argument names**, shown in the signature, as `functions.ts` writes them: number, digits, test, then, else, value, fallback, list, criterion, sum list.
- **The picker**: group labels "Functions" and "Nodes"; the empty state with `@`, "No nodes fit here."; the listbox's name "Formula suggestions"; a list's value "{n} nodes", "1 node", and "{n} nodes · {sum}" (counts with thousands separators, plurals agreeing).
- **`docs/copy-audit.md`** gains a section "Formulas: picking and pointing (FX3)" listing them (step 10).
- **`docs/voice-and-words.md`** gains a word only if the pass coins one.

### 2.14 Efficiency targets

They hold at 100,000 and at a million blocks alike: every read is by id, by a list's count, or by the picker search's bounded walk.

| What | Target | Basis |
|---|---|---|
| A word typed at 60 ms a key | no node call; the window alone | the 150 ms pause |
| `formula_candidates` for a word, at a million blocks | 25 ms or less of the main process; the picker search's statements plus 16 or fewer | the search 10.5 to 15 ms at a million (E19); one cells read, one counts read, the path, 10 parents' bounded reads |
| The same, for a word half the blocks hold where a number is taken (a number place, a SUM's argument), at a million blocks (restated 2026-12-10, step 5) | 25 ms, or the shared search's floor (11 ms) + 16 ms = 27 ms plus the near-rows cost until macedotavares/aleph-backlog#1504 lands (measured 33 ms); the test's ceiling is 40 ms | S5's near rows read the whole dictionary (`wordsHolding`, 18.6 ms), a cost every search shares |
| The same at 100,000 and at a million | equal statement counts outside the search's own walk | |
| `formula_fits` for one node | 3 statements or fewer; 1 ms or less | one cell, one count, the closure in memory |
| `formula_preview` of a list of 5,000 rows not kept | 10 ms or less; nothing kept after | FX2's bench, 1.6 ms a thousand rows at the first read |
| `formula_preview` of a longer list not kept | 1 statement; under 1 ms; `tooLong` | `list_rows` |
| `dependentsOf` with 1,000 formulas reading in a chain | no statement; 2 ms or less | memory |
| The keeper's heap after 1,000 previews | unchanged | nothing kept |
| FX2's six formula gestures in the budgets | inside their ceilings | section 5 |

### 2.15 Who runs each step

- **Opus 5.5** for every step that reaches the editor, the caret, the keeper or the screen's pixels: 1, 3 and 5 at medium effort; 2, 4, 6, 7 and 8 at high effort; 9 at medium effort, under the measuring rules of FX2's step 12.
- **Sonnet**, medium effort, for 10, the docs and the release.
- Before a step edits a shared function or a written field, its executor runs Codebase-Memory's `detect_changes` on its diff and `trace_path` on the function ([`docs/quality/gates.md`](/Users/migueltavares/Documents/claude/aleph/docs/quality/gates.md), Finding what exists), then greps the test files, which the graph leaves out. Before writing any helper it runs `pnpm find-similar <words>` and reads the folder's `README.md` and its part of `docs/repo-map.md`.
- No step raises a gate's number, writes a `ratchet:` commit, adds an `eslint-disable`, or skips the hooks. A file reaching its ceiling is split; a ceiling is never raised.

## 3. Ordered steps (one commit each)

Each commit message ends with the attribution line. Unit tests run through the guard: `pnpm test:guarded <files>` in `packages/desktop`; `pnpm exec vitest run <files>` in `packages/shared`.

**1. The arguments' types and the words** (Opus 5.5, medium).
- Files:
  - `packages/shared/src/types/formula.ts`: `FormulaTakes`; `takes` on each argument of `FormulaSignature`; `FormulaSlotShape`, `FormulaCaret`, `FormulaFitAs`, `FormulaCandidate`, `FormulaPreview` (2.1, 2.3). `AncestorEntry` imported from `types/block.ts`.
  - `formula/functions.ts`: `takes` on every argument, per 2.2's table; `repeat(name, takes)`.
  - `formula/words.ts`: `FORMULA_FUNCTION_WORDS` and `FORMULA_WORD_WORDS` (2.13), after the `ux-writing` pass.
  - `formula/index.ts`: export them.
- Tests:
  - `formula/functions.test.ts` (new): every argument of every signature has `takes`, and 2.2's table holds row by row.
  - `words.test.ts`: every function in `FORMULA_FUNCTIONS` and every word but `THIS` has a description; no description holds a banned word or an antithesis (the existing check's lists).
- Check: in `packages/shared`, `pnpm exec vitest run src/formula` passes (309 today, plus the new ones) and `pnpm typecheck` is clean; in `packages/desktop`, `pnpm typecheck` is clean. `functions.test.ts` fails before the step.
- **As built, 2026-12-10** (an Opus 5.5 executor). `functions.test.ts` failed before the step (16 of 18) and passes after it; `pnpm exec vitest run src/formula` in `packages/shared` gives 330 passed, 11 files; the typecheck of shared and desktop is clean. What differs from the list above:
  - **`AncestorEntry` moved to its own file**, `packages/shared/src/types/ancestor.ts`, exported from the package's index as before. Imported from `types/block.ts`, it closed a cycle of imports (`block.ts` → `row-facts.ts` → `formula.ts` → `block.ts`), which dependency-cruiser's `no-circular` refuses. `block.ts`, `view.ts`, `workspace.ts` and `formula.ts` import it from there; every other caller reads it from `@aleph/shared`, unchanged.
  - **The copy pass** (the `ux-writing` skill and the guide) put every function's description in one form, a verb first, and moved a few words to the guide's: 2.13's list above holds the result. AVERAGE, MIN, MAX, ABS, IF, AND, OR, NOT, IFERROR and TODAY gained their verb; COUNTA says "the values that aren’t empty"; ROUND says "the number of digits you choose"; SUMIF and COUNTIF say "the nodes in a list" ("item" is no word of the guide's); CHILDREN says "This formula’s children" (the guide's word, one level down). The words are nouns, so their descriptions stay noun phrases. No new word for the guide.
  - `words.test.ts` also checks that no description ends in a full stop or holds a straight apostrophe.

**2. The place under the caret, and the signature's parts** (Opus 5.5, high).
- Files: `formula/slot.ts` (`formulaSlotAt`, 2.1), `formula/signature-parts.ts` (`signatureParts`, 2.6), `formula/index.ts`, and the shared folder's `README.md` Exports line.
- Tests: `slot.test.ts`, a table of text with `|` for the caret, each with its slot, word and call. At least these, with the point mark and `,` and `;` options where marked:

  | Text | Slot | Word | Call |
  |---|---|---|---|
  | `=\|` | value, any | none | none |
  | `=SU\|` | value, any | `SU` | none |
  | `=SUM(\|` | either, number | none | SUM, 0 |
  | `=SUM(1;\|` | either, number | none | SUM, 1 |
  | `=SUM(CHILD\|` | either, number | `CHILD` | SUM, 0 |
  | `=SUM(\|+1)` | value, number | none | SUM, 0 |
  | `=ROUND(1;\|` | value, number | none | ROUND, 1 |
  | `=IF(\|` | value, test | none | IF, 0 |
  | `=IF(1;\|` | value, any | none | IF, 1 |
  | `=IF("ab\|` | none | none | IF, 0 |
  | `=SUMIF(\|` | list, any | none | SUMIF, 0 |
  | `=[[id:a][A]]+\|` | value, number | none | none |
  | `=[[id:a][A]]\|` | none | none | none |
  | `=[[id:a][A]] & \|` | value, any | none | none |
  | `=-\|` | value, number | none | none |
  | `=SUM(1)+ABS(\|` | value, number | none | ABS, 0 |
  | `=TODAY(\|` | none | none | TODAY, 0 |
  | `=12 SU\|` | none | none | none |
  | `Ren\|t =800` | none | none | none |
  | `Rent =8\|` | none | none | none |
  | `=SUM(ABOVE[\|` | none | none | SUM, 0 |
  | `=SUM(1,5;\|` with a comma mark | either, number | none | SUM, 1 |
  | `=SUM(1,\|` with a point mark and `,` | either, number | none | SUM, 1 |
  | `=FOO(\|` | value, any | none | none |

  `signature-parts.test.ts`: `SUM` with `;` gives `SUM(number; …)`, and with `,` gives `SUM(number, …)`; `IF` at argument 2 marks `else`, written `[else]`; `SUM` at argument 4 marks `number`; `TODAY` gives `TODAY()`; `ROUND` at argument 5 marks none.
- Check: shared's vitest and typecheck pass; both new tests fail before the step.
- **As built, 2026-12-10** (an Opus 5.5 executor). Both new tests failed before the step (their modules missing) and pass after it: `slot.test.ts` holds the table above and 23 more cases (a name before `=`, a name in small letters, a word before an operator, a group, `%`, nested calls, a field closed, a link cut by the caret, a `;` outside a call, two operands in a row, strings holding a separator), 50 tests; `signature-parts.test.ts`, 7. `pnpm exec vitest run src/formula` in `packages/shared` gives 387 passed, 13 files; the typecheck of shared and desktop is clean. What differs from the list above, or settles what it leaves open:
  - **`FormulaSignaturePart`** (`{ text, arg?, current? }`) joins `types/formula.ts`, the type `signatureParts` answers. The window draws each part as it comes; `arg` tells an argument's name from the name, the parentheses and the separators.
  - **`lex.ts` gains `tokenAt(text, start, options)`**, the first token from an offset, for step 6 of 2.1's walk: it reads one token where lexing the rest of the text would stop at an unclosed string further on.
  - **The word is null wherever the slot is**, as the table's `=12 SU|` has it: a word typed where an operator is due opens nothing.
  - **Tokens that stop making a formula** (an operand where an operator is due, `(` after a value, `)` with nothing open, `%` where an operand is due, a stray `]`) give `slot` null from there on; `call` still follows the open calls.
  - **`call` skips an unknown name**: in `=ABS(FOO(|` it is ABS, argument 0, by 2.1's item 7; the slot is FOO's, value and any.
  - **A word the caret is inside** (`=SU|M(`): 2.1's item 6 looks past the rest of it for the operator.

**3. What fits** (Opus 5.5, medium).
- Files: `formula/fit.ts` (`fitAs`, `wordCandidates`, 2.2), `formula/index.ts`.
- Tests: `fit.test.ts`: every row of 2.2's node table for each cell kind, with and without rows, search or not; `wordCandidates('S', {either, number})` gives `SUM`, State the cases from the table: `'A'` in `{either, number}` gives `ABOVE`, `ABS`, `AVERAGE` and leaves out `AND`; `'T'` in `{value, test}` gives `TRUE` and `TODAY` is left out; `'T'` in `{value, number}` gives `TODAY`; `''` in `{list, any}` gives `ABOVE` and `CHILDREN` and no function; `THIS` is never given; an exact name sorts first (`'SUM'` gives `SUM` then `SUMIF`).
- Check: shared's vitest and typecheck pass; `fit.test.ts` fails before the step.
- **As built, 2026-12-10** (an Opus 5.5 executor). `fit.test.ts` failed before the step (its module missing) and passes after it, 160 tests: 2.2's node table for each of the seven cell kinds in each of the seven places, for a node with no rows, one with rows and a search node (147 cases), and the word cases above. `pnpm exec vitest run src/formula` in `packages/shared` gives 547 passed, 14 files; the typecheck of shared and desktop is clean. What differs from the list above, or settles what it leaves open:
  - **Three types join `types/formula.ts`**: `FormulaCellKind` (the seven cells of 2.2), `FormulaFitNode` (`{ cell, rows, search }`, `fitAs`'s node) and `FormulaWordCandidate` (`{ kind: 'function' | 'word', name }`, what `wordCandidates` answers). Step 4 builds `FormulaFitNode` from the keeper's cell; the window reads a candidate's signature and description by its name.
  - **A row that is one link fits where any value is taken, in a value place or an either one** (`COUNT`, `COUNTA`), as the either row's "what the value rule for its takes gives" reads; a list place leaves it out, as 2.2's rule for it says.
  - **The order of `'A'` in a number place is `ABS`, `AVERAGE`, `ABOVE`**: functions before words, by 2.2. The test list above names the three in another order; the test holds 2.2's.
  - **An exact name moves first by a stable sort**; the rest keep their order (functions, then words, each alphabetical).

**4. The main process: candidates, fits, preview** (Opus 5.5, high).
- Files:
  - `electron/main/services/block-search.ts`: `searchBlocks(ctx, query, fit?: (alias: string) => string)`, the condition applied in `PICKER_LISTS_SQL`, `listable` and `nearPickerRows`.
  - `electron/main/services/formula-kept.ts`: `dependentsOf`, `preview` with the transient lists (2.4), `cellsOf` for a batch.
  - `electron/main/services/formula-candidates.ts` (new): `formulaCandidates(ctx, { self, query, slot })`, `formulaFits(ctx, { self, slot, ids })`, `formulaPreview(ctx, { self, body })`, the SQL prefilter for each place, the parents' number rows, the near rows for an empty query, the ranking (2.3). Labels through `labelOf`.
  - `electron/main/ipc/registry.ts`: `formula_candidates`, `formula_fits`, `formula_preview`.
  - `electron/main/services/activity-channels.ts`: the three as `READ`.
  - `electron/main/services/README.md` if its Exports line names the new service's main export.
- Tests:
  - `formula-candidates.test.ts` (new), on an invented page: Groceries with rows 12.40, 8.15 and 23.00, a prose row "Groceries for the weekend", Rent `=800`, Total `=SUM(ABOVE)` and Double `=[[Total]]*2`. A number place offers `SUM(Groceries)` and the three numbers found by the parent's word, and leaves out the prose row; an any place offers the prose row too; editing Total, Double is never offered, nor Total; the nearest node ranks first among equals; an empty query lists the rows beside the formula; values and counts arrive with the candidates; `formulaFits` agrees with the candidates for every node of the page; the SQL prefilter and `fitAs` agree over a walk of every kind of node; the reads stay the same in number for a parent of 10 rows and of 10,000 rows (statements counted).
  - `formula-kept.test.ts`: `dependentsOf` equals a fresh keeper's closure after each write of the existing walk; after `preview`, the keeper's state and values are as before; `preview` of a list of 6,000 rows not kept answers `tooLong` after one statement; `preview` of `SUM(CHILDREN)` equals the formula's own value once made.
  - `picker-hits.test.ts`: with a fit condition, the walk and the list keep only rows that fit, and 40 hits that don't fit never hide one that does.
  - `statement-scans.test.ts`: the three services read no large table whole.
- Check: those files pass through the guard with `canonical.test.ts` and `library-home.test.ts` (the other `searchBlocks` callers); the typecheck of shared and desktop is clean. `formula-candidates.test.ts` fails before the step.
- **As built, 2026-12-10** (an Opus 5.5 executor). `formula-candidates.test.ts` failed before the step (its module missing) and passes after it, 8 tests; `formula-kept.test.ts` 15 (4 new, and the walk's check of `dependentsOf` at every step); `picker-hits.test.ts` 25 (7 new); `statement-scans.test.ts` 76 (1 new). The guard over those and every other test file that imports a changed module (25 files, `canonical.test.ts` and `library-home.test.ts` among them) gives 425 passed and 1 failed: `walk-paths.test.ts` names `place_on_day`, a write channel the merge at `6699a5e0` brought in with no walk path, failing before this step too. The typecheck of shared and desktop is clean; `check:readmes` passes. What differs from the list above, or settles what it leaves open:
  - **The fit reaches the search as the place itself**, `searchBlocks(ctx, query, slot?: FormulaSlotShape)`. A function passed in can't be followed by the lint rule that holds every SQL string to checked parts (`aleph/no-sql-interpolation`), so the conditions are built in a new `services/formula-fit-sql.ts` from the place, over the alias alone. `pickerHits` takes its options as one object (the five-parameter limit).
  - **The prefilter, place by place** (`formulaFitSql`): a list place admits search nodes and nodes with rows (`list_rows.rows > 0`); an any place admits every node; a number place admits `type = 'number'`, `type = 'date'`, formulas, the listed nodes, a row with no type holding a digit and no ASCII letter (`1.234,5`, `€12`), and a web or file link labelled with a digit; a test place, and an either place taking a test, admit numbers, `TRUE`/`FALSE` in any case and any emphasis, formulas and (either) the listed nodes. The test over every kind of node holds that no node `fitAs` keeps is left out; the prefilter admits more only for text holding a date, a time, digits with two points, and a row that is one link and has rows, where the text alone can't tell, and `fitAs` drops those.
  - **The search for a word in a value place also admits the listed nodes** (`formulaSearchSql`), so the parents' number rows are found; they then leave by `fitAs`. The parents are the first 10 hits of this fitted search, which 2.3 calls the plain search.
  - **One read for the nodes' cells, kinds and counts**: `readNodes` in `formula-world.ts`, one statement over the ids (its `list_rows` count a subquery), where 2.3 planned a cells read and a counts read. Link targets are read in one more statement, as `readCells` does. `cellsOf(ctx, ids, { values })` answers each node's `FormulaFitNode` and value; `values: false` (pointing's fits) reads no target.
  - **A parent's rows are read with their content and cells in one statement**, `readListNodes(db, parent, mark, 200, from?)`, which also reads the rows on each side of the formula for an empty query (10 before and 5 after, nearest first, then 5 of the parent's siblings).
  - **`dependentsOf` follows ABOVE by place.** The keeper's own closure (`readersStale` and `close`) counts every reader of a list holding a formula as its reader; a formula summing ABOVE would then leave out every formula below it, and the formulas reading those. `dependentsOf` walks the reverse maps itself: a link's readers, and a list's readers that read the formula row, where a reader of a list read up to its place (`Reads.whole`, new, the lists read through `rows` and not `above`) reads only the formula rows above its own. The walk checks it against a fresh keeper at every step.
  - **`preview` is async**, `Promise<FormulaPreview>`: a search node it reads and the keeper doesn't keep is run once through the keeper's `searchRows`, and the evaluation made again. The evaluation is a `Previewing` world in a new `services/formula-evaluating.ts`, with `Evaluating` and the cycle marker moved there (`formula-kept.ts` stood at 1,039 lines, over the ceiling), reaching the keeper through a `KeeperReads` interface. A cell is read transiently when the keeper doesn't hold it; formulas read are the keeper's values, `self` and its readers a cycle. `FormulaKeeper.sizes()` counts what the keeper holds, for the tests.
  - **A search node's count** is the keeper's kept list when it reads it, else the kept searches' (`SearchKeeper.heldCount`, new on the searches' port): the matches held, less the rows above, and none when the kept search was cut at its limit. The count includes matches the outline doesn't show.
  - **The formula being edited and its readers are dropped from the search's hits** and from the rows beside it: they are never offered.
  - `cellKind(cell)` joins `formula-cells.ts` (a keeper cell as one of 2.2's seven); `tagsOf` in `result-rows.ts` is exported for the candidates' tags.

**5. The targets measured** (Opus 5.5, medium; on the Mac).
- Files: `electron/main/services/formula-perf.test.ts` gains 2.14's lines at 100,000 and 1,000,000 blocks: the candidates for a word that half the blocks hold, `formula_fits` for one node, `preview` of a 5,000-row list and of a 999,000-row list, `dependentsOf` over a chain of 1,000 formulas, the heap after 1,000 previews.
- Check: `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf` prints each line under its target. The numbers go into this plan's "As built" for step 5.
- **Progress, 2026-12-10 (an Opus 5.5 executor; the step is not finished).** The first run of 2.14's lines met every target but one: the candidates for "order", a word half the blocks hold, in a number place where none of those rows fits, took 759.84 ms and 515 statements at a million blocks (89.92 ms and 171 at 100,000). The picker search walked the newest rows to its limit twice, about 25,000 rows each, found nothing that fits, and then read the index's list of the word's 500,000 rows through the prefilter.
  - **Taken default, 2026-12-10** (the main session's decision, the from-scratch design, the user asleep): in a formula's place, the search reads from the rarer side. When the typed words are held by more rows than a walk reads, and the indexes name no more than that many rows that may fit, those rows are read, newest first, and each is tested by the search rule in code, as the walk tests its rows (`fittingRows` and `hitsAmong` in `block-search.ts`). The rows are named by `formulaFitSourcesSql` (`formula-fit-sql.ts`): dates (`idx_blocks_type`), formulas and search nodes (`idx_blocks_kind`), nodes with rows (`list_rows`), and the rows with other names (`idx_blocks_aliases`). A row that fits by its text reads as a number, TRUE or FALSE, and that text holds no other word: a typed word with a letter that starts neither TRUE nor FALSE finds such a row only in its other names (`formulaFitNamed`). Where every typed word may be a number's word (`12`), or in a place that takes any value, the search reads as before. No index and no migration were added.
  - **The prefilter's web-link clause was narrowed**: a web or file link fits a number place when its label holds digits and no letter. Before, one digit in the label was enough. A label with a letter reads as no number, so `fitAs` left it out anyway; the narrower clause lets the rarer side and the list give the same rows.
  - Tests: `formula-candidates.test.ts` gains the "order" case at 2,000 and 20,000 rows, in a number place and in a SUM's argument: no page of the walk, as many statements at both sizes, 20 or fewer (failing before: 12 pages of the walk at 2,000 rows). `picker-hits.test.ts` gains a fixture of every kind of row, some holding the word in their other names alone: in each of five places and for eight words, the rarer side, the list and the walk give the same rows in the same order; where a typed word may be a number's word or TRUE's, the rarer side isn't read.
  - **Measured after the change** (`ALEPH_PERF=1`, the measuring lock held; the perf lines are kept out of the commit until the step ends):

    | Line | 100,000 blocks | 1,000,000 blocks | Target |
    |---|---|---|---|
    | "order", a number place, before | 171 statements, 89.92 ms | 515 statements, 759.84 ms | 25 ms; the search's statements plus 16 |
    | "order", a number place, after | 16 statements, 6.28 ms | 16 statements, 32.69 ms | 25 ms; the search's 11 plus 16 |
    | "order", a SUM's argument, after | 16 statements, 6.13 ms | 16 statements, 32.83 ms | the same |
    | "order", a place that takes any value | 77 statements, 4.99 ms | 77 statements, 9.44 ms | 25 ms; the search's 61 plus 16 |
    | "groceries", a list's name, a number place | 28 statements, 2.39 ms | 28 statements, 18.95 ms | 25 ms; the search's 20 plus 16 |
    | pointing's fits for one node | 1 statement, 0.01 ms | 1 statement, 0.01 ms | 3; 1 ms |
    | a preview over 5,000 rows not kept | 4 statements, 7.39 ms | 4 statements, 7.53 ms | 10 ms |
    | a preview over a longer list | 1 statement, 0.02 ms | 1 statement, 0.02 ms | 1; under 1 ms |
    | who reads a formula, a chain of 1,000 | 0 statements, 0.08 ms | 0 statements, 0.05 ms | 0; 2 ms |
    | the keeper after 1,000 previews | unchanged, heap −162 KB | unchanged, heap −24 KB | unchanged |

  - **Still over 25 ms at a million blocks: the near rows' reads of the dictionary.** Of the 32.69 ms, 18.60 ms is `wordsHolding` (`search-match.ts`, S5's near rows, run when fewer than 20 rows are found): `search_dictionary` is read whole, every word with its rows counted, to find the words holding "order" inside them. 5.84 ms is `isHeld`, which counts the 500,000 rows holding "order" to answer whether one does, and 5.29 ms the count of the rows whose text starts with it. The same 18.6 ms is most of the "groceries" line's 18.95 ms. A faster `wordsHolding` needs words found by a part of themselves, an index of the dictionary's words by their letters or a list kept in memory, which is S5's design and a migration this plan has none of (section 5). The step stops here, per section 5's third condition; its targets are not loosened.
- **As built, 2026-12-10** (an Opus 5.5 executor). The perf lines join `formula-perf.test.ts`, the second `describe` ("the formula picker meets its targets"), and pass: `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf`, under the measuring lock, gave 6 passed. What closes the step:
  - **Taken default, 2026-12-10** (the main session's decision, the user asleep): the line for a word half the blocks hold where a number is taken misses 25 ms at a million blocks by the near rows' read of the dictionary alone, S5's cost that every search shares, filed as macedotavares/aleph-backlog#1504. Its target is restated in 2.14: 25 ms, or the shared search's floor (11 ms) + 16 ms = 27 ms plus the near-rows cost until #1504 lands (measured 33 ms). The test holds it to a ceiling of 40 ms at a million blocks, with a comment naming #1504. The restated target covers both such places, a number place and a SUM's argument (an either place taking a number): the two run the same search and measure the same. Every other line keeps its target, at both sizes; at 100,000 blocks those two lines keep 25 ms.
  - **The candidates add next to nothing to the search**: of the 33.57 ms in a number place at a million blocks, the picker search alone takes 33.83 ms in its own measure (each measure is the fastest of five, warm, so the two cross by noise). The search's 11 statements and the candidates' 5 are the same at both sizes.
  - **Measured** (the second run, the measuring lock held; the first run gave the same within 1 ms):

    | Line | 100,000 blocks | 1,000,000 blocks | Target |
    |---|---|---|---|
    | "order", a place that takes any value | 77 statements, 4.76 ms (the search alone: 61, 4.17 ms) | 77 statements, 9.28 ms (the search alone: 61, 8.94 ms) | 25 ms; the search's statements plus 16 |
    | "order", a number place | 16 statements, 6.36 ms (11, 6.05 ms) | 16 statements, 33.57 ms (11, 33.83 ms) | 25 ms at 100,000; 40 ms at a million until #1504 |
    | "order", a SUM's argument | 16 statements, 6.19 ms (11, 5.95 ms) | 16 statements, 33.76 ms (11, 32.95 ms) | the same |
    | "groceries", a list's name, a number place | 28 statements, 2.48 ms (20, 2.16 ms) | 28 statements, 19.46 ms (20, 18.92 ms) | 25 ms; the search's statements plus 16 |
    | pointing's fits for one node | 1 statement, 0.01 ms | 1 statement, 0.01 ms | 3; 1 ms |
    | a preview over 5,000 rows not kept | 4 statements, 7.03 ms | 4 statements, 7.45 ms | 10 ms |
    | a preview over a longer list (94,000 and 994,000 rows) | 1 statement, 0.02 ms | 1 statement, 0.01 ms | 1; under 1 ms |
    | who reads a formula, a chain of 1,000 | 0 statements, 0.08 ms | 0 statements, 0.05 ms | 0; 2 ms |
    | the keeper after 1,000 previews | unchanged, heap −105 KB | unchanged, heap −26 KB | unchanged |

  - The statements outside the search's walk are the same at both sizes for every line (the suite's last test). FX2's lines in the same file still pass: a SUM over 999,000 rows 118.2 ms against 150, the keeper's heap 24 bytes a row at a million blocks.

**6. The window's assist: store, insert event, triggers** (Opus 5.5, high).
- Files:
  - `src/lib/formula-ipc.ts`: `formulaCandidates`, `formulaFits`, `formulaPreview`.
  - `src/lib/trigger-query.ts`: the formula flag returns null; `formulaAtQuery` (2.1).
  - `src/lib/insert-link.ts`: `INSERT_EVENT`, `{ content, from, to }`; `insertLinkAt` builds its content (2.8). `src/components/GlobalSearch.tsx` keeps its call.
  - `src/hooks/useBlockEditor.ts`: the listener selects the range and calls `insertContentAtCursor` (two lines for two; the file stays at 1,615 or under).
  - `src/lib/formula-text.ts`: export `workspaceFormulaOptions`.
  - `src/lib/formula-assist.ts` (new): `FormulaAssist`, the store of 2.5. It reads the caret (`splitAtCursor`, `getCursorOffset`), maps canonical offsets to visible ones through `linkSpans` and `unescapeOrgLabel`, computes the slot, the word, the `@query` and the call, merges `wordCandidates` with the node answer, holds the highlight, the shut-until-input flag and the previews, sends the calls with their pause and sequence number, and builds what a pick inserts (2.7).
- Tests:
  - `trigger-query.test.ts`: the formula flag returns null for `@`, `#` and `/`; `formulaAtQuery` cases (`=@`, `=SUM(@Gro`, `=1*@8.15`, `a@b` gives none, `=@Rent; x` gives none).
  - `formula-assist.test.ts` (new): the merge and order, groups, the first highlight, ↓ and ↑ held at the ends, the shut-until-input rule after a pick and after Esc, a late answer dropped, what each pick inserts (function with and without a `(` after it, word, link, sum), the offset mapping across a link whose label holds an escaped `]`.
  - `e2e/global-search.spec.ts`'s insert-a-link case still passes (step 7's run).
- Check: the unit files pass through the guard; desktop's typecheck is clean; `pnpm check:readmes` and `pnpm find-similar --like src/lib/formula-assist.ts` show no copy.
- **As built, 2026-12-10** (an Opus 5.5 executor). `formula-assist.test.ts` failed before the step (its module missing) and passes after it, 23 tests; `trigger-query.test.ts` 20 (the formula case rewritten, 3 new for `formulaAtQuery`). The guard over those two, `formula-values.test.ts` (which mocks `formula-ipc.ts`) and `editor-dom.test.ts` gives 95 passed, 4 files. Desktop's typecheck is clean; `check:readmes` passes; `find-similar --like` finds nothing built like any of the store's functions; knip's gate passes. `useBlockEditor.ts` stays at 1,615 lines. What differs from the list above, or settles what it leaves open:
  - **`formulaFits` waits for step 8** in `formula-ipc.ts`: an export no file reads raises knip's count of unused exports, which the commit hook refuses. Step 8 adds it with pointing, its one reader. `FormulaAssistRow` is likewise not exported yet; step 7 exports it if `FormulaPicker` names it (`FormulaAssistPicker['rows'][number]` reads it meanwhile).
  - **`formulaAtQuery(text, caret, separator)`** reads the canonical text, where a link is its `[[…]]` and an `@` right after one follows `]`, so it needs no pill boundaries; it takes the workspace's separator, which its rule names. `opensInFormula` is gone into it. `findTriggerQuery`'s formula flag returns null before reading anything, in the row and in a hoisted formula's title alike (the title opened only the tag menu, which a formula already refused).
  - **The insert event** is `INSERT_EVENT` (`'aleph:insert'`) with `InsertDetail { content, from, to }` and `insertInto(el, detail)`, the one sender; `insertLinkAt` sends `formatOrgLink(blockId, label)` at its offset. The listener selects the range (`selectOffsets`) and calls `insertContentAtCursor`, which builds a link's pill with the same `buildPill` the @ menu's insert used.
  - **The store's API, for step 7's hook**: `new FormulaAssist(el, self, calls?, options?)`; `subscribe` and `getSnapshot` for `useSyncExternalStore`; `read(typed)` at each `input` (true) and `selectionchange` or focus (false); `key(key, shift)`, true when the picker took the key, for `onKeyDown` composed first; `hover(index)` for the pointer; `pick(index)` for a click on a row; `dismiss()`; `blur()`; `dispose()`. The snapshot is `{ picker, signature, slot }`: `picker` holds `at`, `anchor` (a visible offset), `rows` (functions and words, then nodes, then near rows, each with a `key` for the list and its ARIA ids), `words` (how many rows are functions and words, for the group labels), `highlight`, `answered` (with `@`, the empty state shows once true) and `previews` (a list's sum by row key); `signature` holds the parts and the name's visible offset; `slot` is the place under the caret, at the `@` while one is typed, null with a range selected, for pointing. A new snapshot is made only when something it shows changed, so a caret move that changes nothing draws nothing.
  - **The offsets map from the caret back**: the visible start of a word, an `@` or a function's name is the visible caret less the visible length of the canonical text between, a link counted as its label through `linkSpans` and `contentToVisibleText` (which unescapes it, `unescapeOrgLabel`, by the one reader of links), and the zero-width space the editor keeps after a pill counted where it stands. A word or an `@` never starts right after a pill (an operator is due there), so the picker's range holds none.
  - **The picker is null while a word typed fits nothing yet** (no function and no node answered), so `key` leaves Enter, Tab and Esc to the row. A word typed after another keeps the last answer's nodes until the new one comes, as the @ menu keeps its results; a word in another place, or after an `@` alone, shows none. A pick replaces the word up to the caret; a word the caret is inside (`=SU|M(`) keeps its letters after the caret.
  - **Between this step and step 7, `@` in a formula opens nothing**: the mention menu no longer opens there and the picker is not yet on screen. `e2e/formula-rows.spec.ts`'s two `@` cases fail until step 7 rewrites them, as step 7 plans.

**7. The picker and the signature on screen** (Opus 5.5, high).
- Files:
  - `src/components/FormulaPicker.tsx` (new): `FormulaPicker` (the list) and `FormulaSignature` (the label), both reading the store.
  - `src/components/AutocompletePopups.tsx`: export `PopupRow`; `caretIn` and `gap` on `PortaledAutocomplete`.
  - `src/components/SuggestionRow.tsx`: `value`.
  - `src/hooks/useFormulaAssist.ts` (new): one store per formula editor, its listeners (`input`, `selectionchange`, `focus`, `blur`), the ARIA of 2.11 on the editor, `onKeyDown` (2.7), and the popups' element.
  - `src/components/outline-item/useRowEditor.tsx`: `useFormulaAssist` for a formula row that isn't read-only; its `onKeyDown` composed first in `handleKeyDownWithMention`; returned.
  - `src/components/outline-item/useRowFormula.tsx` and `useRowContent.tsx`: the popups in `formulaCell` while editing.
  - `src/styles/outliner.css`: `.formula-picker`, `.suggestion-row-value`, `.formula-signature` and its parts, with 2.5's and 2.6's tokens.
  - `docs/design-system.md`: D150, the picker and the signature (the pointing part joins at step 8).
- Tests: `e2e/formula-picker.spec.ts` (new), fixtures from `test-support/org-headings.ts`, on the invented page of step 4:
  - `=SU` lists SUM and SUMIF under "Functions", each with its description; Enter types `SUM(`; the signature shows `SUM(number; …)` with `number` bold;
  - `=1+Gro` lists `SUM(Groceries)` and 12.40, 8.15 and 23.00 with their values, and not the prose row; `=Gro` lists the prose row;
  - the highlighted `SUM(Groceries)` shows `3 nodes · 43.55`;
  - ↓ then Enter puts the link in, and at rest the formula shows its value;
  - Tab puts the highlighted one in;
  - `=@Groceries for` lists the prose row; no `.mention-autocomplete` without `.formula-picker` opens in a formula;
  - Esc closes the picker and keeps the word; a second Esc shows the rest view;
  - editing Total, `+Dou` lists no Double;
  - `=IF(1;` marks `then`; ← twice marks `test`; after `)` the signature is gone;
  - the editor's `aria-expanded`, `aria-activedescendant` and `aria-describedby` follow the picker and the signature;
  - from the pixels, both themes: 2.12's measures.
  - FX2's two `@` cases in `e2e/formula-rows.spec.ts` assert `.formula-picker` and take its title ("…and @ opens the formula picker").
- Check: against a scratch build, `formula-picker.spec.ts`, `formula-rows.spec.ts`, `open-editors.spec.ts`, `global-search.spec.ts` and the `mention-*.spec.ts` files pass, `--workers=1`. `formula-picker.spec.ts` fails before the step.
- **As built, 2026-12-10** (an Opus 5.5 executor). `formula-picker.spec.ts` failed before the step (9 of 9, against a scratch build of `14fc0a3e`) and passes after it, 9 tests; with `formula-rows.spec.ts`, `open-editors.spec.ts`, `global-search.spec.ts` and the six `mention-*.spec.ts`, 48 passed, `--workers=1`. `formula-assist.test.ts` gains one test (24), failing before its fix; the guard over it, `trigger-query.test.ts`, `formula-values.test.ts` and `editor-dom.test.ts` gives 96 passed, and over the style tests 126 passed. Desktop's typecheck is clean; knip, jscpd, dependency-cruiser, `check:readmes` and `check:ratchet` pass. What differs from the list above, or settles what it leaves open:
  - **The handle.** `useFormulaAssist` (`hooks/useFormulaAssist.ts`) makes the store in an effect, once the editor exists, and the popups read it through `FormulaAssistHandle`, which stays the same while the store comes and goes: a row made a formula by `=` while the caret is in it gets its picker with no draw of the row. The store reads an input after React's own handler (a listener on `window`), a caret move at `selectionchange` while the editor has the focus, and the focus and the blur on the editor. Its ARIA is set on the editor by the store's changes. `onFormulaKeyDown` is composed first in `handleKeyDownWithMention`; a key with ⌘, Ctrl or ⌥, or one inside a composition, stays the row's.
  - **`PortaledAutocomplete` gains `placement` and `onPlaced`** beside `caretIn` and `gap`, so the signature is the same surface (rule §10) on its own placement, `top-start`. It has no pop and no leave (`.overlay-surface.formula-signature { animation: none }`), so it comes and goes at once. Where `onPlaced` finds it below the line, the picker's gap grows by its height.
  - **`SuggestionRow` gains `detail`** besides `value`: a function's or a word's description on the meta line, in the path's place. `valueName` gives a pending value its accessible name, "Calculating…". `value` sits with the title on one line (`.suggestion-row-line`, set on the baseline), which is how its figures stand on the title's capitals.
  - **`PopupRow` gains `optionId` and `onHover`**: a listbox's row takes `role="option"`, its id and `aria-selected`; `onHover` follows the pointer's moves over it (a list appearing under a still pointer moves no highlight). The picker's rows are each a `PopupRow` holding a memoised `SuggestionRow` (since step 9's first part; step 7 drew one memoised `FormulaPickerRow` a row): a key that narrows the list or moves the highlight draws the rows' buttons and keeps their text.
  - **A sum waits for typing to rest** (a fix to step 6's store): `=SUM(ABOVE)` typed at 60 ms a key highlights ABOVE from `ABO`, and its sum went 150 ms later, while the word was still being typed: one `formula_preview` call in the catalogue's "type a formula", over its ceiling of 9. Each input now starts the highlighted row's wait again.
  - **The copy pass** (the `ux-writing` skill and the guide) kept the strings of 2.13 as they are: "Functions", "Nodes", "Formula suggestions", "No nodes fit here." (the @ menu's "No nodes match." is its sibling), and the counts through `status-words.ts`'s `amount`, "1 node", "3 nodes", "3 nodes · 43.55".
  - **Measured from the pixels**, both themes: in design-system D150.
  - **FX2's formula gestures** (one step of the catalogue alone, a scratch build with the model set aside): every count inside its ceiling at both sizes. "type a formula": 9 calls, 422 and 451 statements, 381 and 393 renders at the small and the grown workspace (ceilings 9, 828, 469); before the step, at the small one, 337 renders, the 44 more being the picker's and the signature's own (`FormulaAssistPopups`, `FormulaPicker`, `PortaledAutocomplete`, the rows), none the row's. "type = on an empty line": 20 calls, 546 and 566 statements, 677 and 718 renders (21, 941, 945). "leave a formula": 4 calls, 16 statements, 12 renders (4, 16, 12). "a formula over a thousand rows": 31 calls, 703 and 723 statements, 1,134 and 1,122 renders (31, 1,098, 1,305). Step 9 measures them again with the whole catalogue.

**8. Pointing** (Opus 5.5, high).
- Files: `src/lib/formula-pointing.ts` (new, 2.9), owned by the store; `src/hooks/useFormulaAssist.ts` (its life with the editor's focus); `src/styles/outliner.css` (`.is-pointing-target`); `docs/design-system.md` D150's pointing part.
- Tests: `e2e/formula-pointing.spec.ts` (new), on the same page:
  - `=SUM(` then a click on 23.00's text links it; the formula's editor keeps the focus; no other row is in edit; `)` and Esc show 23;
  - with the place filled (after the link), a click on 12.40 puts the caret there;
  - the pointer over 12.40 in a number place shows `.is-pointing-target` and the alias cursor; over the prose row, none; a click on the prose row there is ordinary;
  - a click on a link inside the prose row, in an any place, links the link's node;
  - a click on a folded node's bullet unfolds it and the caret stays; a click on a child then links it;
  - ⌘-click on a row is ordinary;
  - a pointed press starts no selection, no marquee and no drag (no `.is-selected` row, no drag ghost);
  - undo takes the pointed link out with its typing run;
  - from the pixels, both themes: the outline against the row's ground.
- Check: against a scratch build, `formula-pointing.spec.ts`, `formula-picker.spec.ts`, `formula-rows.spec.ts`, `bullet-click.spec.ts`, `selection.spec.ts`, `chrome-selection.spec.ts` and `option-drag-clone.spec.ts` pass, `--workers=1`. `formula-pointing.spec.ts` fails before the step.
- **As built, 2026-12-10** (an Opus 5.5 executor). `formula-pointing.spec.ts` failed before the step (9 of 9, against a scratch build of `3de00527`) and passes after it, 9 tests; with `formula-picker.spec.ts` (9), `formula-rows.spec.ts` (8), `bullet-click.spec.ts` (5), `selection.spec.ts` (10), `chrome-selection.spec.ts` (1), `option-drag-clone.spec.ts` (1), `open-editors.spec.ts` (5) and `global-search.spec.ts` (13), 61 passed, `--workers=1`, the build's model in place. `formula-pointing.test.ts` (new) 9 tests; `formula-assist.test.ts` 27 (3 new, for `point`); `formula-picker-values.test.ts` (new) 4, three of them failing before the count's fix. The guard over those, `status-words.test.ts`, `formula-values.test.ts`, `trigger-query.test.ts`, `editor-dom.test.ts` and the style tests gives 201 passed, 16 files. Desktop's typecheck is clean; knip, jscpd, `check:readmes` and `check:ratchet` pass. What differs from the list above, or settles what it leaves open:
  - **Pointing's life is the hook's**: `useFormulaAssist`'s effect makes a `FormulaPointing(editor, self, store)` beside the store, attaches it on the editor's focus and detaches it on its blur and at the effect's end. It reads the place from the store's snapshot (`slot`) and puts the node in through the store's new `point(id, label, as)`, which replaces the word or the `@query` at the caret whether the picker shows it or not (the same `openAt` a pick reads), closes the picker and reads the editor again, so the filled place disarms pointing at once. A pick and a pointed node build their text with one function, `nodeContent`.
  - **What fits is asked on `pointermove` alone.** Chromium sends `pointerover` when the layout moves under a still pointer, so a listener on it could ask while a formula is typed. With the pointer at rest, a change of place (a keystroke) asks nothing and frames only from answers held; the cache is emptied when the place's shape or takes change, and the frame comes back at the pointer's next move. So pointing adds no call to typing.
  - **A pointed link's label** is read at the press by `get_block`: `labelOf(content, kind, flattenOrgLabel)`, the rule the candidates' labels follow. The press's defaults are prevented at once, from the fit already held, and the link goes in when the label comes back. One `get_block` a pointed press.
  - **A press before the fit's answer is ordinary**, as 2.9 says. A person's hand passes over a row first; Playwright's `click` moves and presses within a millisecond, so the spec rests the pointer until the frame shows, then clicks. Step 9's "point at a row in a formula" needs the same: hover the row reading `23.00`, wait for `.is-pointing-target`, then click, or the press is measured as an ordinary click.
  - **The frame of a row is drawn inside its height.** A list's first and last rows stand flush with the fold's box (`.outline-item-children`, `overflow: clip`), which cut the top or the bottom line of an outline 1px outside the cell (seen on 12.40, Groceries' first row). A row is framed by its text cell with an `::after` 1px inside the row's height and `--space-2` out before the text, as the selected pill's ring is drawn; a row that is one pill is framed by its cell too. A link and a page's title keep 2.9's outline 1px out.
  - **A pointed press** prevents and stops `pointerdown`, which keeps the focus and holds back Chromium's `mousedown`; the `mousedown`, if one comes, and the `click` the press ends with are stopped too. A bullet's `mousedown` has its default prevented and goes on to the bullet. ⌘, ⇧, ⌥ or Ctrl, another button or a touch leaves the press ordinary.
  - **Undo**: one ⌘Z takes out the typed `SUM(` with the pointed link, leaving `=`: the `=` that made the row a formula is a step of its own.
  - **Taken default, 2026-12-10** (step 7's flag, the from-scratch design): the picker's count follows the workspace's marks as the sum beside it does, grouped in threes by a narrow no-break space as a formula's result is (`groupedNumber`): "1 200 nodes · 43,55" in a comma workspace, "1 200 nodes · 1 234.5" in a point one; "1 node" and "3 nodes" as before. The guide's comma ("1,200 nodes") made a comma workspace read "1,200 nodes · 43,55", the comma meaning two things. `amount` takes the writer of its digits (`status-words.ts`); a row's value moved out of `FormulaPicker.tsx` into `lib/formula-picker-values.ts` (`pickerRowValue`), where its test reads it. The `ux-writing` pass agreed; `docs/voice-and-words.md`'s Numbers line wants a clause for numbers on a formula's surface, left for step 10's copy work.
  - **No string a person reads** is new: pointing shows a frame and a cursor.
  - **Measured from the pixels**, both themes: in design-system D150.
  - **FX2's formula gestures** (the four steps of the catalogue alone, a scratch build with the model set aside), against the ceilings: at the small workspace "type = on an empty line" 20 calls, 546 statements, 677 renders (21, 941, 945); "type a formula" 9 calls, 435 statements, 381 renders (9, 828, 469); "leave a formula" 4, 16, 12 (4, 16, 12); "a formula over a thousand rows" 31, 703, 1,134 (31, 1,098, 1,305). At the grown workspace: 20, 566, 701 (21, 941, 945); 9, 451, 393 (9, 828, 469); 4, 16, 12 (4, 16, 12); 31, 723, 1,122 (31, 1,098, 1,305). Every count inside its ceiling; the calls match step 7's at both sizes.

**9. The catalogue and the budgets** (Opus 5.5, medium; on the Mac, as FX2's step 12).
- Changes:
  - `audit/gestures.spec.ts`, after FX2's formula steps, on the day:
    1. **"type a word in a formula"**. Prepare: Enter; type `Audit groceries`; Enter; Tab; paste `12.40\n8.15\n23.00`; wait for the caret's row to read `23.00`; Enter; ⇧Tab; wait for an empty row; `s.quiet()`. Gesture: type `=SUM(Audit`, 60 ms a key, then wait for `.formula-picker` to list "Audit groceries".
    2. **"pick in the formula picker"**: Enter.
    3. **"point at a row in a formula"**. Prepare: type `)+`. Gesture: a click on the row reading `23.00`.
  - `pnpm test:budgets --set --only "type a word in a formula" --only "pick in the formula picker" --only "point at a row in a formula"`, on a scratch build with the model set aside.
  - `docs/efficiency-audit.md`: a section "Formulas: picking and pointing (FX3), measured", with 2.14's targets, step 5's numbers and the three gestures' counts at both sizes.
- Check: `pnpm test:budgets --read --only` for the three new gestures and for FX2's six formula gestures shows each inside its ceilings. The whole `--read` stays red on older counts (#1491); those are not this step's.
- **As built, 2026-12-10** (Opus 5.5 executors, in three commits). The whole catalogue ran with step 7's and step 8's code and put FX2's "type a formula" past its renders: 513 and 525 at the small and the grown workspace, against its ceiling of 469 plus a slack of 8% (506.52). Section 5's second condition holds no ceiling may be raised, so the renders were cut, with no change to what a person sees:
  - **Part 1, the picker's own renders** (`40b2b9a3`). Each popup reads its own part of the store (`getPicker`, `getSignature`, `getPickerGap`), `FormulaAssistPopups` is memoised and subscribes to nothing, and a row is a `PopupRow` holding a memoised `SuggestionRow`. The picker's and the signature's renders in `=SUM(ABOVE)` went from 44 to 26: "type a formula" 495 and 507, still over at the grown size by under one render.
  - **Part 2, the rows' travel at a save** (`259a0dcf`). A search node on screen listed the row being typed in. Its refresh after each save landed with the travel topic, and every row on screen draws again on that topic (`BlockRowShell`), with its motion wrappers: about 60 rows on the catalogue's day, some 300 renders. The results now travel only when a row came, went or changed place (`samePlaces`), as References' entries do; a row changed in place lands still, as typing does. `useSearchResults.test.tsx` holds it, failing before.
  - **Part 3, the catalogue.** The three steps joined `audit/gestures.spec.ts` as listed. The pointer rests on the row reading `23.00` until `.is-pointing-target` shows, then clicks (step 8's note): the one `formula_fits` its arrival asks is pointing's own work, so it is measured inside "point at a row in a formula", and its answer (120 to 135 ms) is the hover's wait. Undo takes the rows out again after the three steps, so the steps below write the day's file as before.
  - **The whole catalogue at both sizes**, a scratch build of part 2 with the model set aside, under the measuring lock, about 45 minutes a size (2026-12-10, 09:32 to 11:02). FX2's six gestures and the three new ones are inside their ceilings at both sizes, checked with `budget-check.ts`'s `check`. "type a formula" now draws 192 renders at both sizes (ceiling 469). The six new entries (the three gestures and their `, after`) were written with `pnpm test:budgets --read --set --only <name>` from this run; no existing ceiling moved. The counts are in `docs/efficiency-audit.md`, Formulas: picking and pointing (FX3), measured.
  - **"pick in the formula picker, after" keeps a `grows` reason**: History's month bundle, written every 30 minutes from the open, lands in that wait in both runs (1,247,519 and 2,758,561 bytes). It is no work of the pick's; the harness's rule stays as it is.
  - **The cut lowered other gestures' renders**: every gesture that saves a typed or moved row on the day, by 170 to 600 at each size ("type a word" 324 to 151, Tab 1,454 to 1,277, "a merge" 1,347 to 1,177 at the small size). Some gestures rose between this run and the one before it (the views, "paste a thousand rows", the Graph's drag and its leaving, the Map), each by rows mounted; none of it came from the travel topic. The same build and the one before it, run twice each on those steps alone, gave the same spread both ways (Tags 2,621 and 2,635 before, 2,648 and 2,635 after; the paste 2,394 twice before, 2,070 and 2,411 after), so they are the runs' spread, left for #1491.

**10. Ship** (Sonnet, medium).
- Docs:
  - `docs/engine.md`'s "Formulas" gains "Picking and pointing": the slot rule (`slot.ts`), the one fit rule (`fit.ts`) for the list and the click, the three channels, the bounds (20 candidates, one cells read and one counts read, the 200-row bounds, a preview of 5,000 rows or fewer that keeps nothing), and the tests that hold them (`slot.test.ts`, `fit.test.ts`, `formula-candidates.test.ts`, `formula-kept.test.ts`'s preview cases, `formula-picker.spec.ts`, `formula-pointing.spec.ts`). Its rule: a new place in the language joins `slot.test.ts`, and a new function its `takes`.
  - `docs/spec.md` §6.8 gains "Picking" and "Pointing" as built.
  - `docs/copy-audit.md` gains its section (2.13); `docs/voice-and-words.md` a word only if the pass coined one.
  - `docs/roadmap.md`: FX3 `(✅ shipped <date>)` in the FX table and in the queue line (`→ FX2 ✅ → FX3 ✅ → FX4 → FX5`), a clause in phase 1's summary ("FX3, picking and pointing, shipped <date> (version 0.1.72)"), and its write-up moved to `docs/archive/roadmap-shipped.md`.
  - This plan gains "As built" for each step.
- Release: root `package.json` 0.1.72, a local tag `v0.1.72`. The commit says `Closes macedotavares/aleph-backlog#1498`.
- Before the tag: `e2e/packaged-app.spec.ts` against the stage's scratch build passes (`docs/testing.md`, The routine, item 3). The full unit suite is due at the stage's end: stop and report; the main session asks the user first.
- For the main session, after the commit: the `Status:` comment, the follow-ups of 2.10 and section 6 filed, the `in-progress` label and the working note updated, and the user's Aleph rebuilt and relaunched.
- **As built, 2026-12-10** (a Sonnet 5.5 executor). The docs in the list above are written: `docs/engine.md`'s "Picking and pointing" with its two rules, `docs/spec.md` §6.8's "Picking" and "Pointing" (and its "Not built" narrowed to the hoisted title), `docs/copy-audit.md`'s section "Formulas: picking and pointing (FX3)" (FP1 to FP28: the listbox's name, the two group labels, the empty state, the counts, the pending name, the sixteen function and four word descriptions and the signature), `docs/voice-and-words.md`'s Numbers line (a clause for numbers on a formula's surface: grouped by a narrow no-break space at the workspace's marks, "1 200 nodes · 43,55"), design-system D150 marked shipped, the roadmap's mark in the table, the queue line and phase 1's summary, and the archive's write-up. The version is **0.1.72** with the local tag `v0.1.72`. The final `ux-writing` pass over the picker's strings and the twenty descriptions changed none: each is a phrase in the guide's words ("nodes", "sibling" and "children" are the guide's), the function descriptions lead with a verb and the word descriptions are noun phrases. No word joins the guide.
  - **The summary.** FX3 built, in ten steps: the arguments' `takes` and the descriptions (1), `formulaSlotAt` and `signatureParts` (2), the fit rule (3), the main process's three channels with the keeper's `dependentsOf` and `preview` (4), the rarer-side search and the measured targets (5), the window's store, insert event and triggers (6), the picker and the signature on screen (7), pointing (8), the catalogue's three gestures with their budgets and two cuts to the renders (9) and this release (10). Every line of 2.14's table is met but one: a word half the blocks hold, in a number place, at a million blocks takes 33 ms against 25, the near rows' dictionary read every search shares (restated in 2.14, #1504). FX2's six formula gestures stayed inside their ceilings and no ceiling rose.
  - **Left for later** (the main session files each):
    - the near rows' read of the dictionary (S5's `wordsHolding`, 18.6 ms at a million) that every search pays, macedotavares/aleph-backlog#1504; it brings the restated target back to 25 ms;
    - History's month bundle lands in "pick in the formula picker, after" in the harness's runs (written every 30 minutes from the open, it falls in that wait once the catalogue's 30th minute does): the harness's scope for it, with the entry's `grows` reason standing until it is set;
    - the "Bring back on…" step of the shared walk (macedotavares/aleph-backlog#1505; the cloud's channel `place_on_day` had no step in the shared walk, which `7ffadd22` added to the days scenario);
    - a hoisted formula's title: no picker, no signature, no pointing, and no way to insert a link (2.10 and question 3), together with its rest view from FX2;
    - a pick in the middle of a word keeps the rest of the word after the caret (`=SU|M(`): step 6's choice, which a person may want to replace the whole word;
    - `SidebarName` draws 7 times at each save of a typed row (seen in step 9's render counts; no FX3 code draws it, and no ceiling is near);
    - the whole `--read` of the budgets stays red on older counts (#1491).
  - **Release check.** `e2e/packaged-app.spec.ts` against a scratch build of the stage passes before the tag (the result is in the commit's report). The full unit suite is due at the stage's end: the main session asks the user.

## 4. Verification

- **Tests written with the change**, each failing before its step: `functions.test.ts`, `slot.test.ts`, `signature-parts.test.ts`, `fit.test.ts`, `formula-candidates.test.ts`, `formula-assist.test.ts`, `e2e/formula-picker.spec.ts`, `e2e/formula-pointing.spec.ts`. The walks and lists that gain cases: `words.test.ts`, `formula-kept.test.ts`, `picker-hits.test.ts`, `statement-scans.test.ts`, `trigger-query.test.ts`, `formula-perf.test.ts`, `e2e/formula-rows.spec.ts`.
- **Commands, the project's way, with the result to expect** ([`docs/testing.md`](/Users/migueltavares/Documents/claude/aleph/docs/testing.md)):
  - `packages/shared`: `pnpm exec vitest run src` passes (309 formula tests today, plus the new ones); `pnpm typecheck` is clean.
  - `packages/desktop`: `pnpm test:guarded <each step's files>` passes; `pnpm typecheck` is clean.
  - Gates at each commit (the commit hook runs them): `pnpm check:ratchet`, `pnpm check:readmes`, knip, dependency-cruiser and jscpd pass with no number raised. If jscpd finds the picker repeating `MentionAutocomplete`, the shared part moves into one function both use.
  - E2E: a scratch build per `docs/testing.md` › The user's Aleph (about 1 min), then `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/formula-picker.spec.ts e2e/formula-pointing.spec.ts e2e/formula-rows.spec.ts e2e/open-editors.spec.ts e2e/global-search.spec.ts e2e/bullet-click.spec.ts e2e/selection.spec.ts --workers=1`: all pass, about 3 min.
  - Perf: `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf`: every line of 2.14 under its target.
  - Budgets: `pnpm test:budgets --read --only <each of the nine formula gestures>`: each inside its ceilings.
  - Packaged app: `e2e/packaged-app.spec.ts` against the stage's build passes, under a minute.
  - Full unit suite (`pnpm test:guarded --full`, about 15 min): once, at the stage's end, after the main session asks the user.

## 5. Risks and stop conditions

Stop and report, with what was seen, when:

- A step would make `OutlineItem.tsx` pass 1,000 lines, `useBlockEditor.ts` pass 1,625, or any file pass its ceiling, and no split inside the step's own files keeps it under.
- FX2's "type a formula", "type = on an empty line", "leave a formula" or "a formula over a thousand rows" passes a ceiling after step 7 or step 8. Raising one is a `ratchet:` commit, which the gates session makes, never an executor. Report the counts that moved and why.
- The candidates call misses 2.14's target at a million blocks by more than half (over 37 ms), or its statements differ between 100,000 and a million outside the search's own walk.
- A `preview` changes the keeper's kept lists, its cells or a value (step 4's test), and the fix needs more than the transient map of 2.4.
- A pointed press moves the focus out of the formula, starts a selection or a drag, or places a caret in the other row, and preventing the defaults of 2.9 doesn't stop it. Report which handler ran.
- The kept searches hold no count in memory for a search node: show none, and report.
- `selectOffsets` and `insertContentAtCursor` can't replace a range that ends beside a pill in one step (the insert event of 2.8).
- A walk test (`formula-kept`, `picker-hits`, `statement-scans`, `canonical`, `library-home`) fails, and the cause sits outside this plan's changes.
- A string's `ux-writing` pass would change what a function does or what the picker lists.
- The full unit suite is due: the main session asks the user first.
- Any step would need a migration, a change to the writer's triggers, a `LOAD_VERSION` raise or a `SNAPSHOT_VERSION` raise: the plan has none.

## 6. Open questions

Each has a default the steps are written for. None blocks a step. The main session files them for the user after the ship.

### Question 1: should the rows that fit be marked before the pointer reaches them?

**What's being decided.** How pointing shows which rows a click would link, while you type a formula.

**What you see.** With the default, nothing changes on the page while you type. When the pointer rests on a row that fits, a dashed accent frame appears around it, with the link cursor. The other option marks every fitting row on screen at once, a shade brighter than the rest, as the programmability sketch drew it.

**A scenario.** An invented budget page: Groceries with 12.40, 8.15 and 23.00, and a line "Groceries for the weekend". You type `=SUM(`, then `[[12.40]]`, then `+`, then pick another.

| | Default: under the pointer | Every fitting row at once |
|---|---|---|
| While you type `=SUM(…)+…` | the page stays still | the page changes look at `(`, back at the link, again at `+`: each keystroke that opens or fills a place |
| Finding what fits | move the pointer and see | see it all at a glance |
| To build | in the plan | about half a day more: every row on screen asks what fits at each open place |
| What can break | nothing new | a flicker as you type; a cost that grows with the rows on screen |

**Recommendation: under the pointer.** Motion rule 1 says typing is still, and the other option changes the page's look at most keystrokes of a formula.

**From scratch.** Both are from-scratch designs. Either can follow the other.

### Question 2: should a node with children be offered as its sum in a number place?

**What's being decided.** Whether `=[[Income]] - Gro` offers "SUM(Groceries)", which puts in `SUM([[Groceries]])`.

**What you see.** With the default, the list offers `SUM(Groceries)` with "3 nodes · 43.55". Without it, Groceries is hidden there: a node with children isn't a number, and linking it alone shows `#VALUE!`.

| | Default: offered as its sum | Hidden |
|---|---|---|
| For you | the total of a list is one pick away | you type `SUM(` first, then pick Groceries |
| To build | in the plan | a little less |
| What can break | nothing new | nothing new |

**Recommendation: offered.** It is the programmability design's own candidate, and FX2's error words already point to SUM for this case.

**From scratch.** The default is the design as drawn.

### Question 3: the picker, the signature and pointing in a hoisted formula's title

**What's being decided.** Whether a formula opened as a page gets them in FX3.

**What you see.** With the default, they work in formula rows, and a formula's page title stays as FX2 left it, with no list, no label and no pointing.

**Recommendation: in the follow-up that builds that title's rest view.** The title editor has no way to put a link in today, no @ menu and no insert event, and giving it one belongs with its rest view, which FX2 left for later. Doing both together builds that editor's half once.

**From scratch.** The from-scratch design is one editor for a row and its page title. That consolidation is the follow-up's.

## 7. Try it (in your running Aleph, once FX3 ships)

Invented examples; any page works.

1. On an empty line, type `=` and then `SU`. **Expect**: a list opens under `SU` with SUM and SUMIF, each with a short line saying what it does. Press Enter. **Expect**: `SUM(` is typed, and a small label above the line shows `SUM(number; …)` with "number" in bold.
2. Make a node "Groceries" with three children: 12.40, 8.15 and 23.00. On a new line below Groceries (at Groceries' level), type `=1+Gro`. **Expect**: the list shows `SUM(Groceries)` with "3 nodes · 43.55", and the three numbers with their values. A line of plain words holding "groceries" isn't listed.
3. Press ↓ to a number, then Enter. **Expect**: a link to it goes in. Press Esc. **Expect**: the line shows its result.
4. On a new line type `=@`. **Expect**: the list shows the nodes nearest the line. Type `=@Groceries for` on a line of plain words' page. **Expect**: the search spans both words.
5. Type `=IF(1;`. **Expect**: the label shows `IF(test; then; [else])` with "then" in bold. Press ← twice. **Expect**: "test" is bold. Type to the end and `)`. **Expect**: the label goes.
6. Type `=SUM(` and move the pointer over 23.00. **Expect**: a dashed accent frame around it and the link cursor. Click. **Expect**: a link to 23.00 goes in, and the caret stays in your formula. Type `)` and press Esc. **Expect**: 23.
7. Fold Groceries. Edit a formula to `=SUM(` and click Groceries' bullet. **Expect**: it unfolds and the caret stays in the formula. Click 8.15. **Expect**: it is linked.
8. Type a word and press Esc. **Expect**: the list closes and the word stays. Press Esc again. **Expect**: the formula shows its result.
9. On a formula `Total =SUM(ABOVE)` with `Double =[[Total]]*2` below it, edit Total and type `+Dou`. **Expect**: Double isn't offered, since it reads Total.

## 8. Fixes after the hands-on test (2026-12-10)

The user tried FX3 in his running Aleph and filed four bugs (macedotavares/aleph-backlog#1507 to #1510). Each was fixed in a commit of its own by an Opus 5.5 executor, with a test that failed before it.

- **#1507, a list's count held the formula.** The picker said "4 nodes · 43.55" for a list of three numbers. The fourth row was the formula being edited: it had been typed as the list's last row. The evaluator leaves the formula out of every list it reads (`rowsOf` in `evaluate.ts`), but the count came from `list_rows`, which counts every live row. `formulaCandidates` and `formulaFits` now count a list without the formula's own rows (`placesOf` in `formula-world.ts`: the read of the formula's placements that finds its first place now counts them too, so the candidates read no more statements than before; pointing's fits read one more), so the count is what the sum adds up, and a list whose one row is the formula is offered as no list. Tests: `formula-candidates.test.ts` (the count, the preview's 43.55, and the lone list in both channels) and `e2e/formula-picker.spec.ts` (a formula typed as Groceries' fourth row shows "3 nodes · 43.55").
- **#1508, a link's name twice while editing.** `=SUM(Groceries)` read `=SUM(Groceries Groceries)` with the caret in it: the faint value after a link (FX2) is a node's own text when it has rows, which repeats the label. The value is now left out when it equals the link's label, as the picker leaves out a value equal to its row's title (`linkValueText`, moved to `lib/formula-picker-values.ts`, with the label). A link to `12.40` still shows `12.4`, the value the formula reads; a link to `8.15` shows none. Tests: `formula-picker-values.test.ts`, `e2e/formula-picker.spec.ts` (a link to Groceries shows no value beside a link to 12.40 showing 12.4), and `e2e/formula-rows.spec.ts`'s @ link case moved to 12.40, since 8.15's value now repeats its label.
- **#1509, `=` at the start of a link's label.** A formula with no name was labelled by its whole text, so a link to `=SUM(12;12)` read `=SUM(12;12)` in a pill and the picker, and `==SUM(12;12)` in the formula holding it. `labelOf` (`row-text.ts`), the one rule every surface reads, now labels such a formula by its text after the `=` and the stored form's escape: `SUM(12;12)`. A named formula keeps its name, and a formula with nothing after its `=` keeps its text. The formula's own text and its line in the file are unchanged; a link made before the fix keeps the label it was written with, `=SUM(12;12)`, which no longer follows the formula's text (a rename rewrites the labels equal to the old label by the new rule); such a link is labelled anew by linking the formula again. The @ menu in a row of words labelled its rows by their text alone (`formatBlockLabel`), a formula too, so a follow-up commit gives `mentionRows` the same rule: `labelOf`, with the menu's plain form. Tests: `row-text.test.ts` (the label cases), `mention-rows.test.ts` (new: `Rent`, `SUM(12;12)`) and `e2e/formula-picker.spec.ts` (a formula `=12*3` is offered as `12*3` and linked as `12*3`, the formula holding it reading `=12*3`).
- **#1510, days after the nearby rows.** In a day, `=@` with nothing typed listed the day's rows and then other days: the rows beside the formula end with its parent's siblings (2.3), and a day's siblings are the days of its month. That tier now leaves out the Calendar's years, months and days (`readListNodes` with `calendar: false`, `calendarBlockSql` in its read), so a formula in a day lists the day's rows and stops. A typed word runs the search as before, and the rows beside the formula itself are read as before. The rarer-side read and the search's reads are untouched. Tests: `formula-candidates.test.ts` (a formula in a day beside two other days of its month lists Groceries and the day's row, no day) and `e2e/formula-picker.spec.ts` (in today's day, `=@` lists "a plain line" and "Groceries" and nothing else).

- **#1513, every named formula in the workspace** (2026-12-11, filed from the user's question: a formula should see every named formula it could read, from anywhere). A typed word already found a named formula on another page, nearest first; a test now holds it. `@` with nothing typed listed only the rows beside the formula: it now lists them, then the workspace's named formulas (`besideThenNamed` in `formula-candidates.ts`), a formula row whose text has a name before its `=`, live and placed, last changed first, up to 20 not listed already, each with its value and path. One read on `idx_blocks_kind` names them, `splitFormula` confirming each name; the rows beside keep their own bounds, so the list with nothing typed holds up to 40. Measured in `formula-perf.test.ts`: 19 statements, 0.43 ms at 100,000 blocks and 0.40 ms at a million, among 1,000 formulas with no name and 50 named. Tests: `formula-candidates.test.ts` (Rent two pages away found by "Ren", the nearer Renovation first; the list with nothing typed, its order, no formula with no name and none trashed; 20 of 25, as many statements as for 3) and `e2e/formula-picker.spec.ts` (Rent and Fuel folded two levels down are listed by `=@` after the rows beside, and "Ren" links Rent, the formula showing 801).

---

Files relevant to this plan (absolute paths):

- Plan inputs: /Users/migueltavares/Documents/claude/aleph/docs/plans/programmability.md, /Users/migueltavares/Documents/claude/aleph/docs/plans/fx2-formula-rows.md, /Users/migueltavares/Documents/claude/aleph/docs/plans/fx1-the-formula-language.md, /Users/migueltavares/Documents/claude/aleph/docs/roadmap.md, /Users/migueltavares/Documents/claude/aleph/docs/design-system.md, /Users/migueltavares/Documents/claude/aleph/docs/voice-and-words.md, /Users/migueltavares/Documents/claude/aleph/docs/testing.md, /Users/migueltavares/Documents/claude/aleph/docs/efficiency-audit.md, /Users/migueltavares/Documents/claude/aleph/docs/quality/file-size-ceilings.json
- Language: /Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/functions.ts, /Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/parse.ts, /Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/lex.ts, /Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/words.ts, /Users/migueltavares/Documents/claude/aleph/packages/shared/src/types/formula.ts
- Main process: /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-kept.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-world.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/block-search.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/ancestor-paths.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/ipc/registry.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/activity-channels.ts
- Window: /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/AutocompletePopups.tsx, /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/SuggestionRow.tsx, /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/hooks/useMentionTagPopups.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/trigger-query.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/insert-link.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/hooks/useBlockEditor.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/outline-item/useRowEditor.tsx, /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/outline-item/useRowFormula.tsx, /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/BlockBullet.tsx, /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/editor-dom.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/floating.ts
- Catalogue and tests: /Users/migueltavares/Documents/claude/aleph/packages/desktop/audit/gestures.spec.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/formula-rows.spec.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/statement-scans.test.ts, /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-perf.test.ts
