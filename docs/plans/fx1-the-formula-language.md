# FX1: the formula language

Planned 2026-12-01, from the decisions in
[`programmability.md`](./programmability.md) and the roadmap's FX. FX1 is
the language alone: types, a parser, an evaluator, the essentials' sixteen
functions, the errors, and numbers read by a decimal mark, all in
`@aleph/shared`, held by tests against LibreOffice. It touches nothing
EA15 changes, so it runs beside EA15 in its own worktree. **Section 9's
five questions were answered 2026-12-01: every lean, at your word ("do
it").** Examples are invented.

## 0. What FX1 is, and isn't

- **Is**: the shared types (rule §3), the parser, the evaluator, the
  functions, the number reader, the read set FX2 recalculates by, and the
  oracle that holds them to LibreOffice.
- **Isn't**: anything you see, the file, the index, IPC, Settings, the
  phone. No `LOAD_VERSION`, no migration, no gesture, no budget, no e2e
  spec. FX2 puts the language in rows and lists the states and motion of
  what you see.

## 1. Read and measured (2026-12-01, in the cloud)

- **`@aleph/shared`** keeps its types in `src/types/`, exported from
  `src/index.ts`, its code flat in `src/`, and runs its own vitest
  (`src/**/*.test.ts`).
- **A row holding a number** is classified by FD3's rule
  (`content-kind.ts`, `/^[0-9.,+-]*$/` with a digit), loose on purpose for
  search: `1-2` and `1.2.3` count. The evaluator reads numbers by a strict
  rule of its own (section 5); `blocks.type` stays FX3's prefilter.
- **A field link in brackets** (`[[[id:…][Amount]]]`): `link-spans.ts`
  skips the first `[` and finds the link, as Org's syntax does.
- **LibreOffice 24.2.7, headless, is installed in the cloud container.** A
  flat ODS (`.fods`) holding formulas and no cached values, converted to
  `.fods` again with `soffice --headless --convert-to fods`, comes back
  with each cell's computed type and value, and an error's text:

  | Formula | LibreOffice |
  |---|---|
  | `=SUM(1;2;3)` | 6 |
  | `=-2^2` | 4 (unary minus binds tighter than `^`) |
  | `=0.1+0.2=0.3` | TRUE (equality with a tolerance) |
  | `=SUM("3";1)` | `#VALUE!` (Excel gives 4) |
  | `=ROUND(2.5;0)&"\|"&ROUND(-2.5;0)` | `3\|-3` (half away from zero) |
  | `=AVERAGE("x")` | `#VALUE!` |
  | `=COUNTIF({1;5;10;20};">5")` | 2 |
  | `=1/0` | `#DIV/0!` |
  | `=IF(1>2;"a")` | FALSE |
  | `="a"<1` | FALSE (text sorts after numbers) |

## 2. The types (`packages/shared/src/types/formula.ts`)

- **`FormulaValue`**: a number; text; a boolean; a date (a day, and
  minutes when it has a time); an error; empty. A list is never a value:
  it exists only as an argument. A formula whose result would be one
  (`=CHILDREN`) is `#VALUE!`.
- **`FormulaError`**: its code, the spreadsheets' token (`#DIV/0!`,
  `#VALUE!`, `#NAME?`, `#REF!`, `#ERROR!` for a formula that doesn't
  parse, as Google Sheets has it), and a reason, `FormulaWhy`
  (`not-a-number`, `list-as-value`, `unknown-name`, `trashed`, `cycle`,
  `parse`, `division-by-zero`, `lists-differ`), from which FX2 writes the
  words you read in place.
- **`FormulaNode`**, the tree: a number, text, a boolean; a link (its id
  and label); a field read (`of`, a node or `THIS`, and the field's link);
  a positional word (`THIS`, `CHILDREN`, `ABOVE`); a call (a name and its
  arguments); a unary, binary or percent operation. Every node keeps its
  offsets in the text, for FX3's picker and the editor.
- **`ParsedFormula`**: the name (the text before the first `=`, or none),
  the body or the parse error with its offset, and the ids it links.
- **`FormulaWorld`**, the evaluator's one door to blocks, which FX2
  implements over the index and the phone over its store:

  ```ts
  interface FormulaWorld {
    readonly self: string                               // the node the formula belongs to
    value(node: string): FormulaValue                   // what a link to it yields as a value
    rows(node: string): readonly string[] | null        // its rows, a search's results, a tag's blocks
    above(node: string): readonly string[]              // the rows before it, in its first place
    field(node: string, field: string): FormulaValue    // FX4's; FX1's tests use a map
    readonly today: string                              // a day, in the workspace's zone
  }
  ```

  A node that is a formula answers `value` with its result, which FX2
  computes in dependency order; a cycle or a node in the Trash answers
  with its error, and the evaluator carries it.
- **`FormulaReads`**, what one evaluation read: the nodes whose value, the
  nodes whose rows, `ABOVE`, the fields, and the clock. FX2 recalculates a
  formula when a write's change set touches any of them.
- **`FormulaOptions`**: the decimal mark (`.` or `,`) and the argument
  separator (`;`, or `,` where the mark is `.`). `;` is always read.

## 3. The syntax

Lowest precedence first, as LibreOffice parses it (the oracle holds the
order and each operator's associativity):

1. `=` `<>` `<` `>` `<=` `>=`
2. `&`
3. `+` `-`
4. `*` `/`
5. `^`
6. `%`, after a value (question 3)
7. `-` and `+` before a value
8. a number; `"text"` (`""` for a quote); `TRUE`, `FALSE`; a link; a
   field read; a positional word; a call; `( … )`.

- **Numbers in a formula**: digits, the decimal mark and digits, an
  exponent (`1E3`). No grouping, which would read as a separator.
- **Names** of functions and words are read in any case. `canonical(text)`
  gives the text the file keeps: names in capitals, `;` between
  arguments.
- **A link** is Org's `[[id:…][label]]`, read with the label escapes of
  `org-label.ts`. A web or file link is `#VALUE!`.
- **A field read**: `link[field link]`, `CHILDREN[field link]`,
  `ABOVE[field link]`, `THIS[field link]`, and `[@field link]` for
  `THIS[…]`.
- **Any other bare word** is `#NAME?`.
- **`splitFormula(text)`** finds the formula in a row's text: the name is
  what comes before the first `=` outside a link, trimmed; no `=` is no
  formula; `Name =` with nothing after is `#ERROR!`.

## 4. Evaluation

- **A slot takes a value, a list, or either**, as each function declares.
  - A link where a value is taken yields `value`; a node that is plain text
    and has rows is `#VALUE!` (`list-as-value`), the case FX3 offers to wrap
    in `SUM`.
  - A link where a list is taken yields its rows.
  - A link where either is taken yields its value when the node is a
    number, a formula, a date or a boolean, and its rows when it is plain
    text: `SUM([[Expenses]])` sums Expenses' rows, `SUM([[Rent]])` is
    Rent.
- **Every list leaves the formula's own node out**, so a formula never
  sums itself.
- **Coercions are LibreOffice's**: in a list, `SUM` and its kin skip text,
  booleans and empty items; text given directly where a number is taken
  is `#VALUE!` (measured); a boolean given directly counts as 1 or 0 (to
  hold by the oracle).
- **Errors travel**: the first one met, in evaluation order, is the
  result, unless `IFERROR` catches it.
- **`IF` evaluates the branch it takes**, so its reads are the test's and
  that branch's; when the test's reads change, FX2 runs it again and the
  other branch's reads are recorded then.
- **Dates never show as serial numbers** (question 4): a date minus a date
  is days; a date plus or minus a number is a date; dates compare; `MIN`
  and `MAX` over dates give a date; `SUM` and `AVERAGE` skip dates;
  `COUNT` counts them; a date multiplied or divided is `#VALUE!`.
- **Comparison**: text without regard to case; numbers before text before
  booleans; equality with LibreOffice's tolerance, read from its source
  and held by the oracle.
- **A number joined to text** (`&`) is written with up to 15 significant
  digits and the workspace's decimal mark, as the spreadsheets write it.
- **The result is one value.**

## 5. Reading a row's number (`readNumber`)

FX2's world reads a number row through it, by the workspace's decimal
mark: a sign; digits, grouped or not; the mark and digits. A group
separator is the other mark, a space or a narrow no-break space, in groups
of three (question 5): with the mark `,`, `12,40` is 12.4 and `1.234,50`
is 1234.5; with the mark `.`, `1,5` is no number. What FD3 calls a number
and `readNumber` refuses (`1-2`) yields `#VALUE!` (`not-a-number`).

## 6. The functions

Each is a row of `FORMULA_FUNCTIONS`, its signature as data, which FX3's
picker and signature hint read.

| Function | Takes | Gives | Notes |
|---|---|---|---|
| `SUM` | values or lists, repeated | a number | skips dates in a list |
| `AVERAGE` | values or lists, repeated | a number | none: `#DIV/0!` |
| `MIN`, `MAX` | values or lists, repeated | a number or a date | none: 0 |
| `COUNT` | values or lists, repeated | a number | numbers and dates |
| `COUNTA` | values or lists, repeated | a number | anything not empty |
| `ROUND` | a number; digits, 0 if left out | a number | half away from zero |
| `ABS` | a number | a number | |
| `IF` | a test; then; else, FALSE if left out | a value | evaluates one branch |
| `AND`, `OR` | tests or lists, repeated | a boolean | text in a list skipped; no test at all: `#VALUE!` |
| `NOT` | a test | a boolean | |
| `IFERROR` | a value; a fallback | a value | |
| `SUMIF` | a list; a criterion; a list to sum, the first if left out | a number | the two lists of one length, else `#VALUE!` |
| `COUNTIF` | a list; a criterion | a number | |
| `TODAY` | nothing | a date | reads the clock |

**A criterion** (`SUMIF`, `COUNTIF`): a value compares by equality; text
starting with `=`, `<>`, `<`, `>`, `<=` or `>=` compares by that operator;
text compares without regard to case, as a whole, with `*`, `?` and `~`
as wildcards (the oracle's document turns wildcards on and regular
expressions off).

## 7. The oracle

- **The corpus** (`formula/oracle/corpus.ts`): about 300 entries, each a
  formula in Aleph's syntax, the lists and values it names, and a fixed
  day for `TODAY`. Every function's cases (empty, text, booleans, errors,
  dates), the operators and their precedence, the coercions, every
  criterion form.
- **The builder** (`packages/shared/scripts/formula-oracle.ts`, `pnpm
  oracle` in `packages/shared`): writes a `.fods` whose first sheet holds
  each list in a column and each value in a cell, and whose second holds
  each formula, its links turned into those cells' references (a list into
  a range, so LibreOffice reads it as a reference, as Aleph's lists are),
  `TODAY()` into `DATE(…)`. The document's calculation settings are set:
  wildcards on, regular expressions off, case ignored, a criterion against
  the whole cell. LibreOffice computes it headless; the builder reads each
  cell's type and value, or its error, into `oracle.json`, with
  LibreOffice's version.
- **The test** (`formula/oracle/oracle.test.ts`) evaluates each entry
  with a world built from the same lists and compares it to `oracle.json`.
  An entry where Aleph differs on purpose (dates, `SUMIF`'s lengths) says
  so and why, and is compared to its own expected value.
- **The Mac needs no LibreOffice**: `oracle.json` is committed, and the
  test reads it. A change to the corpus is built again in a cloud session.

## 8. Files and tests

- `src/types/formula.ts`, exported from `src/index.ts`.
- `src/formula/`: `parse.ts`, `evaluate.ts`, `functions.ts`,
  `numbers.ts` (`readNumber`), `canonical.ts`, each with its test, and
  `oracle/`.
- **The tests**, beside the oracle's:
  - the parser: every node, the precedence and associativity, offsets,
    parse errors and where they fall, `splitFormula`, labels holding `]`,
    each field form, names in any case, separators by the options,
    `canonical`;
  - the read set of each reference form, and `IF`'s branch;
  - the formula left out of its own lists; a world's cycle and `#REF!`
    carried through;
  - `readNumber`, and every text FD3 calls a number either read or listed
    as refused;
  - counts, not times: `SUM` over a list of 100,000 items asks `rows` once
    and `value` once an item.
- **Running them**: `pnpm exec vitest run src/formula` in
  `packages/shared`, and `pnpm typecheck`; both run in the cloud.

**Beside EA15**: its own worktree and branch. It adds files to
`packages/shared` and one export line to `src/index.ts`; nothing in
`packages/desktop` imports it until FX2. **When it ships**: the roadmap's
FX1 marked shipped, its write-up moved to `docs/archive/roadmap-shipped.md`,
the version raised and tagged, all in the implementation's commit (the
roadmap's conventions).

## 9. Decide first

Answered 2026-12-01: each lean below, at your word.

1. **A cycle's token.** The lean: Google Sheets' `#REF!`, its words in
   place saying the formula reads itself. Or LibreOffice's `Err:522`, or a
   new `#CYCLE!`.
2. **Where the spreadsheets disagree, LibreOffice's default rules**: it is
   the oracle and OpenFormula's implementation. The lean: yes. The one
   difference measured so far: `SUM("3";1)` is `#VALUE!` there and 4 in
   Excel.
3. **`%` after a value** (`[[Price]]*23%`): an operator, not in the
   essentials' list. The lean: in, since VAT and discounts are written so.
4. **Dates without serials** (section 4): `MIN` and `MAX` give dates,
   `SUM` skips them, a date multiplied is `#VALUE!`; and `SUMIF`'s two
   lists must be of one length. The lean: yes, both.
5. **Grouped numbers in rows** (`1.234,50`): read as numbers. The lean:
   yes.

## 10. As built (2026-12-01)

Shipped the same day, in the cloud, version 0.1.66.

- **Files.** `src/types/formula.ts`; `src/formula/`: `lex.ts`, `parse.ts`,
  `values.ts` (errors, dates, text, comparison), `numbers.ts`,
  `criteria.ts`, `call.ts` (what a function sees of its call),
  `functions.ts`, `evaluate.ts`, `canonical.ts`, `test-world.ts` (a world
  in memory for the tests), and `oracle/` (`corpus.ts`, `oracle.json`,
  `oracle.test.ts`); the builder, `scripts/formula-oracle.ts`, run by
  `pnpm oracle` (`tsx`, the desktop's version, joined the package's
  devDependencies). `src/formula/index.ts` is what `@aleph/shared` exports.
- **The oracle.** 213 formulas, computed by LibreOffice 24.2.7 headless in
  the cloud's container. The evaluator agrees with all but twelve, each a
  date LibreOffice shows as a serial number, where the corpus holds Aleph's
  own answer and says why. The run's errors map one way: LibreOffice's
  `Err:504` (an argument of the wrong kind) is `#VALUE!`.
- **What the oracle changed.** LibreOffice reads a boolean as 1 or 0
  wherever it compares, counts, matches or joins one, so the evaluator does
  too, by question 2's answer: `TRUE>1` is FALSE, `TRUE=1` is TRUE,
  `TRUE&""` is "1", a TRUE row counts in `SUM`, `COUNT`, `MIN` and `MAX`,
  and `COUNTIF(…;1)` matches it. A boolean still shows as TRUE or FALSE
  when it is the result. `0^-1` is `#NUM!`, as there, and `#NUM!` joined
  the error codes for a result no number holds. Text compares without
  regard to case and with regard to accents (`"é"="e"` is FALSE).
- **Beyond the plan.** `FormulaWorld.isFormula`, since a formula whose
  result is text still stands for its value where either is taken; and
  `FormulaReads.fieldsAcross`, the fields read on every row of a list. A
  node's rows read (`reads.rows`) cover their values, so a read set stays
  small for a long list: `SUM` over 100,000 rows asks `rows` once and
  `value` once a row, and records one node.
- **A field read where either is taken** follows the link's rule: a node
  that is plain text stands for its rows (`[[Orders]][Price]` is the prices
  across them), any other for its own field. FX4 holds it to real
  examples.
- **Tests.** 261 in `src/formula` (the parser, numbers, the text, the
  evaluator and the oracle's 213), the package's 543 in all, and the
  typecheck of shared, desktop, org and api, all passing.
