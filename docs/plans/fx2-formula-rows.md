# FX2: formula rows

Planned 2026-12-02 from the roadmap's FX row, [`programmability.md`](./programmability.md) (every round's answers) and [`fx1-the-formula-language.md`](./fx1-the-formula-language.md), against the code at `e154f6e6`. Examples are invented. Steps 1 to 5 run beside EA15 in a worktree. Steps 6 to 13 wait for EA15 to ship. **Section 6's two questions are answered before step 1.**

**Revised 2026-12-02, before step 1, at your word:** the phone has no editing yet and reads only a snapshot, so it works out no formula. The Mac writes each formula row's result into the snapshot, as it already writes search results and filters, and the phone draws it. The bundle, JavaScriptCore and the snapshot's reach are gone (2.10; steps 3, 4 and 9). How the phone runs the evaluator is M7's to plan, when the phone becomes an editor.

## 0. Goal and non-goals

**FX2 delivers formula rows, in plain words.** You type `=` alone on an empty line, and the line becomes a formula. Its bullet changes to Fluent's f(x) mark (an `=` until 2026-12-11, replaced because it clashed with the `=` in the row's own text). You type the formula, spreadsheet style: `=SUM(ABOVE)`, `Yearly =[[Monthly]]*12`, `=IF([[Left]]<0;"Over";"On track")`. You make the links with the @ menu. The words `THIS`, `CHILDREN` and `ABOVE` read the tree around the formula.

- **At rest** the line shows its name and its value (`Yearly  11 580`), or the value alone when it has no name.
- **While the caret is in it**, the line shows the formula, a faint `→ 11 580` after it, and each link's value faint after the link.
- **When a number the formula reads changes**, the value follows within the same change. That holds anywhere in the workspace, at every size.
- **An error shows in place of the value**, with a few words saying why. Nothing else breaks. A formula that reads itself through other formulas is an error on each of them.
- **Settings › Workspace** has a Numbers group: the decimal mark, and the mark between a function's values. Both start from the Mac's region.
- **The iPhone shows formula rows** with their values, worked out by the Mac and carried in the snapshot, as search results are. The phone never edits a formula and works none out.

**What FX2 leaves to later stages.**

- **FX3**: the formula's own picker (a bare word opens it, filtered by what the slot under the caret takes, each candidate with its value), the function's signature above the caret, and pointing at a row to link it. In FX2 the @ menu makes links, as on any row.
- **FX4**: formulas in fields, a field set by a formula, `[@Field]` and `list[Field]`, and a tag's blocks as a list. In FX2, a formula that reads a field shows `#NAME?` with the words "Properties can’t be read in a formula yet."
- **FX5**: a formula inside a sentence, `{=…}`.
- **Later, outside FX**: `LET`, `LAMBDA`, `FILTER`, `SORT`, `UNIQUE`, `XLOOKUP`, the text and date functions, `PARENT`, `SIBLINGS`, number formats per formula, "Turn into formula" from the row menu, keeping a value as a plain row, the MCP making formulas, and `?` and ``` moving onto the key path (filed below).

## 1. Read and measured (2026-12-02)

- **FX1's tests** pass: `pnpm exec vitest run src/formula` in `packages/shared` gave 261 passed, 5 files.
- **The evaluator's cost**, from a scratch bench over FX1's `evaluateFormula` with an in-memory world. "Warm" means values already read once.

  | `SUM` over one list of | First run (reads each row's text) | Warm |
  |---|---|---|
  | 1,000 rows | 1.6 ms | 0.17 ms |
  | 100,000 rows | 58.6 ms | 8.6 ms |
  | 1,000,000 rows | 649 ms | 111 ms |

  Parsing 10,000 formulas takes 20 ms. A screen frame is 16 ms, and the project's line for any gesture is 250 ms.
- **The index already holds what a formula row needs.**
  - `blocks.kind` has a partial index (`idx_blocks_kind`, migration v16), so finding every formula is an index read.
  - `block_links` (migration v13) lists every link in a row's text, kept by triggers. A formula's links therefore show in their targets' References with no change.
- **The load and the writer already carry `:KIND: formula`.** `@aleph/org`'s `parse.ts` (line 505) reads any `:KIND:`, and `serialize.ts` (line 212) writes any kind. Today a formula heading loads as a plain row whose kind is `formula`.
- **Org reads some formulas as markup.** Measured with `emacs -Q --batch` and Org's own parser (`org-element-parse-buffer`):

  | Heading | Org reads |
  |---|---|
  | `=SUM(ABOVE)`, `Rent =800` | nothing |
  | `=IF([[id:a][Status]]="done";1;0)` | verbatim `IF([[id:a][Status]]`: the link is swallowed and can't be followed |
  | `=[[id:a][A]]=[[id:b][B]]` | verbatim `[[id:a][A]]` |
  | `=IF("a"="a";1;0)` | verbatim `IF("a"` |
  | `=2 *3* 4` | bold `3` |
  | `=​IF([[id:a][Status]]="done";1;0)` (a zero-width space after the `=`) | nothing; the link reads |

  Aleph's own scanner (`findCodeSpans`, `writeInline`) skips links, so it misses the first three. Its escape covers `=2 *3* 4`. The lexer already reads a zero-width space as a space (`lex.ts`, `SPACE`). Inside a quoted string it keeps one as a character.
- **Two gestures change a row's kind today.** `?` makes a search node and ``` makes a code block. Both go the main process's way through `setBlockKind` (`useBlockEditor.ts`, lines 421 and 1288), and neither lands at the key. The renderer's `updateBlock` history command already carries `beforeKind` and `afterKind`. `replayOps` sends a kind change the main process's way (`history-store.ts`, line 678).
- **The @ menu** leaves out Date and Number *field values*. It keeps number rows that have a place (`notDateOrNumberValue`, `blocks.ts`). So `@800` already finds a row reading 800.
- **A node's name** is computed in 14 places with a special case for code blocks (`grep -rn "codeTitle("`): the serializer's placement line, the trash file, the document's reader and applier, the clipboard, the Graph, clone wrappers, value labels, and others.
- **The phone** reads `.aleph/snapshot.json` (search results and filters already arrive worked out by the Mac). The snapshot is built on a thread of its own from the index (`org-sync/snapshot-builds.ts`): the build names its search nodes and filtered lists, the main process runs them, and the thread's write puts their results on the nodes. The keeper's values live in the main process, so they can take the same way. `packages/shared/fixtures/snapshot.json` is the format's contract, read by `snapshot-format.test.ts` on the Mac and `ContractTests.swift` on the phone.
- **Version**: 0.1.66 (FX1). FX2 raises it to 0.1.67, tag `v0.1.67`. `LOAD_VERSION` is 33 today.

## 2. Decisions already made

### 2.1 The row and the file

- **A formula row is a block of kind `formula`** (`FORMULA_KIND` in `@aleph/shared`'s `types/block.ts`, and `'formula'` joins `BlockKind`). The drawer says `:KIND: formula`. Every node kind since C3 is a `:KIND:`.
- **Its text is the formula, with its `=`**: `=SUM(ABOVE)`, or `Name =formula`. Emacs reads what the row is, and the kind keeps prose such as "E = mc²" from ever being read as a formula (programmability, round 3).
- **The text Aleph stores is one fixed form** (`formulaStoredText` in `formula/stored.ts`): function names and words in capitals, `;` between arguments, numbers with a point (the recommendation of question 2), and Org's escape added. The file, the index and every device then hold the same text, whatever the Settings say.
- **The escape**: a zero-width space goes right after any marker (`= ~ * / + _`) where Org's rule, which counts a link as plain characters, would open a span whose closing marker comes later in the text. The loop repeats until Org finds no span. Emacs then reads the formula as text and every link stays followable, as measured above.
- **The lexer drops a zero-width space inside a quoted string**, and `splitFormula`'s name drops it too. An escape then never changes a value or a name.
- **What you see and edit is the display form** (`formulaShownText`): the workspace's decimal mark and separator, and no zero-width spaces. Saving turns it back into the stored form, the same way in the window and in the main process. Both run one shared function, so they agree.
- **A formula is linked as any node is.** A link's label is the formula's name: `Rent` for `Rent =800`. An unnamed formula's label is its text. `labelOf(content, kind, plain)` in `row-text.ts` becomes the one place a node's label is computed (code: `codeTitle`; formula: its name, or `plain(content)` when unnamed; anything else: `plain(content)`). All 14 call sites route through it, each keeping its own `plain` rule. A label must stay in the file without rewriting at each recalculation, and one function stops the 14 sites drifting.
- **A link to a formula shows its label**, with the value in its tooltip (round 7: nothing about links changes).
- **The file never holds a result** (round 5). Values live in the main process's memory and are worked out again at each open.

### 2.2 The index, the load, migrations, LOAD_VERSION

- **No migration.** The kind, its index and the link triggers exist already. Values aren't kept in the index.
- **No table kept by triggers.** What a formula reads depends on its evaluation: `IF`'s branch taken, and the rows of the lists it read. No trigger can know that without evaluating. The keeper (2.4) holds it in memory and builds it at each open from the formulas, found through `idx_blocks_kind`.
- **`blocks.type` stays as FD3 computes it.** A formula holding a link is `link`; others are none.
  - A formula's links are real mentions, so "Kind is a link" listing it is correct.
  - `=` never classifies as `number`, so FX3's number prefilter is unaffected.
- **`LOAD_VERSION` rises by one** (34, or the next number free when the step lands) in step 6. Routing labels through the formula's name changes what a load builds. For example, a placement line `[[id:X][Rent]]` to `Rent =800` is stored as a label that follows its node, where load 33 kept it as a label of its own. The corpus gains a formula heading and a link line to it, and the digest is recorded.
- **A load needs nothing else.** The index stays what a load of the files builds, because nothing about formulas lives only in the index.

### 2.3 What a formula reads

The world is FX1's `FormulaWorld`. It is implemented over the index in `services/formula-world.ts`, on one pure function, `rowValue`, in `@aleph/shared`'s `formula/row-value.ts`: what a plain row yields. It sits beside the evaluator, so the phone's own world reads rows by the same rule once M7 makes it an editor.

- **`value(node)`**, what a link to a node yields:
  - a formula: its kept result;
  - a node in the Trash or missing: `#REF!` (`trashed`);
  - a row whose whole text is one link (a mention row or a clone's wrapper): its target's value, one hop at a time, with the cycle guard (a lone mention is the node, by your rule);
  - an active Org stamp, or a calendar day: a date;
  - `TRUE` or `FALSE` in any case: a boolean;
  - a number by `readNumber` and the workspace's decimal mark: a number;
  - empty text: empty;
  - anything else: its text as shown (`plainInline` of its label text).
- **`rows(node)`**:
  - a node: its rows in their own order in the file, whatever a view sorts, filters or hides, done tasks included. A node's value doesn't depend on where it's seen (round 4).
  - a search node: its results as the search keeper keeps them.
  - a tag's block: its own rows. The tag's carriers as a list are FX4's.
- **`above(node)`**: the rows before the node in its first place. That is its oldest live placement whose parent is neither the Library nor Favorites. With none, `ABOVE` is empty.
- **`field()`** answers `#NAME?` with the words for a field in 2.7 (FX4 builds it).
- **`today`**: today in the workspace's home zone (`timeZone`), wherever the Mac is.
- **Parsing and evaluating use two sets of options.** The formula is parsed with the stored form's options (`FILE_FORMULA_OPTIONS = { decimalMark: '.', separator: ';' }`). It is evaluated with the workspace's options, because text and numbers convert by the workspace's decimal mark.

### 2.4 Recalculation by change set, cycles, efficiency

- **One keeper**, `services/formula-kept.ts`, `FormulaKeeper`, modelled on `ListKeeper` and `SearchKeeper`. It lives in the main process.
  - It holds each formula's parsed text, its value (or pending), its read set (FX1's `FormulaReads`) and its parents.
  - It keeps reverse maps: who reads a node's value, who reads a node's rows, who reads `ABOVE` under a parent, and who reads the clock.
  - It keeps each list read as columns: row ids, positions, and kind codes in a `Uint8Array`, numbers in a `Float64Array`, and text only for text rows. It also keeps a map from each row to the kept lists that hold it.
- **`take(ctx, changes)` runs in the session's `keeping.drain`** (`workspace-session.ts`), right after `searches.take`, so `results` is known. It returns the ids whose values changed into the change set's new `formulas` field.
  1. With no formula in the workspace, it returns at once.
  2. A `blocks` entry naming a formula, or a block whose kind became or stopped being `formula`, is parsed again and marked stale.
  3. A `blocks` or `places` entry naming a node whose value is read, or a row of a kept list, marks its readers stale. In a kept list it re-reads that row's value and place.
  4. A `lists` entry naming a kept list re-reads that list. A list of 500 rows or fewer is read whole. A longer one takes the rows the change set names (up to 2,000, as `ListKeeper`'s `MOVED_ROWS`), and past that it is read whole on the search thread (`search-runs.ts`).
  5. A `results` entry naming a search node read as a list marks its readers stale.
  6. The stale set is closed over the reverse maps: everything that reads a stale formula's value, a list holding it, or `ABOVE` beside it.
  7. Each stale formula is evaluated. Its world's `value()` evaluates a stale formula first, with a visiting set. A formula met again while visiting answers `#REF!` (`cycle`), so every formula in a cycle shows it, and so does every formula that reads one (errors travel).
  8. Each formula's new read set replaces its old one in the reverse maps.
- **Other triggers.**
  - `all` (a reload, a whole take, a rebuild) and a change to the numbers settings rebuild the keeper. The change set then carries the global `'formulas'` (a new `ChangeSetGlobal`): read every shown value again.
  - At local midnight, next to `searches.midnight()`, every formula that reads the clock goes stale, and a change set of its own goes out.
  - While a large take is `taking`, nothing is re-tested. It rebuilds at the take's end, as the kept searches do.
- **The first build after an open** runs as tasks after the window shows. It yields every 8 ms between formulas. Lists past 5,000 rows are read on the search thread. Each row shows "…" until its value lands.
- **Windows get values two ways.**
  - `RowFacts.formula?: KeptFormula` (`{ value } | { pending: true }`) on every formula row a list read brings, so a row reads nothing as it mounts.
  - A change set's `formulas` ids, or the global `'formulas'`, make a window ask `read_formula_values({ ids })` once. That call answers each id's value as a link to it yields it, for formulas and for any other node (the pills' faint values and tooltips use it).
  - The renderer keeps values in one store, `src/lib/formula-values.ts`. A row's cell reads it through `useFormulaValue(id)` (`useSyncExternalStore`), so a value change re-renders that cell alone.
- **Efficiency targets.** They hold at 100,000 and at a million blocks alike, because the keeper reads by id and by list, never the workspace.

  | What | Target | Basis |
  |---|---|---|
  | A write that names nothing a formula reads | No statement; under 0.1 ms | memory lookups only |
  | A digit typed in a number a `SUM` over 1,000 rows reads | 3 statements or fewer; 2 ms or less of the main process | evaluator 0.17 ms |
  | The same, in one list of 100,000 rows | 16 ms or less | evaluator 8.6 ms warm |
  | The same, in one list of 1,000,000 rows | 150 ms or less, inside the 250 ms line | evaluator 111 ms warm |
  | The first build at open | no task past 16 ms but one formula's own evaluation; lists past 5,000 rows off the main process | |
  | The keeper's heap | 64 bytes a row read or less; 100 MB or less with a million rows read | columns that hold numbers as numbers |
  | The same formulas in a workspace of 100,000 and of 1,000,000 blocks | equal statement counts | |

### 2.5 The gesture at the key, and editing

- **`=` typed alone on an empty plain row makes it a formula at the key.**
  - Where it works: the conditions are `canBecomeCode`'s (`OutlineItem.tsx`, line 2183), plus no task box and no Properties value (a value is FX4's). It is a row's gesture only; a page's title keeps `=` as text, as `?` and ``` do.
  - The rule is `formulaEdit(row, at)` in `@aleph/shared`'s `outline-edits.ts`. It returns one text op that carries the kind: `TextOp` gains an optional `rowKind?: { before: BlockKind | null; after: BlockKind | null }`. The row's text and its kind change as one write. A separate op kind would duplicate the text op's landing, undo command and replay.
  - The op is `{ kind: 'text', content: '=', before: '', rowKind: { before: null, after: 'formula' } }`. The keystroke is part of the gesture and isn't recorded as typing (`settleTextEdit(blockId, '')`, as `?` does).
  - The rule returns null when the row has a kind, isn't empty, has no facts, or is a config row. The gesture then goes the main process's way, as `codeFromPrefix` does.
  - The undo label is "Make formula". One undo step returns the empty plain row, as `?` and ``` do.
- **Backspace in a formula holding `=` alone, the caret after it**, is `unformulaEdit(row, at)`: `'='` back to `''` and `formula` back to none, one step labelled "Make plain text". Undo makes the formula again.
- **The main process** (`services/outline-edit.ts`, `applyText`) checks the row's kind still equals `rowKind.before` and refuses the edit whole otherwise. It then calls `setBlockKind`, then `updateBlock`.
- **`updateBlock` stores a formula's text in the stored form** (`formulaStoredText`, options read from the `workspace_settings` rows in the index), whoever writes it: typing, the MCP, a paste. The window applies the same function before it saves, so the two agree.
- **The editor of a formula row**:
  - It shows `formulaShownText(stored)` and saves `formulaStoredText(typed)`.
  - The outside-text rule (`useOutsideText`) counts it as agreeing when `formulaStoredText(shown)` equals the incoming text. A name typed in lower case therefore isn't capitalised under the caret. It is capitalised once the row comes back from rest.
  - `/` and `#` type as characters, since `/` divides and `#` starts error tokens. `@` opens the @ menu after any character that isn't a letter or a digit (`findTriggerQuery` gains a `formula` flag).
  - The task prefix, inline code, backtick repair and the emphasis keys are off.
- **Enter anywhere in a formula** makes a new plain row below it and leaves the formula whole: `splitEdit` with the whole text as head and `''` as tail. A formula cut in two is two broken formulas.
- **Backspace at the start of a non-empty row below a formula, or at the start of a non-empty formula**, rings the bell and merges nothing (`mergeEdit` returns `'refused'`). An empty row still goes as today.
- **A paste into a formula** is one line: its line breaks become spaces.
- **Tags** go on a formula row through the row menu and the shortcut, as on any row. A formula row can't be made a task.
- **Undo and redo at the key.** `commandOf` maps a text op with `rowKind` to `updateBlock` with `beforeKind` and `afterKind`. `replayOps` turns such a command back into a text op with `rowKind`, where today it gives up.
- **Copies keep the kind.** `deepCopySubtree` adds `formula` to the kinds it copies (a Template's formula row copies as a formula). The clipboard's Org text keeps `:KIND:`, as it does for code.
- **Filed follow-up** (rule 10: when touching near a duplicate, file it): "`?` and ``` through `rowKind` at the key".

### 2.6 How the row looks (rule 10), its states and motion

- **One row primitive.** `getBlockRole` gives `{ role: 'formula' }` for kind `formula` (`BlockRole` gains it, `lib/block-role.ts`). `OutlineItem` renders the formula's content cell in two states, on the model of the pill's rest and edit switch (`isPill && !isEditingPill`, `isEditingPill`):
  - **at rest**, `FormulaRest` (`src/components/FormulaRest.tsx`), a piece of the row's content cell;
  - **while editing**, the row's own editable, with the faint result after it inside `BlockTitleText`.

  A single click enters editing, with the caret at the end. A formula's rest view opens nothing, where the pill needs a double click. The caret arriving by an arrow key enters it too. Leaving focus returns to rest.
- **The bullet** is a new line glyph in `BulletShape`, `formula` (`bulletGlyphFor` returns it when the role is formula). In the 16 px box, Fluent's `math-formula-16-regular` (an f beside an x, filled outlines at Fluent's 1 px weight, no offset; since 2026-12-11, replacing the `=` of two strokes at y 6.5 and 9.5). It draws one ink step up (`isLineGlyph`), takes the tag tints like every glyph, and has no clone form, as the search node has none. It is a first drawing you may redraw, as D57's was. It is logged as **D144** in `docs/design-system.md` with the rest of this section.
- **At rest**:
  - the name in the row's ink; `--space-3`; the value in the row's ink with tabular figures;
  - or the value alone when the formula has no name;
  - an error: its token in `--danger`, `--space-2`, its words in `--ink-muted`;
  - pending: `…` in `--ink-faint`.
- **While editing**:
  - the formula's display text, with its links as pills;
  - `--space-2` then `→ value` in `--ink-faint`;
  - each link pill's value faint after it, drawn by CSS (`::after { content: attr(data-formula-value) }` on the pill, `--ink-faint`, `--space-1`), so nothing enters the editable's text;
  - the faint result follows the text as it saves while you type. A text that doesn't parse yet shows `→ …` until the caret leaves. An error that flashes at each keystroke of a half-typed formula tells nothing.
- **A formula's page title** shows the same rest view and the same editing state, through the same pieces.

| State | What changes | Motion |
|---|---|---|
| `=` typed: the row becomes a formula | the bullet's glyph, dot to f(x) | at once (rule 1: typing is still) |
| Rest ↔ editing | the content cell | at once (rule 6: focus) |
| A value worked out again | the value's text | at once (rule 2; no tween on text that changes in place, as D128) |
| Pending → value, value → error, error → value | the value's text | at once (rule 2) |
| The faint result and the pills' values while editing | their text | at once, as the typing pauses |
| Undo or redo of the gesture | the row | D44's wash on `--motion-mark`, as every undo |
| A refused merge | the row | the bell (D25, 320 ms) |
| Hover on a link to a formula | its tooltip "Value: 965" | the tooltip's own motion |
| Settings: the separator row shown or hidden as the decimal mark changes | the row | `CollapsibleBody` (rule 2: a disclosure) |
| The phone's formula row | name and value | at once |

### 2.7 Errors in place, and the strings

The words live in `@aleph/shared` (`formula/words.ts`), so the main process and the window say the same, and the snapshot carries them to the phone. They follow `docs/voice-and-words.md`. The token shows first, then the words.

| When | Token | Words |
|---|---|---|
| Nothing after `=` | `#ERROR!` | Type a formula after the = sign. |
| No `=` in the text | `#ERROR!` | Type = before the formula. |
| Doesn't parse | `#ERROR!` | This formula can’t be read from “{rest}”. ({rest} is the display text from the error's offset, 12 characters at most, then …) |
| `arguments` | `#ERROR!` | A function here is given too many or too few values. |
| `unknown-name` | `#NAME?` | {WORD} isn’t a function or a word formulas know. |
| A field read (FX4) | `#NAME?` | Properties can’t be read in a formula yet. |
| `not-a-number` | `#VALUE!` | A value here isn’t a number. Link a node that holds one. |
| `list-as-value` | `#VALUE!` | A link here stands for its children. SUM(…) adds them up. |
| `wrong-type` | `#VALUE!` | A value here can’t be used this way, such as a date multiplied. |
| `not-a-block` | `#VALUE!` | A web or file link holds no value. |
| `trashed` | `#REF!` | A node this formula links to is in the Trash. Bring it back, or link another. |
| `cycle` | `#REF!` | This formula reads its own value, through the formulas it links. |
| `division-by-zero` | `#DIV/0!` | This formula divides by zero. |
| `out-of-range` | `#NUM!` | The result is too large to hold, or isn’t a number. |
| `lists-differ` | `#VALUE!` | SUMIF’s two lists differ in length. |

Other strings:

- Undo labels: "Make formula", "Make plain text".
- Pending: the cell shows `…`, with the accessible name "Calculating…".
- Link tooltip: "Value: {value}".
- Search's kind choice: "Formula".
- Settings, group **Numbers**:
  - row **Decimal mark**: "How numbers in your nodes and formulas are read and shown." Choices `1.5` and `1,5`.
  - row **Between a function’s values**, shown with a point mark only: "What you type between a function’s values: SUM(1, 2) or SUM(1; 2). Formulas are kept with ; in the files." Choices `,` and `;`.
- `docs/voice-and-words.md`'s Words gain **formula**: "A node whose text works out a value from numbers and other nodes, written with = first: Total =SUM(ABOVE)." In use: "Type = on an empty line to make a formula". Left out: expression, calculation, function (for the node).
- `docs/copy-audit.md` lists every string above.

**Numbers shown**: per question 1, grouped in threes by a narrow no-break space (`11 580`, `1 234 567,5`). Up to 15 significant digits, the workspace's decimal mark. A result joined to text with `&` stays ungrouped, as the spreadsheets write it. `formulaShown(value, options)` in `formula/shown.ts` gives `{ text, error?: { code, words } }`. A date shows as the Calendar writes it, booleans as `TRUE` and `FALSE`.

### 2.8 Settings

- **`WorkspaceSettings.numbers: { decimalMark: '.' | ','; separator: ';' | ',' } | null`.** It is null until an open records the Mac's, as `timeZone` is (`workspace-settings.ts`).
  - `hostNumbers()` reads `Intl.NumberFormat(app.getSystemLocale())`'s decimal part.
  - The separator follows the mark (`formulaOptionsFor`): `;` where the mark is `,`, and `,` where it is `.`.
  - It is kept in `.aleph/settings.json`, in the index's `workspace_settings` rows, and in the document's leaves, as every setting is.
  - `;` is always read, whatever the setting.
- **Settings › Workspace gains a Numbers group** built from `SettingsGroup` and `SettingsRow` (D92), each choice a `SegmentedControl`. The separator row sits in a `CollapsibleBody` and shows with a point mark only, since a comma mark leaves `;` as the one choice.
- **A change of mark rebuilds the keeper.** Number lines are then read by the new mark. Formulas need nothing, because the file keeps them in one form (question 2).

### 2.9 Undo, History, the trash, devices in step

- **Undo**: 2.5.
- **History** versions files. A formula is text in them, so nothing changes there.
- **The trash file** writes a formula row as any row, its label through `labelOf`.
- **The document between devices** reads a block's kind and text as it does every kind. Its reader and applier compute labels through `labelOf` (step 6). `document.test.ts`'s and `devices.test.ts`'s walks gain formula rows. Each device's keeper works out its own values from what it holds. Settings leaves travel as any setting does.

### 2.10 The phone

- **The phone shows formula rows and edits none** (the phone captures and edits nothing else, `docs/backlog.md`). A capture typed `=…` stays a plain row.
- **The Mac works out every value; the phone draws it** (your word, 2026-12-02, which replaces the round-5 answer that the phone evaluates). The phone reads a snapshot and edits nothing until M7, so a formula's value on the phone is the Mac's, as a search node's results are. An evaluator on the phone pays off only once the phone edits, and it is M7's to plan with the phone's store in hand.
- **A formula node in the snapshot carries its result** (`SnapshotFormula`, `SnapshotNode.formula?`, in `types/snapshot.ts`):
  - `name`, when it has one: `Rent` for `Rent =800`, its label through `labelOf`;
  - `value`, as the Mac shows it at rest (`formulaShown`'s text: grouped, in the workspace's marks), or
  - `error`, its `token` and its `words` (2.7).

  Its `kind` is `formula` and its `title` is its display text (`formulaShownText`), so the phone's search finds it by what you typed. `'formula'` joins `snapshotProblems`' `KINDS`, which also checks the field's shape. `SNAPSHOT_VERSION` stays 1: an older phone ignores the field and shows the title.
- **How it reaches the snapshot** (step 9): the thread's build names its formula nodes, as it names its search nodes; the main process answers each from the keeper; the thread's write puts `formula` on each node, with the search results. A formula still pending at the write gets no `formula`, and the phone shows its title until the next write. A midnight change set naming formulas, and a change of the numbers settings, write the snapshot again, as a search's midnight does (`snapshots.searchesChanged`).
- **What the phone shows**, then, is as current as the snapshot: a formula reading `TODAY` shows the Mac's last result, as the rest of the snapshot does.
- **`RowView` draws a formula row**: name, then value, or the error's token and words, with the same spacing words as the Mac. `Bullet.swift` draws the Mac's f(x) glyph, `FormulaGlyph` (since 2026-12-11, backlog #1561): the Fluent `math-formula-24-filled` path at `translate(2 2) scale(.5)` in the 16 pt box (its 2-unit strokes come to the field glyphs' 1 pt; since 2026-12-12, backlog #1573, it was the 20 regular at .6, strokes 0.6 pt), filled with the line glyphs' ink. It replaced an `=` of two strokes, as the Mac's bullet did.

### 2.11 The MCP, the API and search

- **`read_node`** gives a formula row's value next to its text.
- **The guide** (`connection-tools.ts`) gains one line: "A formula is a node whose text starts with =, as in Total =SUM(ABOVE). read_node gives its value; the file holds the formula alone."
- **The `block-kind` condition** takes `formula` (`KindFilter`, `KIND_FILTERS`). Search's Kind choice gains "Formula".
- **The MCP doesn't make formulas in FX2.** A text written to a formula row through `edit_node` is stored in the stored form by `updateBlock`.

### 2.12 The efficiency catalogue (`audit/gestures.spec.ts`)

New steps, on the day, after "paste a thousand rows":

1. **"type = on an empty line"**. Prepare: Enter, paste `12\n8\n23`, Enter.
2. **"type a formula"**: `SUM(ABOVE)`, 60 ms between keys.
3. **"leave a formula"**: Escape.
4. **"a number a formula reads, typed"**: ArrowUp to the `23` row, ⌘→, type `5`.
5. **"a formula over a thousand rows"**. Prepare: paste the numbers 1 to 1,000 as rows, Enter. Then type `=SUM(ABOVE)` and press Escape.
6. **"a number a formula over a thousand rows reads, typed"**.

Each gets its budget with `pnpm test:budgets --set`. The commit names each ceiling that moved: the opens' statements move by the keeper's first build.

### 2.13 Where the work runs, and who runs it

- **Steps 1 to 5 run beside EA15**, in `.claude/worktrees/fx2` on branch `fx2-formula-rows`, set up as `docs/testing.md` › Working in a worktree says. They touch `@aleph/shared`, the snapshot's format and the phone's drawing, which EA15 doesn't change.
- **Steps 6 to 13 wait for EA15 to ship.** They touch the writer's labels, the load's version, the document, the change sets and the session. The branch then merges `main` in, and the main session merges the branch into `main` at the end, as FX1's was.
- **Executors**:
  - Opus 5.5 where a step reaches the engine or the screen's pixels (6, 7, 9, 10: high effort; 1, 4, 5, 12: medium effort): these steps hold the walk tests and the cycle and ordering logic, where a slip passes review and fails on a device.
  - Sonnet, medium effort, for 2, 3, 8, 11 and 13: strings, the snapshot's field and its checks, settings, the MCP's line and the docs, which follow set patterns.

## 3. Ordered steps (one commit each)

Each commit message ends with the attribution line. Unit tests run through the guard (`pnpm test:guarded <files>` in `packages/desktop`; `pnpm exec vitest run <files>` in `packages/shared`).

**1. The kind and its text** (beside EA15; Opus 5.5, medium).
- Files:
  - `packages/shared/src/types/block.ts`: `'formula'` in `BlockKind`, `FORMULA_KIND`. `'formula'` in `BlockRole` goes with step 10 and in `KindFilter` with step 11 (as built, below).
  - `snapshot-format.ts`'s `KINDS` and `org-sync/snapshot.ts`'s `KINDS` take `formula`, the kind a node carries in the snapshot (2.10).
  - `formula/lex.ts`: drop the zero-width space inside strings.
  - `formula/parse.ts`: `splitFormula`'s name without zero-width spaces.
  - `formula/canonical.ts`: `canonicalFormula(typed, workspace)` also rewrites numbers to the point; `displayFormula(stored, workspace)` lexes with `FILE_FORMULA_OPTIONS` and writes the workspace's mark and separator, zero-width spaces removed.
  - `formula/stored.ts`: `formulaStoredText`, `formulaShownText`, `FILE_FORMULA_OPTIONS`, and the Org escape of 2.1 using `isPre`, `isPost` and `isSpace` from `org-code.ts`.
  - `formula/row-value.ts`: `rowValue`.
  - `row-text.ts`: `labelOf`, and `blockTitleText` through it.
  - `formula/index.ts`: export them.
- Tests: `stored.test.ts` (each heading of section 1's table escapes to a text Aleph's scanner, run with links counted as characters, finds no span in; parse trees equal before and after; strings keep their value), `canonical.test.ts` updated, `parse.test.ts` (a zero-width space in a string and in a name), `row-value.test.ts`, `row-text.test.ts` (`labelOf` for a named and an unnamed formula).
- Check: in `packages/shared`, `pnpm exec vitest run src` passes and `pnpm typecheck` is clean. Run the scratch Emacs check (`emacs -Q --batch`, as in section 1) on the escaped texts: no verbatim, no emphasis, every link read. `stored.test.ts` fails before the step.
- **As built, 2026-12-02** (a cloud session). Every check passed: shared's 566 tests, the typecheck of shared, desktop, org and api, and `snapshot-format.test.ts` with `snapshot.test.ts` through the guard. The Emacs check ran on Org 9.6.15: section 1's four texts and four more (`=1 **2** 3`, markers inside strings, two links joined) read as text with every link followed once escaped, and as verbatim, bold, italic or code without the escape. What differs from the list above:
  - **`BlockRole` and `KindFilter` wait for the code that reads them.** `defaultsFor` (`lib/decoration.ts`) switches over every role, and `KIND_LABELS` (`SearchClauseRow.tsx`) names every filter, so each would need a formula's decoration or Search's Formula choice now, before a formula row can be made. `'formula'` joins `BlockRole` in step 10, with `getBlockRole`, and `KindFilter` in step 11, with its label.
  - **`FILE_FORMULA_OPTIONS` lives in `canonical.ts`**, which `stored.ts` imports: `displayFormula` reads the file's form by it, and a constant in `stored.ts` would make the two import each other.
  - **The escape skips a marker inside a link.** Org reads a link before a span that would open inside its label, so such a span stays in the label; one opening before a link can still swallow it, and is escaped. `org-code.ts` exports `orgSpanAt`, Org's rule for one marker, which the escape runs for all six.
  - **The escapes come off outside links only** (`withoutEscapes`): a label keeps the zero-width spaces `escapeOrgLabel` puts in it, which the link needs to end where it should.
  - **`rowValue(content, mark, day?)`**: a calendar day's date comes from its caller, and a stamp that is a range reads as its start.

**2. Words and shown values** (beside EA15; Sonnet, medium).
- Files: `formula/words.ts` (2.7's table; the `{WORD}` from the tree's first `name` node; the field case when the tree holds a field read and no name), `formula/shown.ts` (`formulaShown`, grouping per question 1), and exports.
- Tests: `words.test.ts` (every `FormulaWhy` has words; no word list holds a banned word or an antithesis), `shown.test.ts` (`11580` gives `11 580` with a narrow no-break space, `1234567.5` with a comma mark gives `1 234 567,5`, dates, booleans, 15 digits).
- Check: shared's vitest and typecheck pass.

**3. The snapshot's formula field** (beside EA15; Sonnet, medium; revised 2026-12-02, 2.10).
- Files:
  - `types/snapshot.ts`: `SnapshotFormula` and `SnapshotNode.formula?`.
  - `snapshot-format.ts`: `'formula'` in `KINDS`, and the field's problems (`name` and `value` strings, `error` with a `token` and `words`, `value` and `error` never both).
  - `packages/shared/fixtures/snapshot.json` gains an invented household budget as the Mac would write it: Monthly `=SUM(CHILDREN)` showing `965` over Rent `=800`, Food `=120` and a row `45`; Yearly `=[[Monthly]]*12` showing `11 580`; two formulas linking each other, each showing `#REF!` with its words; an unnamed `=1/0` showing `#DIV/0!`.
- Tests: `snapshot-format.test.ts` (desktop, main project): the fixture has no problems, and a formula field of each wrong shape is named.
- Check: it passes through the guard; shared's typecheck is clean.

**4. The phone shows formulas** (beside EA15; Opus 5.5, medium; revised 2026-12-02, 2.10).
- Files: `Snapshot.swift` (the node's `formula`), `RowView.swift`, `Bullet.swift`, and `AlephTests/FormulaTests.swift`, which reads the fixture through `repoFile` and checks what each formula row shows, plus a node with no `formula` showing its title.
- Check: the simulator run of `docs/testing.md` › The phone reads `✔ Test run with N tests` with the new ones passing.
- Also check the fixture's budget page, launched with `-AlephFolder $SCRATCH/ws`. Screenshot both themes and measure the bullet's ink centre against the name's capitals within 0.75 pt.
- **Phone checks, 2026-12-09.** The fixture's Budget page on the iPhone 18 Pro simulator (3x, 1206 x 2622), built and launched as in `docs/testing.md`'s phone routine with `-AlephFolder` on a scratch copy of the fixture, `-AlephRoute` the Budget page and `-AlephOpenAll YES`, once with the simulator's appearance light and once dark. Ink is every pixel in the element's box that differs from the ground (sum of channel differences above 60 of 765). Each `=` bullet's ink is two 1 pt strokes whose pair spans 14 px (4.7 pt); the reference is the first glyph of the first line, a capital (M, R, F, Y, L, D) or the digit 4, whose ink is 41 px (13.7 pt) tall. Both themes gave the same figures, to the pixel:

  | Row | `=` or dot ink centre (pt from the top) | First glyph's ink centre | Bullet minus glyph |
  |---|---|---|---|
  | Monthly 965 | 194.33 | 194.50 | -0.17 pt |
  | Rent 800 | 232.67 | 232.83 | -0.17 pt |
  | Food 120 | 271.00 | 271.17 | -0.17 pt |
  | 45 (the row's own dot) | 309.33 | 309.50 | -0.17 pt |
  | Yearly 11 580 | 347.67 | 347.83 | -0.17 pt |
  | Loop A, #REF! | 386.00 | 386.17 | -0.17 pt |
  | Loop B, #REF! | 473.67 | 473.83 | -0.17 pt |
  | #DIV/0! (the D) | 561.33 | 561.50 | -0.17 pt |

  Every `=` sits 0.17 pt (half a device pixel) above its capitals' centre, and the dot beside it in the same list sits at the same offset, so the `=` and the dot agree to the pixel. All are inside 0.75 pt, so the Swift code is unchanged. The phone's tests have no pixel-reading pattern (no snapshot or ink test in `AlephTests`), so this check holds as the measure above and is not a test.

  Colour against the row ground, in OKLab distance (a colour under about 0.07 does not read): the error mark `#b4283c` on white 0.521 (light) and `#f2788a` on black 0.733 (dark); the shown value `#15161e` on white 0.797 and `#e8e9f2` on black 0.936; for the record the error's words (`Ink.muted`) 0.538 and 0.711 and the `=` bullet (`Ink.faint`) 0.353 and 0.541. The simulator's dark ground is black (#000000) as the app draws it, so the dark figures hold for that ground.

- **Phone check of the f(x) bullet, 2026-12-11 (backlog #1561).** The `=` figures above are the old glyph's. `FormulaGlyph.swift` holds the Mac's path with its arcs written as cubics (converted once by a script that checked the result against the SVG in Chromium: 4 of 19,035 pixels differ at 20x). The same Budget page, scratch copy, 3x, built and launched as above, light and dark, ink as above. Both themes gave the same figures, to the pixel. The bullet's ink is 30 x 32 px (10.0 x 10.7 pt); the reference is the first glyph's ink, 41 px tall (42 for the Y of Yearly, which touches the e).

  | Row | f(x) or dot ink centre (pt from the top) | First glyph's ink centre | Bullet minus glyph |
  |---|---|---|---|
  | Monthly 965 | 194.17 | 194.33 | -0.17 pt |
  | Rent 800 | 232.50 | 232.67 | -0.17 pt |
  | Food 120 | 270.83 | 271.00 | -0.17 pt |
  | 45 (the row's own dot) | 309.17 | 309.33 | -0.17 pt |
  | Yearly 11 580 | 347.50 | 347.83 | -0.33 pt |
  | Loop A, #REF! | 385.83 | 386.00 | -0.17 pt |
  | Loop B, #REF! | 473.50 | 473.67 | -0.17 pt |
  | #DIV/0! (the D) | 561.17 | 561.33 | -0.17 pt |

  Every f(x) sits within 0.33 pt of its capitals' centre and level with the dot beside it (-0.17 pt), inside 0.75 pt. On a closed row the halo's disc is 16 pt across (radius 8 pt); the glyph's farthest ink from the disc's centre is 6.84 pt (Monthly) and 7.07 pt (Rent), measured with the faint antialiased edge counted as ink, against 6.73 pt on the Mac. `FormulaTests.swift` holds the box (ink inside 2 to 14 pt of the 16 pt box, at three sizes); the centring is the measure above and not a test, as before.

**5. The gesture's rule** (beside EA15; Opus 5.5, medium).
- Files: `types/outline-edit.ts` (`TextOp.rowKind`) and `outline-edits.ts` (`formulaEdit`, `unformulaEdit`, `applyText` setting `block.kind` in the lists it lands in, `splitEdit` and `mergeEdit` for formula rows per 2.5).
- Tests: `outline-edits.test.ts` covers each rule's nulls and refusals.
- Check: shared's vitest passes.

*EA15 ships. The branch merges `main` in, and the worktree is rebuilt (`worktree-deps.sh`).*

**6. Labels, the load's version, copies** (Opus 5.5, high).
- Changes:
  - Route the 14 `codeTitle(` call sites through `labelOf`.
  - `deepCopySubtree` keeps `formula`.
  - Raise `LOAD_VERSION` and record its line in `load-version.test.ts`.
  - The corpus (`org-sync/corpus/workspace/`) gains a formula row `Rent =800` with `:KIND: formula`, a formula with an `IF` over a link, and a link line to Rent elsewhere.
  - The walks gain formula rows: `org-writer.test.ts`, `kept-index.test.ts`, `reload.test.ts` (a formula heading typed outside Aleph), `document/document.test.ts`, `devices.test.ts`.
- Check: those files and `load-version.test.ts` pass through the guard. `load-version.test.ts` fails before the raise. Every file of the writer's walk equals a full render with formula rows in it.

**7. The gesture end to end** (Opus 5.5, high).
- Changes:
  - `services/outline-edit.ts`'s `applyText` with `rowKind`.
  - `services/blocks.ts`'s `updateBlock` storing a formula's text in the stored form.
  - `useBlockEditor.ts`: the `=` trigger next to `?`, Backspace on `=` alone, menus and keys per 2.5, paste as one line.
  - `lib/trigger-query.ts`: the `formula` flag.
  - `outside-text.ts`'s agreement for formula rows.
  - `OutlineItem.tsx`: `onFormulaPrefix` through `editAtKey`, with the main process's way when the rule returns null.
  - `src/services/outline-edit.ts`'s `commandOf` and `history-store.ts`'s `replayOps`.
- Tests: `outline-edit.test.ts`'s random walk gains both gestures and holds the window's landing to the main process's read; `trigger-query.test.ts`; `outside-text.test.ts`; `history/*.test.ts` for replay.
- Check: they pass. The walk fails before the step.

**8. The numbers settings** (Sonnet, medium).
- Files: `types/workspace.ts` (`numbers`), `workspace-settings.ts` (`hostNumbers`, recorded at an open that finds none), `ipc/index.ts` (the patch), and `WorkspaceSettingsSection.tsx` (the Numbers group).
- Tests: `workspace-leaves.test.ts`, `settings-layout.test.ts`, and `workspace-settings` tests (the record at a first open, a comma region giving `,` and `;`).
- Check: they pass. Screenshot Settings at 520 px wide in both themes.

**9. The world, the keeper and the values' way to the windows** (Opus 5.5, high).
- Files:
  - `services/formula-world.ts` and `services/formula-kept.ts`.
  - `workspace-session.ts`: the drain, midnight, the settings change, `all`, a take's end, the first build after open.
  - `search-runs.ts`: the long list's read.
  - `types/change-set.ts`: `formulas`, the global `'formulas'`.
  - `RowFacts.formula`, filled where `completeRows` fills facts.
  - The IPC channel `read_formula_values` through `handleFromApp`, the preload, and `local-data-service.ts`.
  - `org-sync/snapshot.ts` and `snapshot-builds.ts`: the build names its formula nodes; the write takes each one's `SnapshotFormula` from the keeper (2.10); the midnight and the numbers settings write it again.
  - `services/formula-perf.test.ts`, added to `test:perf`.
- Tests:
  - `formula-kept.test.ts`: after each write of a random walk (number rows, formulas reading links, `CHILDREN`, `ABOVE` and search nodes, clones, moves, trash and restore, text edits, a cycle made and broken), every kept value equals a keeper built from scratch. A formula never sums itself. `TODAY` changes at midnight. A change set naming nothing a formula reads runs no statement. It fails before the step.
  - `formula-world.test.ts`.
  - `change-sets.test.ts` (`formulas` named).
  - `row-facts.test.ts` (the fact equals the read).
  - `statement-scans.test.ts` (an open with formulas reads no large table whole).
  - `snapshot.test.ts` (each formula node's `formula` equals the keeper's value through `formulaShown`, with its name; a pending formula writes none; a value changed at midnight reaches the snapshot).
- Check: they pass. `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf` prints the targets of 2.4 at 1,000, 100,000 and 1,000,000 rows, each under its line.
- **As built, 2026-12-09** (the view-options session's executor). The unit tests named above pass through the guard, with the tests of every module the step touched; the typecheck of shared and desktop is clean. What differs from the list above:
  - **2.4's columns are revised: they hold no id strings** (decided 2026-12-09, a second commit of the step). The first build's columns kept each row's block id as a string and a map from each row to its lists: measured, 122 bytes a row at 100,000 blocks and 113 bytes a row, 107.5 MB, at 1,000,000, against 64 bytes and section 5's stop of 100 MB. Aleph's target is a million rows with every gesture a quarter second or less, and a cost that grows with the workspace is fixed now, so the keeper meets the memory target. Each kept list (`services/formula-columns.ts`) now holds, a row: its identity (its placement's rowid, or its block's for a search node's results), its cell's kind and number, a 32-bit hash of its block's id (`rowHash`, FNV-1a), and its place in the rows sorted by that hash: 25 bytes. Only a formula row keeps its id, and only a row whose cell is no number its value. A change set's id finds the rows that may be its own by a binary search on its hash, with no statement; the read that fetches their cells (`readCells` with the placements' rowids) confirms each by its identity, and a long list's placement confirms the rows it takes out by their placements (`readPlacementsByRowid`), so two ids sharing a hash never give a row the other's value. A long list's placed rows merge into the hash order in one walk, with no sort of the rows kept. The search thread sends the columns as typed arrays, hashed and ordered there. The evaluator names a number row by its index in its list: FX1's `FormulaWorld` takes a `FormulaRow` (`string | number`) for a row, the one change to its door. `formula-kept.test.ts` holds it with a walk whose ids share three hashes, which fails with the cells' confirmation taken out, and a case of two ids sharing one, which fails with either confirmation taken out.
  - **The perf run meets every line of 2.4** (on the Mac, no measuring lock):

    | | 100,000 blocks | 1,000,000 blocks | Target |
    |---|---|---|---|
    | A write naming nothing a formula reads | 0 statements, 0.011 ms | 0 statements, 0.008 ms | 0, 0.1 ms |
    | A digit in a SUM over 1,000 rows | 1 statement, 0.17 ms | 1 statement, 0.11 ms | 3, 2 ms |
    | A digit in a SUM over the long list | 9.6 ms (99,000 rows) | 119.6 ms (999,000 rows) | 16 ms; 150 ms |
    | The first build's longest hold of the main process | 4.6 ms | 2.2 ms | 16 ms but the long SUM's evaluation |
    | The keeper's heap | 28 bytes a row, 2.7 MB | 24 bytes a row, 23.1 MB | 64 bytes; 100 MB |

    The statement counts are equal at both sizes.
  - **A search node's results and a long list's thread read land later.** Their values reach the windows in a change set of their own (`sendFormulas`), after the change set that named them; a formula reading one shows its last value or pending meanwhile. A search node the kept searches name later is read again at the change set that named it, its query run whole where no re-test keeps it (`searchResultIds`). A late landing writes no snapshot: the next save, midnight or a numbers change does.
  - **The change sets name formula rows by a raw kind of their own**, `formula`, from the temporary triggers of `change-sets.ts` (a row made a formula or unmade, a formula's text written, trashed or restored), carried as `ChangeSetBody.formulaRows` and dropped in the drain before the windows hear. The writer's triggers and the schema are unchanged.
  - **The cells' kinds live in `services/formula-cells.ts`**, which the columns and the world both read. **`RowFacts` moved to `types/row-facts.ts`**, and the renderer's call to `src/lib/formula-ipc.ts` beside `ipc.ts`, whose `invoke` it imports: `types/block.ts`, `lib/ipc.ts` and `local-data-service.ts` are at their size ceilings.
  - **The keeper's list lengths are a constructor option** (`limits`), so the walk's second run takes the long paths with short lists.
  - **The numbers settings reach the keeper from three places**: a write from the window (`keepSettingsIn`), the file check, and another computer's small take. A large take rebuilds it with the other kept lists.
  - **Left for later**, each outside this step: an open formula editor keeps its old text until it mounts again after a decimal mark change (the renderer's, step 10); the two Numbers rows are not yet in `lib/settings-catalog.ts`, so Cmd+K offers neither (a choice action each, with its handler in `App.tsx`); template copies don't follow a kind change to formula, rows made under a formula are not made at the key, and undo names formula steps by internal ids (steps 7 and 10). The step's walks met neither of the gesture walk's two findings outside formulas.

**10. The row on screen** (Opus 5.5, high).
- Files:
  - `lib/block-role.ts`, `lib/bullet-glyph.ts`, `BulletShape.tsx` (the glyph);
  - `FormulaRest.tsx`;
  - `OutlineItem.tsx` (rest and editing, the faint result, pills' values);
  - `lib/formula-values.ts` and `hooks/useFormulaValue.ts`;
  - `lib/land-changes.ts` (the `formulas` topic and the global), registered with `useShownCheck`;
  - the pill's tooltip;
  - the page title;
  - search's Kind choice;
  - CSS in `outliner.css` with the tokens of 2.6;
  - `docs/design-system.md` D144.
- Tests: `block-role.test.ts`, `bullet-glyph.test.ts`, `land-changes.test.ts`, and the new `e2e/formula-rows.spec.ts`:
  - `=` on an empty line gives `data-glyph="formula"` and the text `=`;
  - three rows `12.40`, `8.15`, `23.00` and `=SUM(ABOVE)` give `43.55` at rest;
  - a click shows `=SUM(ABOVE)` and `→ 43.55`;
  - `23.00` becoming `24.00` gives `44.55`;
  - Backspace twice gives a plain empty line, and undo brings the formula back;
  - `Rent =800` shows "Rent" and "800";
  - `=1/0` shows `#DIV/0!` and its words;
  - two formulas linking each other show `#REF!`;
  - an @ link to a number row works;
  - a relaunch keeps the values;
  - a comma decimal mark reads `12,40`;
  - the bullet's and the value's ink within 0.75 px of the name's capitals (`e2e/ink.ts`), in both themes.
- Check: the spec and `e2e/open-editors.spec.ts` pass against a scratch build, `--workers=1`.

- **As built, 2026-12-09** (an Opus 5.5 executor). The unit tests named above pass through the guard, with the tests of every module the step touched, and shared's `row-shown.test.ts`; the typecheck of shared and desktop is clean. `e2e/formula-rows.spec.ts` (7 tests) and `e2e/open-editors.spec.ts` pass against a scratch build, `--workers=1`, with the specs nearest the changed code (bullets, row layout, pills, selection, settings). The row's states and their motion, as built:

  | State | What shows | Motion |
  |---|---|---|
  | `=` typed on an empty line | the bullet's glyph, dot to `=` (`data-glyph="formula"`) | at once |
  | `=` alone erased | the dot again | at once |
  | At rest, named | the name, `--space-3`, the value with tabular figures | at once |
  | At rest, unnamed | the value alone | at once |
  | At rest, pending | `…` in `--ink-faint`, its accessible name "Calculating…" | at once |
  | At rest, an error | its token in `--danger`, `--space-2`, its words in `--ink-muted` | at once |
  | Rest to editing (a click on the rest view, the caret arriving by an arrow) | the formula's text, the caret at its end, `→ value` faint after it | at once: the first frame after the press, measured 7.5 to 16 ms |
  | Editing to rest (focus leaves) | the rest view | at once: the first frame, 7.5 to 11.7 ms |
  | A value worked out again; pending to value; value to error and back | the value's text | at once, no tween |
  | The faint result and each link's value while editing | `→ value`, the value after each pill | at once; a link's value at the caret's arrival and 300 ms after the typing pauses; `→ …` while the text doesn't parse |
  | A change of decimal mark | the values, the results, and an open formula's text, in the new marks with the caret kept | at once |
  | Undo or redo of `=` or of its erasing | the row, under the step "Make formula" or "Make plain text" | D44's wash |

  What differs from the list above:
  - **The rest view and the editor are one row.** The editable stays mounted at rest, hidden (1 px, no opacity, no pointer events) and focusable, so the caret, Tab and the arrows reach it as any row's; `FormulaRest` shows in its place while the row's editor is out of focus. No second editor was needed.
  - **A value reaches its cells through `RowFacts` first, then the store.** `useFormulaValue` holds the row's `facts.formula` and hears `formula:<id>` and the global `formulas` from then on; a pending fact asks `read_formula_values` at once, every cell of a turn in one call. A change set naming formulas also reads those rows again in the lists on screen that hold them, and the global reads every list on screen, so a row mounted later starts from a fresh fact. That is one row read a list for each landing of a value, beside 2.4's one call.
  - **The snapshot and the window show a formula through one function**, `formulaRowShown` in `@aleph/shared` (`formula/row-shown.ts`): its name as plain text, its value or its error's token and words in the shown marks.
  - **The press on a rest view is the canvas's own.** The canvas's marquee hit-test takes `.formula-rest` as a row's content, so a press on it starts no selection.
  - **The editor's first paint shows the formula in the workspace's marks**, as the editor's later text does; it showed the stored form until the first edit.
  - **Cmd+K offers the Numbers choices** from `lib/settings-catalog.ts`: "Decimal mark: Point (1.5)", "Decimal mark: Comma (1,5)", "Between a function’s values: Comma, as in SUM(1, 2)", "Between a function’s values: Semicolon, as in SUM(1; 2)". Their handler is in `hooks/useSettingsActions.ts`, where every setting's action is built; the separator's show with a point mark only, as its row does. Settings › Workspace reads its labels and choices from the same catalogue.
  - **`e2e/workspace-settings.spec.ts` expects the `numbers` an open records** (step 8), beside the time zone.
  - **Template copies don't follow a kind change to formula.** 2.5 and 2.9 don't make them, and `followKindChange` follows code and search only. A copy that followed would work out its own value over its own neighbours (`ABOVE`, its children), a behaviour for the user to choose, so it is left for a follow-up the main session files.
  - **Left for later**, inside step 10's list: the link tooltip "Value: {value}" (no link pill has a hover tooltip today, and `read_formula_values` answers every node, so the pill can't yet tell a formula's target from a number row's); the page title's rest view and faint result (a hoisted formula's title shows its text, at rest as while editing, with no name and value and no `→ value`); and search's Kind choice, which goes with step 11 as step 1's note says.
  - **A hoisted formula's title edits as its row does** (fixed 2026-12-09, after the step). `useTitleEditor` showed the stored form and saved what was typed as it stood, so with a comma mark a title edited to `=12.4*0.5+0,25` reached the file in that broken form. It now takes the row editor's pieces: it paints `shownFormula` of the text, saves `keptFormula` of what is typed (the main process's `storedFormulaText` then finds the stored form), gives `useOutsideText` the same `shown` and `kept`, and follows a change of mark with the caret kept through `useShownAtTheMarks`, now exported from `hooks/useFormulaRow.ts` for both editors. As in the row, `#` types as a character (`findTriggerQuery`'s `formula` flag), no code span is repaired, and the emphasis keys and Cmd+E ring. Held by `hooks/useTitleEditor.formula.test.tsx` (four of its six cases fail before the fix) and by `e2e/formula-rows.spec.ts`'s case for a page title in a comma workspace, which fails before the fix.
  - **Measured from the pixels, both themes**: the bullet 0.50 px off the name's capitals, the value 0.25 px, an unnamed formula's bullet 0.50 px off its error's token, the error's words 0.00 px off it. Against the ground: the token 0.512 to 0.520 OKLab, its words 0.480 to 0.540, the value 0.708 to 0.800, the faint result 0.310 to 0.353. Settings › Numbers at 520 px: each choice's digits 0.63 px off their segment's centre in both themes; the separator's `,` and `;` sit on the text's baseline, as punctuation does.

**11. The MCP and search** (Sonnet, medium).
- Files: `services/connection-tools.ts` (the guide's line, `read_node`'s value, `block-kind` formula), `services/search.ts`, and `@aleph/shared`'s `keptByRetest` if the clause needs it.
- Tests: `connection-tools.test.ts`, `search-kept.test.ts`'s queries gain `block-kind formula`.
- Check: they pass.

**12. The catalogue and the budgets** (Opus 5.5, medium; under the measuring lock, on the Mac).
- Changes: 2.12's steps in `audit/gestures.spec.ts`, `pnpm test:budgets --set` on a scratch build with the model set aside, and a section "Formulas (FX2)" in `docs/efficiency-audit.md` with 2.4's targets and step 9's measurements.
- Check: `pnpm test:budgets --read` exits 0.
- **As built, 2026-12-09** (an Opus 5.5 executor). The six steps are in the catalogue, measured on both budget workspaces under the measuring lock, with every answer under 9 ms and every main-process hold under 50 ms (`docs/efficiency-audit.md`, Formulas (FX2), measured). What differs from the list above:
  - **The ceilings came from `--set --only`, which the step added to `pnpm test:budgets`.** A whole `--set` would have raised the ceilings of about 45 gestures FX2 doesn't touch, past their ceilings since before FX2 (the run of 2026-12-04 failed 35 checks). The decision of 2026-12-09: FX2 raises no ceiling, and those rises are regressions to investigate. `--only <gesture>`, a flag for each, since a gesture's name can hold a comma, writes the gestures it names from the two runs and leaves every other entry, the runs they came from and the memory line byte for byte (`budgetsOnly` in `audit/budget-check.ts`, held by `test-support/audit-budgets.test.ts`). It refuses a name neither run measured. The eleven formula entries (the six gestures and the five later steps of those that saved; "leave a formula" saves nothing) are the file's only change. No count differs between the sizes by more than its slack, so none carries a reason.
  - **Check not met:** `--read` exits 1 for 57 failures past older ceilings. Two are FX2's: the first open writes `.aleph/settings.json` once, recording the numbers setting the budget workspaces lack (step 8). Six are the new steps' rows: about 1,005 rows on the busiest day, written again by the phone capture, the tag's delete and its undo. The rest are listed and checked in the ledger's section, and filed for investigation.
  - **The set-up differs from 2.12's keys where those fail.** Esc leaves no caret, so the number row is reached by a click. A key pressed before a paste lands goes first, so the set-up waits for the caret's row to read the pasted text. A paste of 1,000 rows leaves no caret and its last row off screen, so the day is scrolled to its end. The fifth step's row is made by Enter in the first formula. `Session.quiet()` (`audit/harness.ts`) lets a set-up's pastes finish their saves before the gesture is measured.

**13. Ship** (Sonnet, medium).
- Docs:
  - `docs/engine.md` gains "## Formulas": the keeper, the world, `labelOf`, the stored form, and its rules and tests (`formula-kept.test.ts`; a new thing a formula reads joins the world and the keeper's take).
  - `docs/spec.md` §6.8 is rewritten for formula rows as built.
  - `docs/formats/snapshot-and-captures.md` gains the node's `formula` field.
  - `docs/voice-and-words.md` and `docs/copy-audit.md` gain their entries.
  - `docs/roadmap.md` marks FX2 `(✅ shipped <date>)` and moves its write-up to `docs/archive/roadmap-shipped.md`.
  - This plan gains "As built".
- Release: root `package.json` 0.1.67, a local tag `v0.1.67`.
- Backlog: right after the commit, the main session ticks FX2's item with `pnpm backlog`, files the follow-up of 2.5, and rebuilds the user's Aleph.

- **As built, 2026-12-09** (a Sonnet 5.5 executor). The docs in the list above are written: `docs/engine.md`'s "Formulas", `docs/spec.md` §6.8 (rewritten for formula rows as built; Draft 18's tree-as-AST design is gone from it), the snapshot format's `formula` field, `docs/voice-and-words.md`'s new word and `docs/copy-audit.md`'s entries, the roadmap's mark and the archive's write-up. The version is **0.1.71** with the local tag `v0.1.71`, since the stage count under phase 1 was 70 at FX2 (the plan's 0.1.67 predates CH0 to CH4's stages). The copy pass (the `ux-writing` skill and the guide) changed four strings, each with its words in the plan's 2.7 updated: `not-a-number` gained "Link a node that holds one."; `wrong-type` lost "a kind this can’t take" for "can’t be used this way" ("kind" is a code word); `trashed` gained "Bring it back, or link another."; the undo label "Make plain line" became "Make plain text" ("line" is the guide's word for typing instructions alone); and the Decimal mark row's helper says "nodes" where it said "lines".
  - **The summary.** FX2 built formula rows end to end: the kind and its stored text (step 1), the words and shown values (2), the snapshot's field and the phone's drawing (3, 4), the gesture's rule (5), labels through `labelOf`, `LOAD_VERSION` 37 and the walks (6), the gesture in the main process and the window with its undo (7), the numbers settings (8), the world, the keeper and the values' way to the windows (9), the row on screen (10), the MCP and search (11), and the catalogue and budgets (12). Every line of 2.4's efficiency table is met, and no ceiling rose.
  - **Left for later** (the main session files each):
    - the link tooltip "Value: {value}" needs a pill that knows its target's kind (no link pill has a hover tooltip today, and `read_formula_values` answers every node);
    - a hoisted formula's title shows its text at rest as while editing, with no name and value and no `→ value`: its rest view is for later;
    - template copies following a kind change to formula (`followKindChange` follows code and search only; a copy that followed would work out its own value over its own neighbours, a behaviour for the user to choose);
    - formulas back in `outline-edit.test.ts`'s gesture walk, which needs a re-tuned seed (none of 32 seeds held its counts with the formula steps in) and is the test audit's call;
    - the settings label baseline for `,` and `;` at 520 px (their ink sits on the text's baseline, as punctuation does, and the check's baseline for it is not set);
    - `?` and ``` through `rowKind` at the key (2.5's filed follow-up).

## 4. Verification

- **Tests written with the change** (each fails before its step): `stored.test.ts`, `words.test.ts`, `shown.test.ts`, `snapshot-format.test.ts`'s formula cases, `FormulaTests.swift`, `outline-edits.test.ts`'s new cases, `outline-edit.test.ts`'s walk, `load-version.test.ts`, `formula-kept.test.ts`, `formula-world.test.ts`, `e2e/formula-rows.spec.ts`. The guarantee walks gain the kind: `org-writer`, `kept-index`, `reload`, `document`, `devices`, `change-sets`, `row-facts`, `statement-scans`, `search-kept`, `snapshot`.
- **Commands, the project's way, with their expected result.**
  - `packages/shared`: `pnpm exec vitest run src` passes (261 formula tests today, plus the new ones); `pnpm typecheck` is clean.
  - `packages/desktop`: `pnpm test:guarded <each step's files>` passes; `pnpm typecheck` is clean.
  - E2E: build to the scratchpad per `docs/testing.md` › The user's Aleph, then `env -u ELECTRON_RUN_AS_NODE E2E_APP=… node_modules/.bin/playwright test e2e/formula-rows.spec.ts e2e/open-editors.spec.ts --workers=1`: all pass (about 1 min for the build, under 1 min for the specs).
  - Phone: the `xcodebuild … test` of `docs/testing.md` › The phone: `✔ Test run with N tests`, all passing (1 to 2 min).
  - Perf: `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf`: every line of 2.4 under its target.
  - Budgets: `pnpm test:budgets --read` exits 0 after step 12's `--set`.
  - **Full unit suite** (`pnpm test:guarded --full`, about 15 min): once, at the stage's end, after the main session asks you.

## 5. Risks and stop conditions

Stop and report, with what was seen, when:

- Either question in section 6 is unanswered at step 1.
- The Emacs check finds verbatim or emphasis in an escaped formula, or a link it can't read.
- The pill's rest and edit switch can't take a keyboard arrival into a formula row without a second editor (rule 10).
- Handing the keeper's values to the snapshot's write holds the main process past 16 ms at 100,000 blocks.
- A walk test (writer, document, devices, reload, kept index) fails with formula rows, and the cause sits outside this plan's changes.
- `LOAD_VERSION`'s number is taken by EA15 work in flight: take the next one, and stop only if the corpus's digest then disagrees.
- A target of 2.4 is missed by more than half, or the keeper's heap passes 100 MB with a million rows read.
- A budget's ceiling rises for a gesture FX2 doesn't touch.
- A full unit suite is due: stop and report; the main session asks you first.
- Any step would need a migration, a change to the writer's triggers, or a `SNAPSHOT_VERSION` raise: the plan has none.

## 6. Open questions (decide first)

**Answered 2026-12-02.** Question 1: grouped. Question 2: a point in the file, always, which reverses the answer of 2026-12-01 for formulas only. The steps stand as written.

Two questions, both about what you see. The steps are written for the recommendations. If you pick the other option, the main session rewrites the named parts of steps 1 and 2 before work starts.

### Question 1: should a formula's result group its thousands?

**What's being decided, and why now.** How a long number looks where a formula shows its result. Step 2 writes the function that draws every result, on the Mac and on the iPhone.

**What you see today.** No formulas exist yet. Number lines show exactly as you typed them, and FX2 doesn't change that.

**A scenario.** An invented budget page: Monthly `=SUM(CHILDREN)` over Rent 800, Food 120 and 45 shows 965. Below it, Yearly `=[[Monthly]]*12`.

| | Option A: grouped | Option B: plain |
|---|---|---|
| Yearly shows | `Yearly  11 580` | `Yearly  11580` |
| A house price `=[[Deposit]]*10` | `1 234 567,5` | `1234567,5` |
| For you | Large numbers read at a glance. The thin space can't be mistaken for either decimal mark. A result copied into a line reads back as the same number. | Matches what you typed in your lines, and the spreadsheets' plain format. Long numbers are harder to read. |
| To build | About an hour. | About an hour. |
| What can break | Nothing new. A result joined to text with `&` stays plain either way, as the spreadsheets do. | Nothing new. |

**Recommendation: A, grouped.** A total is the number you look at the most, and grouping is what makes a long one readable.

**From scratch.** Both options are a from-scratch design. A number format chosen per formula, as spreadsheet cells have, comes later. Either option leads there.

### Question 2: in the file, does a formula write its decimals with the workspace's mark, or always with a point?

**What's being decided, and why now.** This reverses part of your answer of 2026-12-01 for formulas only. That answer said the file writes numbers in the workspace's decimal mark. Lines that hold numbers stay as you decided in both options. Step 1 writes the form the file keeps.

**What you see.** Inside Aleph, the two options look the same: you type and read `0,23` in a comma workspace. They differ in Emacs, and when the decimal mark changes.

**A scenario.** An invented workspace in Portugal, with a comma as the decimal mark. A formula `Tax =[[Price]]*0,23`.

| | Option A: the workspace's mark in the file (your earlier answer) | Option B: a point in the file, always |
|---|---|---|
| Emacs shows | `Tax =[[…][Price]]*0,23` | `Tax =[[…][Price]]*0.23` |
| You switch Settings to a point | Every formula holding a decimal stops working, unless Aleph rewrites them all at the switch. That is one large write over every file with a formula, one undo step and one History version. | Nothing to rewrite. Formulas keep working, and show `0.23` in Aleph from then on. |
| A second Mac types a formula while the switch is still syncing | That formula holds the old mark and breaks once the switch arrives. | Nothing breaks. |
| Number lines such as `12,40` | Read by the mark; a switch changes which lines count as numbers. | The same. |
| To build | About half a day more: the rewrite at a switch, its undo, its large-write path and its tests. | About an hour: the stored form converts the mark. |
| New ways it can break | The rewrite, and the window while it syncs. Caught by new walk tests. | None. |

**Recommendation: B, a point in the file.** The decisive reason: a formula keeps working whatever the setting and whatever device typed it. Emacs showing `0.23` in a comma workspace is the one cost.

**From scratch.** B is how every spreadsheet stores formulas. A LibreOffice file keeps `0.23` and `;` whatever your region, and shows them in your region's marks. Option A plus its rewrite is the patch.
