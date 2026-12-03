# Programmability

A discussion, opened 2026-12-01. It logs the discussion, its context, its
open questions and its outcomes as they come, round by round; a round's
leans are read with the Outcomes at the end, which say what was decided.
Formulas joined phase 1 the same day as FX1 to FX5 (`docs/roadmap.md`, FX),
each stage planned in a file of its own from this one; scripts and buttons
stay in the roadmap's Unscheduled.

## Context

Your ask of 2026-12-01: the roadmap mentions programmability but has never
gone into detail. Your influences are LISP's data as code, spreadsheets,
scripting languages and HyperCard's flexibility. What can Aleph take from
them, and what other paradigms fit? And could unkernel, a Linux booted
inside a browser tab, be of use? In a second round the same day: what would
expressions in row text look like, could a link to a row holding a number
use its value, could a link to a parent use its children, and how would
the valid candidates be filtered?

### What is built that this rests on

- **Search nodes** are live queries kept current by each write's change set
  (EA8, P5): a re-test of only what a write could change, a query that reads
  the clock run again once the writes pause and at midnight. That is a
  spreadsheet's recalculation for one kind of formula.
- **Tags with fields and a live Template** are schemas and prototypes, and
  T7 gives them a lineage.
- **System variables** (`docs/plans/system-variables.md`) are computed
  fields already: a Date field set by Block created shows a value nothing
  writes.
- **What a row's text holds** is classified by triggers into `blocks.type`
  (`date`, `link`, `number`; FD3, `@aleph/shared`'s `content-kind.ts`),
  indexed (`idx_blocks_type`), and a search criterion (Kind is a number).
- **Mentions** are `[[id:…][label]]`, their labels follow the target's text
  (a rename's catch-up), and every mention shows in the target's
  References; `services/holders-kept.ts` keeps who links to what.
- **Code blocks** are a node kind (`:KIND: code`), with Org source blocks in
  the file.
- **A command layer in the making**: the palette's actions (K1), the
  `aleph://` scheme, and the MCP and the API's one library,
  `services/workspace-ops.ts` (`docs/plans/mcp-and-api.md`).

### Draft 18 and its three collisions

Spec §6.8 designs functions as a block tree read as an AST: `#function`,
`#call`, `#bind` and `#ref` blocks, one row per operator and operand, a
built-in primitive library, results shown as a read-only `→ value` and never
written to the file, evaluation on the desktop only, and no general-purpose
runtime (a sandboxed `#native` escape hatch deferred). §6.8 already notes
three things built since that collide with it: those four would be user
tags, so the Library would file them and the tree would not survive a save;
a tag seeds fields and Template rows; tasks became Org's `TODO`. Every node
kind since has been a `:KIND:` (code, search, trail), and functions would be
too.

## What each influence gives

### LISP: code is data; not one row per atom

What matters is one structure for code and data, so whatever works on data
works on code. In Aleph that structure is the block: a function made of
blocks can be searched, cloned, linked, versioned by History, published and
forked like any note. A Template is already half a macro: code that writes
blocks when a tag goes on.

Where this departs from Draft 18: `(+ (* a a) (* b b))` as seven rows is
tedious to write and hard to read. A row's text can hold the expression,
and it is still data, since it parses straight to the tree. The outline
keeps the coarse structure, where nesting reads well (bindings, steps,
cases), and Clojure's threading macro (`->>`, the spec already borrows
Clojure's `let`) turns a deep tree into a sequence, which an outliner is
good at:

```
- open tasks by due    → 12 rows
  - children(this)
  - filter #task, not done
  - sort Due
```

The REPL is the other gift: evaluation on the spot, the result beside what
you wrote. §6.8's `→ value` is this.

### Spreadsheets: the column formula and recalculation

- **The column formula.** A formula on a tag's field computes for every
  block with the tag (`Total = Price * Qty`). These are the formulas and
  rollups parked on 2026-10-08: the largest payoff for the smallest
  surface, a field type and no other new UI.
- **Recalculate what changed.** A formula is a kept value with a read set,
  as a kept search is; at a million blocks it recomputes by change set,
  never every formula on every write.
- **The value at rest, the formula on focus**, as a pill or a code block
  shows one thing at rest and another in editing.
- **Errors stay in their cell**, a cycle among them.
- **Relative references**: `this`, `parent`, `children`, the rows above.

### HyperCard: a climb, buttons, messages

- **User levels.** Browse, type, paint, author, script: you climbed as far
  as you wanted, on the same stack. Aleph's would be write, tags and
  fields, searches, formulas, actions, scripts, each on the same blocks,
  with no developer mode.
- **Backgrounds** are tags with fields and a Template.
- **Buttons**, what Aleph most visibly lacks: a block that does something
  when clicked ("Archive done tasks"), its action blocks too.
- **Message passing.** A `mouseUp` went from the button to the card, the
  background, the stack and Home, any of them able to handle it. Aleph's
  chain: the block, its tags, their parents (T7), the page, Home. "When a
  #meeting is ticked" is a handler on the tag, inherited by its children:
  a cleaner model for automation than one global list of rules.
- **View source**: in phase 3, a published function or button is a block
  anyone can fork.

### Scripting languages and Emacs

Draft 18's "no general-purpose runtime" fits formulas and actions
(determinism, the budgets, safety), but not the top step: the long tail (a
web API, a CSV, reshaping text) needs a real language.

- **Emacs**, the nearest ancestor since the files are Org: every command is
  a named function you can call, bind and compose. If the palette,
  shortcuts, the URL scheme, the MCP, the API and scripts call one command
  registry, programmability comes as a side effect of building features.
  Worth deciding before `workspace-ops.ts` is written.
- **org-babel and notebooks**: a code block you run, its output under it.
  Aleph's twist: the output is rows, not a text dump, so searches, formulas
  and other scripts read it, and "code is data" holds across the tool.

Rule §11 gives the security model: a script you write and run is your hand,
its writes one undo step with its origin recorded; a script from someone
else is outside content, its writes a change you approve.

### Other paradigms

- **Notepad calculators** (Soulver, Calca, Numi): lines of text, numbers
  found in them, `name = expression` lines that later lines use. The
  closest fit for expressions in an outliner's rows; the second round below
  leans on it.
- **Datalog rules**: named, recursive queries ("blocked: a task with any
  unfinished dependency, transitively"), and tags that apply themselves.
  Roam and Logseq sit on Datascript for this.
- **Reactive notebooks** (Observable): cells run in dependency order, not
  page order, again when an input changes. The evaluation model overall.
- **When, if, do** (Shortcuts, Tana's commands): actions that fire on their
  own. Aleph's commands as App Intents would give the Mac and the iPhone
  Shortcuts with no runtime of Aleph's on iOS.
- **The graph as a filesystem** (Plan 9): blocks as files, so Unix tools
  read the graph.
- **Capabilities**: code from the network reads only what it is handed.
- **Org's own**: table formulas (`#+TBLFM:`) store their values in the
  table; org-babel writes `#+RESULTS:` when a block runs; column view sums
  a property over a subtree (`%Amount{+}`).

## unkernel

Read 2026-12-01 from its GitHub README (`pithings/unkernel`) and coverage;
unkernel.dev itself did not resolve from the cloud session.

- **What it is**: Linux 7.x compiled to WebAssembly, the kernel run as wasm
  and user programs (unmodified aarch64 binaries, Alpine or Debian) run by
  an emulator, kwemu, written in Zig, that compiles hot code to wasm. Boots
  to a shell in under a second; needs JSPI (Chrome and Edge 137+, Firefox
  153+, and by the project's own table Safari 27 and iOS 27). About 10 MB
  for the page, 4 MB for Alpine, 57 MB for Debian. The SDK is MIT, the
  kernel GPL-2.0. Announced 2026-11-15; its README says it was written with
  LLM assistance.
- **The SDK**: `vm.exec()` returns stdout, stderr and the exit code; a
  custom filesystem mounts into the guest over 9p; host commands make
  JavaScript functions binaries inside the guest; networking is off unless
  given. It runs under Node.
- **Not for formulas, functions or buttons**: emulated code is far below
  native for computation, and a guest is far too heavy for the
  quarter-second budget. Those want a small evaluator in TypeScript.
- **Possibly the runtime for the top step**: code blocks in any language,
  nothing installed on the Mac, sandboxed to what is mounted (the
  workspace, or a file view of the graph), the same on every machine. An
  `aleph` command inside the guest would call `workspace-ops`, so a
  script's writes take the MCP's path: an undo step, its origin, rule §11.
  Electron 44 has JSPI, and the jobs process runs Node.
- **Against it, today**: two weeks old; the kernel's licence to check
  before shipping it; images downloaded at first use; the iPhone app is
  SwiftUI, so iOS would mean a web view inside it.
- **Recommendation**: the script step behind a runner interface, as rule §8
  puts AI behind one: the Mac's own interpreters first, as org-babel runs
  them, unkernel later if it matures, the block model the same either way.

## Expressions in row text (second round, 2026-12-01)

A sketch. In the examples, `[[Name]]` stands for a pill, a link made with
the picker; it is `[[id:…][Name]]` in the file.

### A formula row

A row is a formula by a gesture, never by guessing at its text: `=` typed
alone on an empty row, as `?` makes a search node and ```` ``` ```` a code
block, or "Turn into formula" in the row's menu. Its kind is
`:KIND: formula`. Its text is `= expression`, or `Name = expression` for a
named one. Prose that happens to hold an `=` ("E = mc²") stays prose.

A formula row is a node like any other, so formulas link to formulas, as
cells refer to cells.

### What a link yields

A link in an expression yields a value by what its target holds:

| Target | Yields | Its pill shows |
|---|---|---|
| a row whose whole text is a number (`blocks.type = 'number'`) | the number | the number, its parent's text faint before it |
| a named formula row (`Rent = 800`) | its result | the name |
| an unnamed formula row | its result | the result |
| a node with a field, through the field (`[[Flat 3B]].[[Rent]]`) | the field's value | node · field |
| a node with rows under it, where a list is taken | its rows (below) | the name |
| a search node, where a list is taken | its results | the name |
| a tag's block, where a list is taken | the blocks carrying it | the tag |
| anything else | an error in place: "Notes isn't a number" | the name |

A bare number row has no name, which is the problem spreadsheets solve with
addresses. Aleph answers it three ways: name the value (`Rent = 800`),
reach it by its context in the picker (its parent's words), or point at it
(below).

The label of a link follows its target's text, so the file reads the
current values: `[[id:…][800]] + [[id:…][120]]` in Emacs. An edit to a
number someone uses is a rename, and the catch-up writes the holders'
headings, as it does for any mention.

A field is reached by a link to its definition, which is a block, so a
field's rename keeps the formula working (rule §12's spirit).

### A parent for its children

A node where a list is taken yields its direct rows. Each row yields what a
link to it would: a number, a formula's result, a named value; a clone is
its node. A row that yields no number is left out of a sum, as a
spreadsheet skips a text cell, and the result says so: "965, 1 row isn't a
number". `descendants(…)` reads the whole subtree. A node where a number is
taken is an error with its fix: "Expenses is a list: sum it?", which wraps
it in `sum(…)`.

### Words that need no link

Inside a formula, relative words read the tree around the row:

- `this`, the formula row; `parent`, the row above it in the tree;
- `children`, its own rows; `siblings`, its parent's other rows;
- `above`, the siblings before it, which a total at the end of a list reads
  without counting itself.

### Sketches

The rows above:
```
- Groceries
  - 12.40
  - 8.15
  - 23.00
  - = sum(above)                          → 43.55
```

A parent that totals what is under it, and shows it while collapsed; a
child formula's result is its value, so totals roll up a tree:
```
- Monthly = sum(children)                 → 965
  - Rent = 800
  - Food = 120
  - 45
```

Named values from elsewhere, by link:
```
- Yearly = [[Monthly]] * 12               → 11 580
```

A parent for its children:
```
- Expenses
  - 800
  - 120
  - 45
- Left = [[Income]] - sum([[Expenses]])
```

A field over a search's results, and a tag's blocks counted:
```
- = sum([[Open invoices]].[[Amount]])
- = count([[#invoice]])
```

The same in a prefix form, if the text is Lisp's:
`(- [[Income]] (sum [[Expenses]]))`.

### Picking a reference: the candidates

In a formula row a bare word is a reference or a function, so typing one
opens the picker at once, no `@` needed. Functions and the relative words
list in it too, as a spreadsheet's formula bar suggests them. The picker is
its own mode, not the @ menu: the @ menu leaves out Number values and
digits on purpose (2026-10-14, 15).

The expression's parser reads the slot at the caret and what fits it:

- **A number** (after `+ - * /`, a numeric function's argument): named
  formula rows in scope first (siblings, then the ancestors' siblings), then
  number rows and formula rows by tree distance from the formula, then
  nodes with a Number field, as node · field. A number row is matched by
  its parent's words, since its own text is digits. A list candidate shows
  as its sum ("sum of Expenses · 965") and inserts `sum([[Expenses]])`.
- **A list** (`sum`, `avg`, `min`, `max`, `count`): nodes whose rows hold
  numbers, with how many and their sum ("Expenses · 3 numbers · 965");
  search nodes with their count of results; tags, and tags with a Number
  field.
- **A field** (after `.`): the fields the node or list has, by name.

Left out: the formula itself, and every row whose value depends on it, read
from the dependency index: a pick there would be a cycle. Candidates that
don't fit list after the ones that do, under "Won't give a number", so a
typed name is always found and a pick shows its error in place.

Each candidate shows the value it would bring before it is picked: the
picker is where trust is won. A list's sum for a long list reads the
formula that keeps it when there is one, and is counted for the highlighted
candidate alone otherwise (`docs/efficiency-audit.md`).

The filters are search clauses already built (Kind is a number, Shape has
children, a tag) over `blocks.type`'s index, with tree distance added to
the ranking.

### Pointing

A spreadsheet's best trick: while a formula is typed, a click on a cell
inserts it. While the caret is in a formula at a slot that takes a value, a
click on a row on screen links it instead of moving the caret, and the rows
that fit the slot are drawn a shade brighter than the rest. With the slot
filled, a click is a click again.

### At rest, while editing, errors

At rest a formula row shows its name and its result, its bullet an `=`
mark (a decoration on the one row primitive, rule §10). With the caret in
it, the expression shows with its pills and a faint `→ result`. An error
shows in place of the result and breaks nothing else. A formula's
References show what it reads; a number's References show the formulas that
read it, a spreadsheet's trace of dependents with no new UI.

### In the file

```org
** Monthly = sum(children)
:PROPERTIES:
:ID: 0193…
:CREATED: [2026-12-01 Tue 10:12]
:KIND: formula
:END:
*** Rent = 800
:PROPERTIES:
…
:KIND: formula
:END:
*** 45
…
** Left = [[id:…][Income]] - sum([[id:…][Expenses]])
```

The text keeps its `=` so Emacs reads what the row is; the kind in the
drawer means no prose is ever read as a formula. The text must pass Org's
verbatim rule (`=` is its marker), which the serializer's escape handles
for emphasis today. Whether the result is written is an open question.

### What the engine already has, and what it would need

- The read set: the links in the text (`holders-kept.ts` is the reverse
  index, the formula's dependents), the rows of a list it reads, the
  fields it reads, and the rows the relative words name.
- Recalculation as kept searches re-test: a write's change set names the
  rows it changed; the formulas reading them run again, in dependency
  order; a formula whose result changed joins the change set, so its
  window shows it. A cycle is an error on each row in it.
- Number rows are classified and indexed already, but FD3's rule is loose
  (`1-2` and `1.2.3` count as numbers): the evaluator reads numbers by a
  strict rule of its own, and `blocks.type` stays the picker's prefilter.
- The phone: an evaluator written in TypeScript in `@aleph/shared` runs on
  iOS through JavaScriptCore, unless results are written and the phone
  only reads them.

## Spreadsheet formulas as the base (third round, 2026-12-01)

Your proposal: take the formulas of Excel, LibreOffice and Google Sheets,
and their syntax, as the base for Aleph's, since it would make life easier
for the people using it. Claude agrees. What people know carries over: the
tutorials, the habits, what a search answers, what an AI writes when asked
for a formula. And the spreadsheets have already solved questions this
file had open (separators, subtotals, local names, user functions).

### What carries over

- **The syntax**: the `=` that starts a formula; `+ - * / ^`, `&` joining
  text, `= <> < > <= >=`, with their precedence; `"text"` in double quotes;
  `TRUE` and `FALSE`; function names in any case, shown in capitals; calls
  as `IF(test; then; else)`; the error values (`#DIV/0!`, `#VALUE!`,
  `#NAME?`, `#N/A`) and `IFERROR`.
- **The functions, with their semantics**, a core from what the three
  share, not all several hundred: `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`,
  `COUNTA`, `ROUND`, `ABS`, `MOD`, `SQRT`; `SUMIF`, `COUNTIF`,
  `AVERAGEIF` and their `…IFS`; `IF`, `IFS`, `AND`, `OR`, `NOT`, `SWITCH`,
  `IFERROR`; `CONCAT`, `TEXTJOIN`, `LEFT`, `RIGHT`, `MID`, `LEN`, `UPPER`,
  `LOWER`, `TRIM`, `SUBSTITUTE`, `TEXT`; `TODAY`, `NOW`, `DATE`, `YEAR`,
  `MONTH`, `DAY`, `WEEKDAY`, `DATEDIF`, `EDATE`, `EOMONTH`, `NETWORKDAYS`;
  `FILTER`, `SORT`, `UNIQUE`, `XLOOKUP`.
- **`LET` and `LAMBDA`**: names inside a formula and functions you define,
  Draft 18's `#bind` and `#function` in the form spreadsheet users meet
  them. They are Lisp's `let` and `lambda`; Excel's came out of Microsoft
  Research's work on Excel as a functional language (2021). The Lisp
  influence and the spreadsheet one meet here.
- **A standard**: OpenFormula (ODF 1.2 part 2, ISO/IEC 26300-2) defines the
  syntax and each function's semantics, and LibreOffice implements it.
  LibreOffice run headless on Linux can be the oracle the evaluator's
  tests compare against, in a cloud session.

### What doesn't

- **Cell addresses and ranges** (`A1`, `B2:B10`, `$A$1`, `Sheet2!A1`):
  Aleph has no grid. Pills and the positional words take their place.
- **`INDIRECT` and `OFFSET`**, references made from text or counts as the
  formula runs: the engine keeps each formula's read set so a write
  recalculates only what it changed, and these hide it.
- **Dates as serial numbers**, with the 1900 leap-year bug: a date is an
  Org timestamp or a day. Two dates subtracted give days, as in a
  spreadsheet, with no serial ever shown.
- **Volatile recalculation of everything**: `TODAY()` and `NOW()` run
  again with the clock, as search nodes that read it do. `RAND()` would
  differ between devices: left out, or never written.

### Excel's Tables are the model, not its grid

The spreadsheet feature closest to Aleph is the Table (Insert › Table):
named columns, structured references, formulas that fill a column.

- **A tag is a Table**: its blocks the rows, its fields the columns.
- **A computed field on a tag is a calculated column**, written once and
  true for every block with the tag: `=[@Price]*[@Qty]`, where `[@Field]`
  is the block's own field.
- **`Table[Column]` is a list's field**: `=SUM([[#invoice]][Amount])`,
  `=SUM([[Expenses]][Amount])`, `=SUM([[Open invoices]][Amount])` for a
  search node's results.
- **A total row is a formula row**, and `SUBTOTAL`'s rule, which skips the
  subtotals inside its range, answers question 6.

### The positional words

Word's table formulas already write `=SUM(ABOVE)` and `=SUM(LEFT)`.
Aleph's, in capitals and without parentheses: `ABOVE`, `CHILDREN`,
`SIBLINGS`, `PARENT`, `THIS`.

### Naming a value

The text before a formula's first `=` is its name: `Rent =800`. As in a
cell, the first `=` starts the formula, so `Over =[[Spent]]>[[Budget]]`
names a test and `=[[A]]=[[B]]` compares two values. The second round's
`Name = expression` stands; only its spacing becomes the spreadsheets'.

### The sketches, in spreadsheet syntax

```
- Groceries
  - 12.40
  - 8.15
  - 23.00
  - =SUM(ABOVE)                                 → 43.55

- Monthly =SUM(CHILDREN)                        → 965
  - Rent =800
  - Food =120
  - 45
- Yearly =[[Monthly]]*12                        → 11 580
- Left =[[Income]]-SUM([[Expenses]])
- Late =COUNTIF([[#invoice]][Due]; "<"&TODAY())
- =IF([[Left]]<0; "Over budget"; "On track")
```

On the #invoice tag's fields, a calculated column: `Total =[@Price]*[@Qty]`.

### Separators, decimal marks, names in other languages

- **The decimal mark** is a workspace setting, kept as `timeZone` is,
  taken from the Mac's locale at the first open; number rows and formulas
  are read by it.
- **Between arguments**, `;`, which OpenFormula and every comma-decimal
  locale use, and `,` too in a workspace whose decimal mark is `.`. The
  file writes `;`, so a formula reads the same whichever was typed.
- **Function names**: Excel and LibreOffice translate them (`SOMA`, `SE`,
  `PROCV` in Portuguese). The lean: English in the file always, as
  LibreOffice's English-names option keeps them, and translated names
  typed and shown once the UI is translated (phase 3).

### The candidates, again

A function's signature is the slot's type: `SUM(number1; [number2]; …)`
takes numbers and lists, `IF`'s first argument is a test, `LEFT(text;
[count])` text and then a number. While a formula is typed, the signature
shows above the caret with the argument under the caret in bold, as the
formula bar shows it, and the picker filters by that argument.

### Building it

- **Aleph's own parser and evaluator**, written for its lists and for its
  kept, incremental recalculation; the functions' semantics follow
  OpenFormula, held by tests against LibreOffice headless. The grammar is
  small; the work is the engine's.
- **HyperFormula** (GPL-3.0, or a commercial licence) is compatible with
  Aleph's GPL-3.0-or-later and implements several hundred functions, but
  it is built around a grid and its own dependency graph held in memory.
  Worth reading for its functions; not the engine.
- **The evaluator lives in `@aleph/shared`**, in TypeScript, so the phone
  runs it under JavaScriptCore.

## Your answers, and where it all meets (fourth round, 2026-12-01)

### Your answers

- **Function names are English, only.** Translation won't touch formulas.
- **A field is referenced by its id, with its label**, as every link is:
  `[[id:…][Amount]]`, the definition's id, its label following a rename by
  the catch-up that already follows a definition's. In a formula's
  brackets:
  - `Expenses[Amount]` is `[[id:…][Expenses]][[[id:…][Amount]]]`;
  - `[@Price]` is `[@[[id:…][Price]]]`.

  Org's link syntax and Aleph's reader (`link-spans.ts`) both find the
  link inside the extra bracket, so Emacs shows `Expenses[Amount]` and
  `[@Price]`; a test holds it.
- **An essentials set for the first stage**, below.
- **A formula acts the same in a table and in a plain row**, below.

### One formula, wherever it's written

A formula is written in one of three places and is the same thing in each:
one syntax, one evaluator, one picker, one set of errors. `THIS` is always
the block the formula belongs to.

1. **A formula row**: `Total =SUM(ABOVE)`. `THIS` is the row.
2. **A field's value**: values are blocks already (fields as rows,
   2026-11-24), so a formula in a field is a formula row in the holder's
   Properties outline, made the same way, `=` typed alone in an empty
   value. `THIS` is the block whose field holds it.
3. **A field set by a formula for every block with it**, the
   spreadsheet's calculated column: a `Set by` row on the field, as a Date
   field is set by Block created today. Written once, evaluated for each
   block, `THIS` that block, nothing written to the blocks.

`[@Price]` is `THIS[Price]` written short, so it means the same in a row as
in a column: any block can hold fields, and a plain row with a Price field
reads `[@Price]` too. A list is a list wherever it comes from (a node's
rows, a search node's results, a tag's blocks), and `list[Field]` reads the
field across it the same way. A table view (T8, parked) would show a field
set by a formula as a column; a formula row seen in it is the same row.

A block's value doesn't depend on where it's seen: a clone has one value.
`THIS` and `CHILDREN` are the same in every place; `ABOVE` depends on the
place, so it reads the node's first place, and every clone shows that
value.

### The essentials

Enough to prove formulas on rows and on fields, and to hold recalculation
to the budgets; the rest follows once the essentials have been lived with.

- **Values**: numbers, read by the workspace's decimal mark; `"text"`;
  `TRUE`, `FALSE`; dates, a timestamp or a day.
- **Operators**: `+ - * / ^`, `&`, `= <> < > <= >=`, parentheses. A date
  minus a date is days; a date plus a number is a date.
- **References**: a link to a row or a node; a list (a node's rows, a
  search node's results, a tag's blocks); a field (`list[Field]`,
  `[@Field]`).
- **Positional words**: `THIS`, `CHILDREN`, `ABOVE`.
- **Sixteen functions**: `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`,
  `COUNTA`; `ROUND`, `ABS`; `IF`, `AND`, `OR`, `NOT`, `IFERROR`; `SUMIF`,
  `COUNTIF`; `TODAY`.
- **Errors, in place**: `#DIV/0!`, `#VALUE!`, `#NAME?` (a word that is no
  function or name), `#REF!` (a link whose node is in the Trash), and a
  cycle.
- **Where**: the three places above.
- **Later**: `LET`, `LAMBDA`, `FILTER`, `SORT`, `UNIQUE`, `XLOOKUP`, the
  text and date functions, `PARENT`, `SIBLINGS`, formulas inside a
  sentence, scripts.

### Where it all meets

One graph of blocks, and two ways of computing over it.

- **Reactive and pure**: the spreadsheet and the reactive notebook.
  Formula rows, fields set by formulas, search nodes (a search is a
  formula whose value is a list: `FILTER` and `SORT` by another name), and
  later `LAMBDA` rows, functions that are blocks. The engine runs them
  whenever what they read changes, in dependency order, and they never
  write. A page of formula rows that name and read each other is an
  Observable notebook: the cells are rows, their order the dependencies'.
  Lisp is underneath: a formula's text parses to a tree, and a function is
  a block you can link, clone and fork.
- **On demand, with effects**: Jupyter, org-babel, HyperCard's scripts.
  Code blocks you run, buttons, rules that fire ("when a #meeting is
  ticked"). They run when asked, may write (one undo step, its origin,
  rule §11) and may reach outside (the web, files, a runtime such as
  unkernel).

They meet in the blocks: a script's output is rows, which formulas read; a
formula's value is a block, which a script reads. One bridge crosses from
the second to the first: a code block defining a pure function (sandboxed
JavaScript, no I/O), called from formulas as a `LAMBDA` is: Draft 18's
`#native`, for when the formula language runs out.

So the gap is one line, and it is deliberate: a formula can't write, and a
script doesn't run by itself. The line keeps formulas safe to run on every
change and on every device, and keeps the undo history about what you did.

## A formula's result and the file (fifth round, 2026-12-01)

Your reply to "should a result be written to the file": didn't we say
formulas don't write, and that it's a good thing? Two things were behind
the one word. "A formula doesn't write" means it changes no other block: no
effects. Writing its own result beside it would be Aleph's upkeep, as a
link's label following a rename is, and the spreadsheets' files keep each
cell's last value that way. But that upkeep costs what the line was drawn
to avoid: a `TODAY()` rewriting files every day, two devices computing the
same result and both writing it, History filling with versions nobody
made. So the answer is the one your reply gives: **the file holds the
formula, never its result.** §6.8 said so from the start.

- **Emacs** reads the formula, and the labels of what it links show their
  values (`[[id:…][800]]`). Nothing the user made is lost: the formula is
  what they made (serialization rule 4's reason, written here).
- **The phone** evaluates with the same evaluator, `@aleph/shared`'s, under
  JavaScriptCore. (Replaced 2026-12-02: the Mac works out the values and
  the snapshot carries them; see Outcomes.)
- **A value to keep** is your own act, as the spreadsheets' Paste values
  is: a gesture that turns a formula row into a plain row holding its
  current result, one undo step. Later, not in the essentials.

## Sixth round (2026-12-01)

### Your answers

- **Number formats: sensible defaults, customizable in Settings.** The
  decimal mark comes from the Mac's locale at a workspace's first open, and
  the argument separator follows it (`;` where the mark is `,`, `,` where
  it is `.`); `;` is always accepted. Both are workspace settings, kept in
  `.aleph/settings.json` as `timeZone` is, since they say how the
  workspace's text is read. The file writes `;` between arguments, and
  numbers in the workspace's decimal mark, as its rows hold them.
- **A formula never sums itself.** A list a formula reads leaves the
  formula's own node out, so `=SUM([[Expenses]])` written under Expenses
  sums the rows beside it. `SUM` counts everything else it reads. A cycle
  through other formulas (A reads B, B reads A) is still an error.
- **Candidates that don't fit the slot are hidden.**
- **A bullet for formulas** (your idea): a glyph of its own in
  `BulletShape` (D30), logged in `docs/design-system.md` when it's drawn.
  Bullets by data type, also your idea, are a question (below).
- **Formulas inside a sentence: yes**, once how a name and a value show is
  decided (below).
- **One command registry: yes**, with what it asks (below). Noted in
  `docs/plans/mcp-and-api.md`, the plan that builds `workspace-ops.ts`.
- **The essentials: yes, as they stand**, and with them formulas are the
  first face.

### Bullets by data type

Claude's view: a formula earns a bullet because it behaves differently: it
shows a value that isn't its text. A row holding a number or a date
behaves like any row, and its text already says what it holds. The bullet
already carries a clone's diamond, a tag's colour and a template's tint; a
type on top would compete with them. Where the type matters, in a
formula's slot, the rows that fit are brightened while you point. Field
definitions already have a bullet per type.

### A name, a value, or both (decided in the seventh round)

- **A formula row at rest** shows its name and its value (`Total  965`),
  or the value alone when it has no name. With the caret in it:
  `Total =SUM(ABOVE)` and a faint `→ 965`.
- **A link to a formula is a link**: it shows the name, as every link does,
  with the value in its tooltip. Nothing about links changes.
- **An inline formula shows its value**: "we have {=[[Left]]} left" reads
  "we have 1 240 left", and shows its formula while the caret is in it.
  The writer chooses with what is already there: a link for the name, an
  inline formula for the value, both for both ("[[Left]]: {=[[Left]]}").
- **Inside a formula**, a pill shows the name of what it links (a number
  row, which has none, shows its number), and while the caret is in the
  formula each pill's value shows faint after it, as Observable shows a
  cell's value under it.
- **In the file** an inline formula is `{=…}`, plain text to Org; to check
  against Org's macros (`{{{…}}}`) and against array constants (`{1;2}`)
  if they come later.

### The script runtime, explained

Draft 18 said Aleph would never embed a general-purpose language: formulas
would be its only code. The question is whether that holds for the half
that runs on demand.

- **Without a runtime**, a button or a rule is made of Aleph's own actions
  (make a row, move it, tag it, set a field, tick it), picked from a list.
  No code you write runs.
- **With one**, a code block in JavaScript (sandboxed) or Python (the
  Mac's own, or unkernel) runs when you click, reads and writes through the
  same actions, and can reach the web and files. More power, and more to
  secure and maintain.

The lean: decide after formulas ship, with a case that needs it.

### What one command registry asks

No reason against it, but four requirements:

- **Arguments, not focus.** A palette command acts on the focused row;
  the MCP, the API and a script have no focus, so each command takes what
  it acts on as arguments, and the palette passes the focus.
- **Some commands stay on screen** (open a tab, collapse, scroll): each
  says whether an outside caller may call it.
- **A contract.** Once scripts and MCP clients call a command, renaming or
  changing it breaks them: commands keep stable ids and change by
  addition.
- **Rule §11, per command.** A destructive one (empty the Trash) stays the
  palette's unless you allow it.

## Open questions

1. The script runtime: decided after formulas ship, with a case that needs
   it?
2. **For later, with real examples** (your word, 2026-12-01): a field set
   by a formula on the definition, for every tag that binds it, as `Set
   by` is today, or on one tag's binding, as a calculated column belongs to
   one Table?

## Outcomes

- **2026-12-01, first and second rounds**: nothing decided. Claude's
  leanings, for the record: formulas first (questions 1, 2: expressions in
  a row's text, infix, the outline for structure); results out of the
  file, a kept value written as a row (3); `=` alone on an empty row (5);
  unkernel not built on now, the script step behind a runner interface.
- **2026-12-01, third round**: your proposal, spreadsheet formulas and
  syntax as the base; Claude agrees, with Excel's Tables as the model for
  tags and fields, cell addresses, `INDIRECT`, `OFFSET` and serial dates
  left out, and Aleph's own evaluator held to OpenFormula by tests against
  LibreOffice. To confirm as a decision, with questions 2, 4 and 6.
- **2026-12-01, fourth round**: decided, by your answers:
  - spreadsheet formulas and syntax as the base, in a row's text (your
    answers build on it; the third round's question 2);
  - function names in English only, never translated;
  - a field referenced by its definition's id with its label,
    `[[id:…][Amount]]`, inside the spreadsheet's brackets;
  - an essentials set for the first stage (its list, question 11);
  - a formula acts the same on a row, in a field, and on a field for every
    block with it.
- **2026-12-01, fifth round**: decided, by your answers:
  - the file holds a formula, never its result;
  - a formula row is made by `=` typed alone on an empty row (or an empty
    value), and `Name =formula` names its value;
  - a calculated column's scope waits for real examples (question 9).
- **2026-12-01, sixth round**: decided, by your answers:
  - formulas are the first face, with the essentials as they stand;
  - the decimal mark and the argument separator: defaults from the Mac's
    locale, both workspace settings; the file writes `;`;
  - a list a formula reads leaves the formula out; `SUM` counts the rest;
  - candidates that don't fit the slot are hidden;
  - a bullet of its own for formula rows;
  - formulas inside a sentence, once name and value are settled;
  - one command registry (noted in `docs/plans/mcp-and-api.md`).
- **2026-12-01, seventh round**: decided, by your answers:
  - a name, a value or both, as the sixth round's lean has it: a formula
    row shows its name and value, a link shows the name, an inline formula
    shows the value, and inside a formula each link's value shows faint
    while the caret is in it;
  - no bullets by data type; the formula's bullet alone.
- **2026-12-01, scheduled**, at your word: formulas right after EA15, or
  beside it, ahead of the server, sharing and collaboration. In the
  roadmap as FX, five stages: FX1 the language (beside EA15, since it
  touches nothing EA15 changes), FX2 formula rows, FX3 picking and
  pointing, FX4 formulas in fields (its Decide first, question 2 above),
  FX5 formulas inside a sentence; then phase 3's N1 to N3 and phase 4's
  shared node, whose planning pass gains what a formula reading outside a
  shared node shows.

- **2026-12-01, FX1 planned and its questions answered**
  (`docs/plans/fx1-the-formula-language.md`, section 9), every lean at your
  word: a cycle is `#REF!`; where the spreadsheets disagree, LibreOffice's
  default rules; `%` after a value is in; dates never show as serials
  (`MIN` and `MAX` give dates, `SUM` skips them, a date multiplied is
  `#VALUE!`) and `SUMIF`'s two lists are of one length; grouped numbers in
  rows (`1.234,50`) read as numbers.

- **2026-12-02, FX2: the Mac works out the phone's values**, at your word
  ("Phone doesn't have editing yet. And it only reads a snapshot."). This
  replaces the fifth round's line that the phone runs the evaluator under
  JavaScriptCore: the snapshot carries each formula row's result, as it
  carries search results, and the phone draws it
  (`docs/plans/fx2-formula-rows.md`, 2.10). How the phone evaluates is
  M7's to plan, once it edits.

- **2026-12-01, FX1 shipped**, the language in `@aleph/shared`, held to
  LibreOffice. One thing the oracle showed, by the rule that LibreOffice's
  default decides: a boolean is 1 or 0 wherever it is compared, counted,
  matched or joined, so `TRUE&""` is "1" and a TRUE row counts in `SUM`.

The answers land here, dated, and each stage is planned from them.
