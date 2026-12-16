# Formulas read the nodes above them: PARENT, ANCESTOR and node[@Field] (backlog #1576)

Plan for `macedotavares/aleph-backlog#1576`. Planned 2026-12-16 on `claude/trusting-bell-j2qh2p` at c6865af (equal to `main`), root `package.json` version 0.1.74, `LOAD_VERSION` 40. Planner: Opus, high effort, in a cloud session, in place of the routing line's Fable, which was unavailable (it needed usage credits). Nothing was changed while planning but this file; a read-only probe of the statement the plan adds ran in the scratchpad (section 8).

Two answers were the user's (ASK FIRST, section 6), both given on 2026-12-16: 1, A, the link's rule; 2, yes, `#` opens the tags. The user accepted D2 and D3 the same day. Step 1 applies the first answer and step 5 the second. Every string in this plan is a draft: `docs/voice-and-words.md` says a cloud session drafts none and hands them to a session on the Mac, which passes them through the ux-writing skill before step 5.

The examples are invented: an `#invoice` tag with Unit price and Quantity, a `#meeting` tag with a Date, a `#project` with a Rate.

---

## 1. Goal and non-goals

### Goal

A formula reads the nodes above it, wherever it is written (a formula row, a value that is a formula, a property set by a formula, a sentence):

| Typed | Reads |
|---|---|
| `PARENT` | the node THIS sits under: `ANCESTOR(1)` |
| `ANCESTOR(3)` | the node three levels above THIS, counted up from THIS |
| `ANCESTOR(#meeting)` | the nearest node above THIS that carries #meeting, or a tag that extends it |
| `PARENT[@Unit price]` | that node's own Unit price |
| `[[Some row]][@Price]` | a linked node's own Price |
| `[@Price]`, `THIS[@Price]` | THIS's own Price (the first is the short form of the second) |
| `list[Total]` | Total across a list's rows, as today |

The picker offers `PARENT` and `ANCESTOR` with the other words, the tags inside `ANCESTOR(`, and the node's own properties after `PARENT[` and `ANCESTOR(…)[`. A value follows a move of THIS or of any node its read walked past, and, for the tag form, a tag added to or taken off those nodes or a change to the tag's Extends.

### Non-goals

- Nodes and lists as values (#1620). `PARENT` and `ANCESTOR` stand where a link stands; #1620 later makes them node values with no change to the stored form (D1).
- `ANCESTORS`, `SIBLINGS`, `DESCENDANTS`, `DAY` (#1620's tree words).
- A second argument naming another node, `ANCESTOR(2; [[Some row]])` (D3).
- The chip itself (#1562). Step 7 extends it if #1562 has landed; otherwise its content goes into #1562's plan (section 4, D16).
- No migration, no `LOAD_VERSION` change, no change to the snapshot's format, the phone, the MCP's tools or search: a load builds nothing new from a formula's text (D14).
- No version raise and no tag: a backlog item, as #1562's plan says of itself.

---

## 2. What a person sees: mocks

`▏` is the caret. A link is shown by its label. Before #1562 lands a reference shows as text and pills, as below; after it, as a chip (step 7).

### The item's own case

```
Invoice 7  #invoice                        Unit price 12 · Quantity 4
  Line: 3 hours at {=PARENT[@Unit price]} each

At rest     Line: 3 hours at 12 each
Today       there is no way to write it: [@Unit price] reads the line's own, empty
```

### Picking

```
1  type {=PA                 picker, Words:  PARENT   This formula’s parent
2  Enter                     {=PARENT▏
3  type [                    picker, Properties (Invoice 7’s own):  Unit price 12 · Quantity 4
4  Enter on Unit price       {=PARENT[@Unit price]▏  → 12        (the pick writes the @)

1  type =AN                  picker, Functions:  ANCESTOR(levels or tag)   Finds a node above this one, by levels or by a tag
2  Enter                     =ANCESTOR(▏            signature above:  ANCESTOR(levels or tag), the argument bold
3  type mee                  picker, Tags:  #meeting   3 nodes
4  Enter, type ) and [       =ANCESTOR(meeting)[▏   picker, Properties (the meeting’s own): Date · Attendees
5  Enter on Date, type +7    =ANCESTOR(meeting)[@Date]+7   → the meeting’s Date plus seven days
```

With ASK FIRST 2 answered yes, `#mee` at step 3 opens the same list on the tags alone.

### Moves, indents and clones

```
Planning call  #meeting           Date 18 December
  Actions
    Book the room
    Call the supplier             Due  =ANCESTOR(#meeting)[@Date]+7    → 25 December
                                  Next =ANCESTOR(2)[@Date]+1          → 19 December

Tab on "Call the supplier" (it moves under Book the room):
    Due   → 25 December           the tag form finds the meeting however deep the row sits
    Next  → 1                     ANCESTOR(2) is now Actions, which has no Date: empty, 0 in arithmetic
```

That is the item's own point: a count changes meaning when a row is indented, a tag doesn't. The e2e spec holds both lines.

A node in two places reads the ancestors of its first place, as `ABOVE` does, so it shows one value in both: a line cloned under Invoice 8 still reads Invoice 7's Unit price while its first place is under Invoice 7.

### In the Calendar

```
Friday, 18 December
  =PARENT            → the day's date (a link to a day yields its date)
  =ANCESTOR(2)       → December's month node
  =ANCESTOR(4)       → the Calendar
  =ANCESTOR(5)       → #REF!   Nothing is 5 levels above this node.
```

### Errors, on hover (drafts)

```
=PARENT[@Rate]           a value of a page that lives only in the Library                #REF!  This node is at the top, so it has no parent.
=ANCESTOR(5)             in a top row of a day                                           #REF!  Nothing is 5 levels above this node.
=ANCESTOR(#meeting)      under no #meeting                                               #REF!  No node above this one carries #meeting. Tag one, or move this node under one.
=ANCESTOR(0), (1.5)                                                                      #NUM!  ANCESTOR counts whole levels up, 1 for the parent.
=ANCESTOR(#meeting)      #meeting in the Trash                                           #REF!  A node this formula links to is in the Trash. Bring it back, or link another.
=ANCESTOR()                                                                              #VALUE!  A function here is given too many or too few values.
```

### The file

```
** Line: 3 hours at {=PARENT[@[[id:…][Unit price]]]} each
** Due =ANCESTOR([[id:…][meeting]])[@[[id:…][Date]]]+7
```

Plain Emacs shows `{=PARENT[@Unit price]}` and `=ANCESTOR(meeting)[@Date]+7`, each link followable. A rename of #meeting or of Date relabels the links; the formula reads the same nodes.

---

## 3. What the code holds today (read while planning)

- **The parser** (`packages/shared/src/formula/parse.ts`). `fieldAfter` takes `[` alone after an owner. Checked with a probe: `=THIS[@L]`, `=L[@L]` and `=CHILDREN[@L]` stop parsing at the `[@`; `=PARENT[L]` stops with `unlinked: PARENT` (#1563's words, "“PARENT” isn’t linked to a node or a tag"); `=ANCESTOR(2)[L]` stops at the `[`; `=parent` parses as a `name`, `#NAME?`. So `THIS[@Field]` is not valid stored text today.
- **What `X[Field]` means today** (`evaluate.ts`). `THIS[F]` is THIS's own F in every place. `CHILDREN[F]` and `ABOVE[F]` are F across rows; where one value is taken, `#VALUE!`. A link `L[F]` depends on the place: where one value is taken it is the node's own F (`fieldValue`); where a list is taken, F across its rows; where either is (SUM's arguments), across its rows when the node is plain text and no formula, else its own. `evaluate.test.ts`, "reads fields: its own, a node’s, and across a list", holds `=[[flat]][Price]` as 700, the node's own. The property picker after a link (`formula-field-candidates.ts`, `linked`) lists a node's own properties when it has no rows and writes `L[F]`; its rows' properties when it has some.
- **So the item's premise and #1620's body are half right.** They say nothing reads one other node's own property. The language does, where one value is taken; the picker offers it only for a node with no rows, and nothing offers a parent, which always has rows (THIS among them).
- **Places.** `firstPlace` (`services/formula-world.ts`) is the oldest live placement whose parent is neither the Library nor Favorites nor in the Trash; `ABOVE` reads beside it. The breadcrumbs (`services/breadcrumbs.ts`) differ: they prefer the Library's placement and stop at 15 levels. Root (`ROOT_BLOCK_ID`) is the parent of the anchors (Notebook, Library, Calendar, Tags, Properties, Favorites); no file holds it.
- **THIS** (`formula-fields.ts`, `selfOf`; `formula-inline.ts`): a formula row is itself; a value that is a formula is its own place when it has one, else its first live holder; a property's own formula is each node with the property; a sentence is its row, or a value's first holder.
- **The change sets** (`change-sets.ts`). A move names the moved block in `places`, and its parent and the new parent in `lists`; its descendants are not named. `block_tags` names the block in `tags` and the tag's name in `tagNames`. `tag_extends` names both ends as `tagBlock`, which reaches the keeper as `formulaTags`. A trashed or restored parent names its children's places.
- **The keeper.** `services/formula-kept.ts` is 999 lines; ESLint's `max-lines` is 1,000 (`eslint.config.mjs`). Any line it gains needs room made first (step 0). `formula-evaluating.ts` 476, `formula-fields.ts` 730, `formula-field-columns.ts` 464, `formula-world.ts` 356, `formula-field-candidates.ts` 236, `formula-inline.ts` 435; `formula-assist.ts` 671 in the window.
- **A sentence's cell** keeps the linked ids alone when an evaluation read nothing else (`formula-inline.ts`, `InlineCell.reads`): a read of the tree must count as something else, or the cell forgets it.
- **The oracle** (`formula/oracle/`) holds no `THIS`, `CHILDREN` or `ABOVE`: LibreOffice's flat sheet has no tree. FX4 2.10 said the same of property references.
- **Tags in a formula** are links to the tag's block, labelled with its name without `#` (`formula-candidates.ts`, `tagCandidates`): `SUM([[id:…][invoice]][[[id:…][Total]]])` in the file, `invoice[Total]` on screen.
- **#1562** is planned and not built; its answer is B, the word THIS as the chip's mark. Its scanner (`formulaFieldRefs`, planned in `packages/shared/src/formula/field-refs.ts`) reads an owner as a link or a word of `FORMULA_WORDS`, and `[@` with no owner.

---

## 4. Decisions

Each is settled unless section 6 asks it. The first nine are the item's leans.

**D1. Lean 1, ahead of #1620: confirmed.** `PARENT` and `ANCESTOR(…)` stand where a link to the node they find would stand, in every respect: where one value is taken, the node's value (a number row's number, a day's date, a formula's result, else its text); where a list is taken, its rows, THIS left out (`SUM(PARENT)` adds THIS's siblings); where either is, the link's rule; and its properties through `[@F]` and `[F]` (D10). #1620's node value is the same thing kept as a value; the stored text doesn't change.

**D2. ANCESTOR counts up from THIS (replaces lean 6).** Level 1 is the parent of THIS, whatever THIS is. For a formula row and a sentence that is the row's parent, as the item says. For a value that is a formula, THIS is already its holder while the value is placed nowhere (`selfOf`; a value also placed in the outline is THIS itself, and its parent there is level 1), so `PARENT` is the holder's parent. Lean 6 made `PARENT` the holder, which is THIS: `PARENT[@Unit price]` would read the same as `[@Unit price]`, and a line's Cost `=[@Hours]*PARENT[@Unit price]` would read the line's own empty price. For a property set by a formula, THIS is each node, so `PARENT` is each node's parent: `Cost =[@Hours]*ANCESTOR(#project)[@Rate]` works out each task's cost from its project's rate. One rule: the tree above THIS.

**D3. No second argument (replaces lean 2).** `ANCESTOR(2; [[Some row]])` needs a place that takes a node, which the picker, the fit rule and pointing don't have; #1620 builds node places, and with them a second argument or `ANCESTORS(x)`. A one-argument call stays valid then, so leaving it out now costs nothing later.

**D4. Several places (lean 3): confirmed.** Each step up is the node's first place by `firstPlace`'s rule: the oldest live placement outside the Library and Favorites whose parent is live. A node has one value wherever it is seen, as with `ABOVE`.

**D5. What counts as a level (lean 4: confirmed, and made exact).** Every node on the way counts: a day, its month, its year, the Calendar, the Notebook, a tag's block, a page. Root is no level: no file holds it and no surface shows it, so reaching it is the top. The Library and Favorites are no places (D4), so a page that lives only in the Library is a top, as its breadcrumb shows nothing above it. The walk stops after 100 levels, a guard against a placement loop; past it is the top. The tag form passes nodes that don't carry the tag, the Calendar's among them.

**D6. Errors (lean 5): confirmed, with three new whys.**
- `no-ancestor` (`#REF!`): the walk reached the top before n levels.
- `untagged` (`#REF!`): no node above carries the tag or one below it.
- `not-a-level` (`#NUM!`): n is below 1 or not whole. The spreadsheets' `OFFSET` and `INDEX` truncate a fraction; Aleph says so, since `ANCESTOR(1.5)` is a mistake and an error shows it.
- A tag in the Trash is the existing `trashed` (`#REF!`); a wrong count of arguments the existing `arguments` (`#VALUE!`); a count that isn't a number the existing `not-a-number` (`#VALUE!`).
- The item's drafts say "this row"; the glossary says node, and lists row among the words to avoid. The words (section 7) say node.

**D7. Lean 6** is D2.

**D8. Extends (lean 7): confirmed.** The tag form stops at a node carrying the tag or a tag at or below it by Extends, the set a tag's list in a formula reads (`formula-tag-lists.ts`, `NAMES` over `tag_lineage`) and a search's tag clause matches.

**D9. The stored form (lean 9): confirmed.** `PARENT` and `ANCESTOR` in capitals, English only; the canonical rewrite capitalises them as it does every word and function. A tag argument is a link to the tag's block, `ANCESTOR([[id:…][meeting]])`; the link is by id, so a rename keeps it, and the label follows as every link's does. `THIS[@F]`, `PARENT[@F]`, `ANCESTOR(…)[@F]` and `L[@F]` are new valid text; `[@F]` stays the short form of `THIS[@F]`, and the file keeps whichever was typed. `CHILDREN[@F]` and `ABOVE[@F]` stay a syntax error: neither names one node.

**D10. `[F]` without `@` after `PARENT` and `ANCESTOR`:** the link's rule today (section 6's ASK FIRST 1: A, your answer of 2026-12-16). Under every answer the picker writes the unmistakable spelling: `@` wherever the brackets read one node's own property (a place that takes one value), no `@` only where a list is taken.

**D11. The grammar.**
- `PARENT` joins `FormulaWord` and `FORMULA_WORDS`: a bare word, a positional word like `THIS`.
- `ANCESTOR(…)` parses as a call and is then made a node of its own, `{ kind: 'ancestor', args }` (`FormulaAncestorNode`), so a `[` or `[@` may follow it. Its arguments are any expressions; the evaluator reads them (D12).
- A field node gains `own?: true` for `[@`, and its `of` takes `FormulaAncestorNode` too. `[@F]` with no owner keeps its THIS word of zero width, `own: true`.
- `ANCESTOR` with no `(` stays a `name`, `#NAME?`.
- An existing formula holding the bare word `parent`, or a call `ancestor(…)`, was `#NAME?`; it now reads the tree and is written in capitals at its next save. No other text changes meaning.

**D12. The evaluator.** One step resolves any owner to a node id or an error, and every place then reads it as a link: a link its id; THIS `world.self`; PARENT `ANCESTOR(1)`; `ANCESTOR(arg)`: exactly one argument; a link argument asks the world by tag, and a link that is no tag's block is read as a value; any other argument is read as a value and taken as a count (`toNumber`, then whole and at least 1). `FormulaWorld` gains one method:

```ts
/** The node above `node` that `by` names, each step its first place (#1576): `levels` up, or the nearest carrying the tag block `tag`'s tag or one below it by Extends. */
ancestor(node: string, by: { readonly levels: number } | { readonly tag: string }): FormulaAncestor

export type FormulaAncestor = { readonly node: string } | { readonly none: 'top' | 'untagged' | 'not-a-tag' | 'gone' }
```

The world records what it walked (D13); `FormulaReads` doesn't change, as the keeper's world records its lists and holders today. One evaluation asks each `(node, by)` once (a map on the world).

**D13. What makes it run again.** A read records three sets on the world, kept in the evaluation's `Reads` as `ancestry`:
- `placed`: THIS and each node walked below the answer (`ANCESTOR(3)`: THIS and its first two ancestors; the tag form: every node below the one found, or all of them to the top). A change set naming one in `places` (it moved, it was cloned into an older place it can't be, its parent was trashed or restored) marks the formula stale.
- `tagged` (the tag form): each node whose tags were checked, the one found among them. A change set naming one in `tags` marks it stale.
- `lineage` (the tag form): the tag's block and the blocks at or below it by Extends, as read (`LINEAGE_BLOCKS`). A change set naming one in `formulaTags`, `blocks` or `places` (Extends changed, renamed, trashed, moved) marks it stale, as `tagListChange` reads a tag's list again.

The value or properties read on the node found travel as today, through `values`, `holders` and `defs`. The reverse maps live in a new `KeptAncestors` (`services/formula-ancestors.ts`, three `Readers`), which the keeper's `take` asks with the change set; a change set naming none of their keys costs Map lookups and no statement.

**D14. The file, the load, the phone, the MCP, search and labels.**
- The four file rules: no heading, drawer or placement line changes; the formula is text in the stored form, its links followable; Emacs reads `{=PARENT[@Unit price]}` and `=ANCESTOR(meeting)[@Date]+7` (section 2). `stored.test.ts` gains the new forms, so the escape finds no span in them.
- The load: the index keeps a formula's text and its links, both unchanged in kind; `labelOf` reads the same text. No migration and no `LOAD_VERSION`.
- The phone: the snapshot carries each value and each error's token and words as strings; the new whys reach it as words. No change to `snapshot.ts` or the Swift code. A phone running an older build draws them too.
- The MCP: `read_node` gives a value and an error's words from the keeper (`computedForApp`, `inlineFormulasOf`), which reads ancestors as every world does. No tool's text changes.
- Search and labels read a formula's plain text, `{=PARENT[@Unit price]}`; search finds it by `PARENT` as a word, never by its value. No change.

**D15. The picker.**
- `PARENT` joins the words the picker offers, in every place (it fits where a link fits). Its description: "This formula’s parent" (draft).
- `ANCESTOR` is offered with the functions, in every place, and writes `ANCESTOR(` with the caret inside, as a function does. Its signature, `ANCESTOR(levels or tag)`, lives beside `FORMULA_SIGNATURES` in a list the hint and `formulaSlotAt` read, with no `run`.
- Its argument takes a new `FormulaTakes`, `'level'`: what a number place takes (numbers and formulas) and the tags, under Tags as today. `fitAs` and `formula-fit-sql.ts` learn it.
- After `PARENT[`, `ANCESTOR(…)[`, `THIS[` and a link's `[`, where the place takes one value, the list is that node's own properties with its values, and the pick writes the `@` (as `[` alone does for THIS since #1556). Where a list is taken, the list's rows' properties, as today. `FormulaCaret.field` gains `own: boolean` and its `of` gains `'parent'` and `{ ancestor: { levels } | { tag } | null }` (null when the argument isn't one literal count or one link); the main process resolves THIS as `formula_fields` does today and walks up from it.
- When there is no such node, the list says so in the error's words without its token, and the formula shows the error once it is closed.
- In a property's own formula, `PARENT[` and `ANCESTOR(…)[` list every property, with no value, since each node's parent differs (as `CHILDREN[` does there today).
- Pointing is unchanged: a press links the node pressed, a parent included, as a link. ANCESTOR's argument takes a press on a number row; a tag can't be pointed at (spec §6.8, Not built).

**D16. The chip, and #1562.** #1576 doesn't need #1562; the two land in either order.
- If #1562 lands first, step 7 here extends its scanner and DOM: owners `PARENT` (`of: 'parent'`) and `ANCESTOR(…)` (`of: 'ancestor'`, the owner span from `ANCESTOR` to its closing `)`, the pills inside drawn as pills), and `[@` after any owner but `CHILDREN` and `ABOVE`, with `FieldRef.own`.
- If #1576 lands first, the main session adds the same to #1562's plan, steps 1 and 2, before its executor starts.
- The chip reads owner, then property, in both forms: `⟦PARENT │ Unit price⟧`, `⟦ANCESTOR(meeting) │ Date⟧`, `⟦ANCESTOR(2) │ Date⟧`, and `THIS[@Price]` as `[@Price]`, `⟦THIS │ Price⟧` under #1562's answer B. `X[@F]` and `X[F]` draw alike, as #1562 already draws `THIS[F]` and `[@F]` alike: the picker writes `@` only where one value is taken (D10), so where the chip stands says which. #1620, where `=L[F]` could be a list shown under its row, may add a mark for one of the two; the wrapper carries `data-field-own` from step 7 so that is one CSS rule.
- The whole `ANCESTOR(2)` sits inside the chip, as a link owner does: to change the count, Backspace takes the chip and the picker writes it again in a few keys. Splitting the owner out of the chip was weighed and left: the caret could then stand between `)` and the chip, and a key typed there breaks the reference.

**D17. The statements.** One statement reads a chain: a recursive CTE over `placements` that takes each node's first place by `firstPlace`'s rule, stopping at n levels, at Root, at 100 levels, or, for the tag form, at the first node whose `block_tags` holds a name of the tag's lineage (the names read in the same statement, from `tag_lineage`). A computed column's batch reads its rows' chains in one statement for the batch, beside its slots (`formula-field-columns.ts`), when the property's formula holds an ancestor read with a literal count or a tag link. Section 8 has the numbers.

---

## 5. The world, the keeper and the window, file by file

`packages/shared`:
- `types/formula.ts`: `FormulaWord` gains `'PARENT'`; `FormulaAncestorNode`; field `own?: true` and `of` widened; `FormulaWhy` gains `no-ancestor`, `untagged`, `not-a-level`; `FormulaTakes` gains `'level'`; `FormulaWorld.ancestor` and `FormulaAncestor`; `FormulaCaret.field` gains `own` and the new `of` members; `formula_fields`' answer gains `missing` (below).
- `formula/parse.ts`, `canonical.ts` (ANCESTOR a known name), `evaluate.ts`, `values.ts` (the three errors in `ERRORS`), `words.ts` (the whys' words; `ErrorDetail.levels` and `.tag` from the first `PARENT` or `ANCESTOR` of that form in the tree, as `unknown-name` names the first unknown word; `FORMULA_WORD_WORDS.PARENT`; `FORMULA_FUNCTION_WORDS.ANCESTOR`; `ancestorMissingWords`, shared by an error and the picker's empty list), `functions.ts` or a new `references.ts` (ANCESTOR's signature with no `run`, and the lookup the hint and the slot read), `fit.ts` (`PARENT` and `ANCESTOR` fit every place; `'level'`), `slot.ts` (the field frame's owner and `own`; ANCESTOR's call frame), `test-world.ts` (`TestNode.parent`, `.tags`, a spec's tag lineage, and `ancestor`).

`packages/desktop/electron/main/services`:
- `formula-world.ts`: `readAncestor(db, node, by)` and `readAncestorsOf(db, nodes, by)`, the one statement and its batch.
- `formula-evaluating.ts`: `Evaluating.ancestor`, recording `placed`, `tagged`, `lineage`; `restart` clears them; a column's batch answers from what it read ahead.
- `formula-ancestors.ts` (new): `KeptAncestors`, its three `Readers`, `index(id, ancestry, add)` and `take(changes, mark)`.
- `formula-kept.ts`: holds a `KeptAncestors`, indexes `ancestry` with the other reads, calls its `take`; `sizes()` counts it.
- `formula-fields.ts`: `Reads` gains `ancestry?`; `formula-inline.ts`: a cell that read the tree keeps its whole `Reads`; `formula-field-columns.ts`: the batch's chains read ahead.
- `formula-field-candidates.ts`: the `own` and ancestor owners, and `missing`; `formula-fit-sql.ts` and `formula-candidates.ts`: `'level'`.
- `services/README.md` is unchanged (its Exports line names other functions); `docs/repo-map.md` is regenerated if its check asks.

`packages/desktop/src`:
- `lib/formula-assist.ts`: the `PARENT` and `ANCESTOR` rows, `lead` from `field.own` (replacing `afterThis`), `placeKey` for the new owners, the empty list's words from `missing`; `lib/formula-ipc.ts`: `formulaFields` passes `own` and returns the new answer; `lib/trigger-query.ts`: `#` (ASK FIRST 2).

---

## 6. ASK FIRST (answered 2026-12-16)

Both answered by the user on 2026-12-16: question 1, **A, the link's rule**, after the worked example of an invoice whose own Total is 450 and whose lines' Totals are 300 and 180 (`=PARENT[Total]` 450, `=SUM(PARENT[Total])` 480); question 2, **yes**. The sections below are kept as they were asked.

### 1. What `PARENT[Total]` means, with no `@`

**What is being decided, and why now.** `[@Total]` reads one node's own Total; `list[Total]` reads Total across a list's rows. `PARENT` and `ANCESTOR` name a node that also has rows. Today a link's `[Total]` already means two things by where it stands, and the new words have to follow one rule from the first day. It decides what the evaluator does in step 1.

**What each option means.** The example: `Invoice 7` has a Total of its own, and its line rows each have a Total too.

| | `=PARENT[Total]` in a line | `=SUM(PARENT[Total])` | `=[[Invoice 7]][Total]` (exists today) | `=THIS[Total]` (exists today) |
|---|---|---|---|---|
| A, the link's rule | Invoice 7's own Total | the lines' Totals, THIS left out | as today: its own | as today: its own |
| B, strict for all | `#VALUE!`: a list where one value goes | the lines' Totals | changes to `#VALUE!` | changes to the lines' Totals across THIS's rows |
| C, strict for the new words only | `#VALUE!` | the lines' Totals | as today | as today |

**A scenario.** You type `=PARENT[Total]` by hand, forgetting the `@`. Under A you get the invoice's Total, as you meant. Under B and C you get an error that tells you to write `[@Total]`. Later, #1620 lets a formula's value be a list shown under its row: under B, `=PARENT[Total]` would then show the lines' Totals.

| | For you | To build | Can break | Later |
|---|---|---|---|---|
| **A, the link's rule** | Nothing you wrote changes. `PARENT` behaves exactly as a link to the parent. The picker writes `@` for one value, so what it writes is unambiguous. | Nothing beyond the item. | A hand-typed `PARENT[Total]` in a SUM reads the rows, where the person may have meant the parent's own. The picker never writes it there. | #1620 decides the rule for links and the words together; the formulas it might change are only those typed by hand, since the picker writes `@`. |
| **B, strict for all** | One rule everywhere, the cleanest. Formulas in your files that read `[[Node]][Total]` or `THIS[Total]` as one value change. | A one-time rewrite of those formulas to `[@…]`, saved to your files at the first open, before the new rule reads them; its own tests and walk. | A formula the rewrite misses changes its value silently. | #1620 inherits a clean rule. |
| **C, strict for the new words only** | New words strict, old forms as they were. | Nothing beyond the item. | `PARENT[Total]` and `[[Invoice 7]][Total]` mean different things though they name the same node. | #1620 must still settle links, and C's split stays visible until it does. |

**Recommendation: A.** It changes nothing you wrote, makes `PARENT` exactly a link that needs no typing (lean 1), and the picker's spelling keeps the stored text clean, so #1620 can move to B with little to rewrite if it wants lists as values.

**The from-scratch view.** B is the design from scratch; A defers it to #1620, which needs the rule anyway, and keeps it cheap by having the picker write the strict spelling from now on.

Picker labels: "The link's rule" (nothing changes; one node's value where one value goes), "Strict everywhere" (one rule; your formulas rewritten once), "Strict for the new words" (old forms kept; two rules).

### 2. `#` in a formula, for a tag

**What is being decided.** Spec §6.8 says `#` types as a character inside a formula. You wrote `ANCESTOR(#meeting)`; with no change, typing `#` there gives "This formula can’t be read from “#meeting)”", and the tag is found by typing `mee` instead. It decides step 5's last part.

| | For you | To build | Later |
|---|---|---|---|
| **Yes: `#` opens the tags where a tag fits** (ANCESTOR's argument, and a list's place such as `SUM(`) | `#mee` lists the tags alone, as `@` lists the nodes alone; the pick replaces `#mee` with the tag. Same gesture as everywhere else in Aleph. | The `@` query's code takes `#` too, asking for tags alone; one channel argument. | A `#` where no tag fits still types as a character. |
| **No** | Type the tag's name; the picker lists it under Tags. | Nothing. | The same can be added later. |

**Recommendation: yes.** Every other place in Aleph makes a tag with `#`, and the item's own notation is `ANCESTOR(#meeting)`.

---

## 7. Words (drafts, for the ux-writing skill on the Mac)

| Where | Draft |
|---|---|
| `no-ancestor`, n = 1 | This node is at the top, so it has no parent. |
| `no-ancestor`, n known | Nothing is {n} levels above this node. |
| `no-ancestor`, n worked out | Nothing is that many levels above this node. |
| `untagged` | No node above this one carries #{tag}. Tag one, or move this node under one. |
| `not-a-level` | ANCESTOR counts whole levels up, 1 for the parent. |
| Word row, PARENT | This formula’s parent |
| Function row, ANCESTOR | Finds a node above this one, by levels or by a tag |
| Signature | `ANCESTOR(levels or tag)` |
| Property picker, no such node | The same sentence as the error, with no token. |

`{n}` follows the workspace's marks; `{tag}` is the tag's name. Each joins `docs/copy-audit.md`. The words live in `formula/words.ts` (the area's rule).

---

## 8. Efficiency

**The probe** (read-only, in the scratchpad: an in-memory SQLite 3.53.4 under Node 22 in the cloud container, with `placements`, `blocks`, `trash` and `block_tags` and the index's two placement indexes; a Calendar of three years and rows 5 deep under a `#meeting` in each day; 2,000 runs each). One statement each, at both sizes:

| Read | 100,000 blocks | 1,000,000 blocks |
|---|---|---|
| `PARENT` | 5.2 µs | 5.9 µs |
| `ANCESTOR(5)` | 11.9 µs | 12.2 µs |
| The whole chain to the top (10 levels) | 18.2 µs | 20.7 µs |
| `ANCESTOR(#meeting)`, found 5 levels up | 21.1 µs | 23.8 µs |
| A tag no node above carries, to the top | 37.6 µs | 39.6 µs |
| A batch of 64 rows, `PARENT` each | 126 µs (2.0 µs a row) | 138 µs (2.2 µs a row) |
| A batch of 256 rows, `ANCESTOR(3)` each | 1.29 ms (5.0 µs a row) | 1.40 ms (5.5 µs a row) |

The plan searches `uq_placements_block_parent` for each step (the query plan says so), so the cost follows the depth and never the workspace's size.

**The lines** (the Mac measures them in step 4, `ALEPH_PERF=1`, in `formula-perf.test.ts` and `formula-perf-fields.test.ts`, and they join `docs/efficiency-audit.md` as a section of their own):

| Line | Statements, 100,000 and 1,000,000 | Line held |
|---|---|---|
| A formula reading `PARENT[@Unit price]` worked out | the same formula reading a link, plus 1 | plus 1 statement and 0.1 ms |
| `ANCESTOR(#meeting)` worked out, the tag 5 levels up | plus 1 | plus 0.2 ms |
| A write naming no node a chain read holds (a digit typed in a row) | plus 0 | 0 statements more |
| A row moved (Tab) that no chain read holds | plus 0 | 0 |
| A page moved with 1,000 formulas under it whose tag reads walk past it | 1,000 chain statements, plus the evaluations' own | 60 ms, the main process's one turn; equal statements at both sizes |
| A tag added to a node 1,000 such formulas checked | the same | the same |
| Extends changed on the tag those 1,000 formulas read | the same | the same |
| A property set by `=[@Hours]*ANCESTOR(#project)[@Rate]` over 100,000 carriers, worked out | one more statement a batch of 64 | 3 µs a row more than the same column with a link in its place, in the keeper's 8 ms slices |
| The first snapshot with that property, a node added | as FX4's line | 5 µs (FX4's line is 3 µs for `[@Price]*[@Qty]`) |
| The keeper's heap for 10,000 formulas each walking 5 levels | — | 100 bytes a node walked, read through `sizes().ancestors` |

**If the move line misses**, step 3 adds the fallback: before a take works out its stale formulas, those whose parse holds an ancestor read with a literal count or a tag link have their chains read 256 to a statement (`readAncestorsOf`), and their evaluations answer from that. The probe puts 1,000 chains at about 6 ms that way. It is left out of the first build because it adds lines to `formula-kept.ts`, which has none to spare.

**Measured on the Mac** (2026-12-16, `ALEPH_PERF=1`, `services/formula-perf-ancestors.test.ts`; the section in `docs/efficiency-audit.md` has the table). Every line held at both sizes, with equal statements: `PARENT` 3 statements, the same as a link (0.16 and 0.11 ms); `ANCESTOR(#project)` 4, one more than a link (0.15 ms); a digit and an unheld move, none; the page move 28.1 and 38.6 ms, the tag added 26.1 and 27.6 ms, Extends 24.6 and 25.9 ms, each about 1,000 statements; the heap 79.5 and 81.2 bytes a node walked; the column 2.38 µs a row more than with a link, once a parent's chain was shared among its children (5 µs before). The snapshot line reads the same columns and was not measured on its own. The fallback for the move line was not needed.

**The rules this keeps** (`docs/efficiency-audit.md`): no statement reads a table whole; a write that names nothing a formula reads runs none; the counts are equal at 100,000 and 1,000,000 blocks.

---

## 9. States and motion

No new primitive and no new token. The picker's rows are D150's word and function rows; the property picker's empty list is D150's `EmptyState size="list"`; an error is FX2's token with its words on hover; the chip is #1562's (step 7). No design-system row unless step 7 runs, which extends #1562's.

| State | What shows | Motion |
|---|---|---|
| `PARENT` and `ANCESTOR` in the picker | A word row and a function row, with their descriptions | The picker pops and leaves as D150's; the list narrows at once (rules 1, 6) |
| Inside `ANCESTOR(` | The signature above, its argument bold; Tags in the list | At once with the key (rule 1) |
| After `PARENT[` | The parent's properties, its values in the value column | As D150 |
| No node there | The error's words in the list's empty state | At once |
| A value | The value, as every formula's | In place at once |
| Pending | `…` | At once |
| An error | Its token, its words on hover | At once |
| A move that changes it | The new value lands with the change set | In place at once, never travelling (rule 1: values don't move) |
| Reduced motion | The same | Nothing moves in any state |

---

## 10. Steps

Each step is one commit with the hooks, on the item's branch. Before each helper, `pnpm find-similar <words>` from the repo root; planning found `firstPlace`, `walkAncestors`, `ancestorsOf` (`related.ts`), `readTagColumns`' `NAMES` and `LINEAGE_BLOCKS`, `Readers` and `tagListChange` to reuse or follow, and no chain read that takes the first place at each step.

### Step 0. Make room in the keeper

Files: `services/formula-kept.ts`, `services/formula-evaluating.ts`.

- `setReads` and `indexMore` share one private `index(id, reads, add)`.
- The `Reads` an evaluation recorded is built by `Evaluating.readsOf(values, clock)`, so `evaluate` passes one call where it builds the object.
- No behaviour changes. `formula-kept.ts` ends at 990 lines or fewer.

Check: `pnpm test:guarded electron/main/services/formula-kept.test.ts electron/main/services/formula-fields.test.ts electron/main/services/formula-inline.test.ts` passes, unchanged; `wc -l` as above.

### Step 1. The language (shared)

Files: section 5's `packages/shared` list. Tests first; each fails before its code.

- `parse.test.ts`: `PARENT` as a word, any case; `PARENT[@L]`, `PARENT[L]`, `THIS[@L]`, `L[@L]`, `ANCESTOR(2)`, `ANCESTOR(L)[@L]`, `ANCESTOR(1+1)[@L]` with their spans; `CHILDREN[@L]`, `ABOVE[@L]`, `ANCESTOR(2)[@L` and `[@L][@L]` stop; `ANCESTOR` alone is a `name`; every existing case unchanged.
- `canonical.test.ts`, `stored.test.ts`, `shown.test.ts`: `parent[@L]` and `ancestor(2)` written in capitals; the escape round trip with the new forms at both marks.
- `evaluate.test.ts`, on the test world given parents and tags: `PARENT[@price]`; `ANCESTOR(2)`; `=PARENT` a parent's value and a day's date; `SUM(PARENT)` the siblings, THIS left out; `ANCESTOR(L)` with L a tag, the nearest carrier; a tag extending it found; past the top `#REF! no-ancestor`; `ANCESTOR(0)`, `(-1)`, `(1.5)` `#NUM! not-a-level`; `ANCESTOR()` and `ANCESTOR(1;2)` `arguments`; a link to a number row giving the count; a link to a text node `not-a-number`; a tag gone `trashed`; `L[@price]` with L a node with rows, its own; and ASK FIRST 1's answer: under A, `PARENT[price]` where one value is taken is the parent's own and in SUM its rows'.
- `words.test.ts`: each why's words, with the count and the tag named from the first matching node, and the words for a worked-out count.
- `slot.test.ts`: `=PARENT[` gives `field.of 'parent'`, `own: true`; `=SUM(PARENT[` `own: false`; `=ANCESTOR(` gives ANCESTOR's call and a `'level'` place; `=ANCESTOR(2)[` and `=ANCESTOR(L)[@` give their owners; `=ANCESTOR(1+1)[` gives `null`.
- `fit.test.ts`, `functions.test.ts`, `signature-parts.test.ts`: `PARENT` and `ANCESTOR` offered in every place; `'level'` takes numbers, formulas and tags; ANCESTOR's signature and its argument's `takes`.
- No oracle entry: LibreOffice has no `PARENT` or `ANCESTOR`, and no tree.

Check: `cd packages/shared && pnpm exec vitest run src/formula` passes; `pnpm typecheck` from the root lists only the desktop's callers of the widened types, fixed in step 2.

### Step 2. The read and the keeper (main)

Files: `formula-world.ts`, `formula-evaluating.ts`, new `formula-ancestors.ts` and `formula-ancestors.test.ts`, `formula-kept.ts`, `formula-fields.ts`, `formula-inline.ts`, the services folder's tests.

- `readAncestor` (D17), and `Evaluating.ancestor` recording `placed`, `tagged` and `lineage` (D13).
- `KeptAncestors` and its `take`; the keeper calls it after `takeNamed`, with `changes.places`, `changes.tags`, `changes.blocks` and `changes.formulaTags`.
- `InlineCell` keeps the whole `Reads` when `ancestry` holds anything.

Tests:
- `formula-ancestors.test.ts`, on a database: the first place at each step; the Library and Favorites skipped; a parent in the Trash skipped; Root no level; a day, its month, its year and the Calendar as levels; the guard at 100; the tag form by lineage, a tag extending it found; the statements counted, one a read, equal with a workspace of 1,000 and of 100,000 blocks.
- `formula-kept.test.ts`'s walk gains formulas reading `PARENT[@…]`, `ANCESTOR(n)` and `ANCESTOR(#tag)[@…]` among its rows, and steps that move rows and their ancestors (Tab, Shift+Tab, a move to another page), clone a node, trash and restore an ancestor, tag and untag ancestors, and toggle Extends. Every kept value equals a keeper built from scratch after each step. It fails with `KeptAncestors`' lookup taken out of `take`.
- `formula-fields.test.ts`'s walk gains a property set by `=[@Hours]*ANCESTOR(#project)[@Rate]` and a formula value `=PARENT[@Unit price]*2`, with the same steps.
- `formula-inline.test.ts`: a sentence `{=PARENT[@Unit price]}` in a line; the line moved under another invoice changes it; its cell keeps the tree's reads.
- `connection-formula.test.ts`: `read_node` gives the sentence's value.

Check: `pnpm test:guarded` with those files and `formula-world.test.ts`, `formula-columns.test.ts`, `views.test.ts`, `land-changes.test.ts`; `formula-kept.ts` at 1,000 lines or fewer, no suppression.

### Step 3. A computed column's batch

Files: `formula-field-columns.ts`, `formula-evaluating.ts` (`RowEvaluating` answers from the batch), `formula-world.ts` (`readAncestorsOf`), their tests.

- When a property's formula holds `PARENT` or `ANCESTOR` with a literal count or a tag link (`ancestorReadsOf(parsed)`, a walk of the tree in shared), its batch of rows reads their chains in one statement beside their slots.
- Test: the column's values equal those worked out a row at a time; the statements are one more a batch, equal at two sizes.

### Step 4. The numbers

Files: `formula-perf.test.ts`, `formula-perf-fields.test.ts`, a `describe` each.

The Mac runs them (`ALEPH_PERF=1`) against section 8's lines. A miss on the move line brings section 8's fallback into this step; any other miss is a stop (section 13).

### Step 5. The picker

Files: `formula-field-candidates.ts`, `formula-fit-sql.ts`, `formula-candidates.ts`, `ipc/registry.ts`, `src/lib/formula-ipc.ts`, `src/lib/formula-assist.ts`, `src/lib/trigger-query.ts`, their tests.

- `formula_fields({ self, of, own, query })` answers `{ fields, missing? }`: for `own`, the node's own properties with values; else the rows'; `missing` when no node is there.
- `formula_candidates` with `takes: 'level'` gives numbers, formulas and the tags; the SQL prefilter admits every node `fitAs` keeps (`picker-hits.test.ts`).
- The window: `PARENT` and `ANCESTOR` rows (`FORMULA_WORD_WORDS`, `FORMULA_FUNCTION_WORDS`); a pick of ANCESTOR writes `ANCESTOR(`; `lead` is `@` when `field.own` and no `@` was typed; the empty list's words from `missing`.
- ASK FIRST 2, yes: `formulaAtQuery`'s rule takes `#` where a tag fits, and the picker asks for tags alone.

Tests: `formula-field-candidates.test.ts` (`'parent'` own with values; an ancestor by count and by tag; `missing`; in a property's own formula every property; statements equal at two sizes); `formula-candidates.test.ts` (`'level'`); `formula-assist.test.ts` (the two rows; `[` after PARENT where one value goes writes `@`; in SUM it doesn't; ANCESTOR's pick and signature; the empty list's words; `#` if yes); `trigger-query.test.ts` if yes.

### Step 6. The e2e spec

File: new `packages/desktop/e2e/formula-ancestors.spec.ts`, its fixture written in the spec as `formula-fields.spec.ts` writes its own. Each test fails on a build without steps 1 to 5.

1. A line under `Invoice 7 #invoice` (Unit price 12): `{=PA`, Enter, `[`, Enter on Unit price, `}`: the row reads 12 at rest; the file holds `{=PARENT[@[[id:`.
2. The line moved under Invoice 8 (Unit price 10) by Move to: 10; Cmd+Z: 12.
3. Under `Planning call #meeting` (a Date), in `Actions` after `Book the room`, a task whose Free properties Due and Next hold the formulas `=ANCESTOR(#meeting)[@Date]+7` and `=ANCESTOR(2)[@Date]+1`: Tab on the task keeps Due and turns Next to 1; Shift+Tab brings Next back.
4. Errors' words on hover: `=ANCESTOR(5)` in a day's top row; `=ANCESTOR(#meeting)` under no meeting; `=ANCESTOR(0)`.
5. `#meeting` added to a node above a formula that showed `#REF!`: the value lands with no reload. Renamed to #call: the value stands, the file's label follows.
6. A property Cost set by `=[@Hours]*ANCESTOR(#project)[@Rate]`: each task's Cost; the project's Rate changed: every Cost follows.
7. The picker's ARIA: the PARENT and ANCESTOR options' names; after `PARENT[` the options are the parent's properties with values.
8. `=PARENT` in a day's row shows the day's date.
9. ASK FIRST 2, yes: `ANCESTOR(#mee` lists the tags alone.

Check: the scratch build and the e2e command in section 11, this spec with `formula-fields`, `formula-picker`, `formula-pointing`, `formula-rows` and `formula-in-a-sentence`.

### Step 7. The chip (only once #1562 has landed)

Files: `packages/shared/src/formula/field-refs.ts` and its test, `src/lib/formula-field-dom.ts` and its test, `e2e/formula-field-chips.spec.ts`.

- The scanner's owners and `own` (D16); the scanner and the parser agree on every new sample that parses.
- `data-field-of` takes `parent` and `ancestor`; the wrapper carries `data-field-own`.
- The chip spec gains `PARENT[@Unit price]` and `ANCESTOR(meeting)[@Date]` drawn as one chip each, Backspace taking each whole, and the pixel check of #1562's spec test 9 on a PARENT chip.

If #1562 hasn't landed, this step is skipped and the main session moves its content into #1562's plan.

### Step 8. Docs and the commit that ships it

In the same commit as the last step:
- **spec §6.8**: What it reads gains `PARENT` and `ANCESTOR` (D1, D2, D4, D5, D8) and `node[@Field]` (D9); References says `[@Price]` is `THIS[@Price]` written short and `[[Some row]][@Price]` reads that node's own; the words the picker offers gain `PARENT` and `ANCESTOR`; the errors gain the three; `PARENT` leaves the "Later" list (`SIBLINGS` stays); with ASK FIRST 2 yes, "`#` types as a character inside a formula" becomes the tag gesture.
- **`docs/engine.md`, Formulas**: a bullet "**Ancestors** (#1576, `docs/plans/formula-ancestors.md`)": the first place at each step, Root and the Library, the guard; `FormulaWorld.ancestor` and the one statement; what each read records and what stales it (`KeptAncestors`); the column's batch; the tests that hold it. The area's rules gain: a formula that reads the tree is held by `formula-kept.test.ts`' walk with moves, tags and Extends.
- **`docs/efficiency-audit.md`**: "Formulas reading the nodes above them (#1576), measured <date>", section 8's lines with the Mac's numbers.
- **`docs/copy-audit.md`**: section 7's strings as passed by the skill.
- **`docs/design-system.md`**: only if step 7 ran, #1562's row gains the two owners.
- This plan gains "As built".

Then the commands of section 11 and the Try it walk of section 12 on the scratch build by an agent. The commit: `feat(formula): PARENT and ANCESTOR read the nodes above a formula, and node[@Field] one node's own property (backlog #1576)`, its body ending `Closes macedotavares/aleph-backlog#1576`. No version raise and no tag. The main session pushes, posts the `Status:` comment and rebuilds the user's Aleph.

---

## 11. Verification

| Command | Where | Expect |
|---|---|---|
| `pnpm exec vitest run src/formula` | `packages/shared` | every file passes |
| `pnpm test:guarded <the files each step names>` | `packages/desktop` | pass; never plain `pnpm test` |
| `pnpm typecheck` | root | no error |
| `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js <each touched file>` | root | no new finding, no `eslint-disable` added |
| `pnpm check:ratchet`, `pnpm check:readmes` | root | pass; no counter above its ceiling |
| A scratch build, then the e2e command, as `docs/testing.md` writes them | `packages/desktop` | step 6's spec and the five formula specs pass, `env -u ELECTRON_RUN_AS_NODE`, never into `release/` |
| `ALEPH_PERF=1` runs of step 4 | the Mac | section 8's lines |
| `git diff --stat` | root | no migration, no `load-version.ts`, no `snapshot.ts`, no Swift file |

The full unit suite runs once, after asking, as `docs/testing.md` says.

---

## 12. Try it (an agent walks these on the scratch build first and corrects any step to what the build does; then they go to you)

1. On today's page type `Invoice 7 #invoice`, give #invoice the properties Unit price and Quantity (Number), and set Unit price 12.
2. Under Invoice 7 type `Line: 3 hours at {=PA`. Expect: the picker offers PARENT, "This formula’s parent". Press Enter, type `[`. Expect: Unit price with 12 and Quantity. Press Enter, then `}`. Expect: the row reads "Line: 3 hours at 12 each" once the caret leaves.
3. Make `Invoice 8 #invoice` with Unit price 10, and move the line under it (Move to…). Expect: 10. Press Cmd+Z. Expect: 12.
4. Make `Planning call #meeting` with a Date, a row `Actions` under it, and under that `Book the room` and a task, `Call the supplier`. Give the task a Free property Due, and type in its value `=ANCESTOR(` then `mee`. Expect: #meeting under Tags. Enter, `)`, `[`, Enter on Date, `+7`, Esc. Expect: the meeting's Date plus seven days.
5. Press Tab on the task, which moves under Book the room. Expect: Due unchanged.
6. In a day's top row type `=ANCESTOR(5)`. Expect: `#REF!`, and on hover "Nothing is 5 levels above this node."
7. Open the workspace's file for Invoice 7 in a text editor. Expect: `{=PARENT[@[[id:…][Unit price]]]}`.

---

## 13. Risks and stop conditions

Stop and report, with what was seen, when:

1. `formula-kept.ts` can't stay at 1,000 lines without a suppression or a `ratchet:` commit.
2. Any existing parse, canonical or stored sample changes its tree or its text, beyond `parent` and `ancestor` read as the new words.
3. The keeper's walk differs from a fresh keeper at any step and the cause isn't a missing stale rule of D13.
4. Section 8's lines miss after the fallback: the move line past 100 ms with the ahead read, the column past 3 µs a row more, the snapshot past 5 µs a node.
5. A change set turns out not to name the children of a trashed or restored ancestor in `places` (the walk tells): D13 then needs the trash's own name, and the plan comes back.
6. #1562's chip has landed with a scanner shape step 7 can't extend without changing what #1562's tests hold.
7. The work needs a file outside section 5's list in `packages/org`, `packages/api`, the snapshot or the phone.

Known limits, accepted: the error's words name the first `PARENT` or `ANCESTOR` of that form in the formula, so a formula with two that fail differently names the first; a count worked out by an expression reads "that many levels"; the guard of 100 levels treats a deeper outline as reaching the top.

---

## 14. What reading could not settle, and what was found on the way

- The Mac's numbers for section 8; the probe ran in the cloud on an in-memory database.
- The strings, which a session on the Mac passes through the ux-writing skill.
- Whether a trashed ancestor names its children in `places` in every path (the change-set comment says "a parent trashed or restored"; stop condition 5).
- How a tag's link reads in a formula: the file and the pill hold the name without `#`, so `ANCESTOR(meeting)` may read as a node named meeting. Drawing a tag's link in a formula with its `#` is a window-only follow-up, for the main session to file if it agrees.

Found while planning, for the main session:
- #1620's body says `[[Node]][Field]` reads across rows, so nothing reads one node's own property. The evaluator reads a node's own property where one value is taken (section 3), and the picker offers it for a node with no rows. #1620's plan starts from that.
- #1562's plan names its design-system row D154; D154 to D157 have been used since, so it becomes D159.
- `docs/plans/programmability.md`, fourth round, says `[@Price]` is `THIS[Price]` written short; the answer of 2026-12-15 makes it `THIS[@Price]`. A plan is history; spec §6.8 gets the current rule in step 8.

---

## 15. Open questions

None left. Answered 2026-12-16 by the user:

1. ASK FIRST 1, what `PARENT[Total]` means with no `@`: **A, the link's rule.**
2. ASK FIRST 2, `#` for a tag in a formula: **yes.**
3. The two replaced leans, D2 (`PARENT` in a value that is a formula is the holder's parent) and D3 (no second argument until #1620 builds node places): **accepted.**

---

## 16. As built (2026-12-16)

Built as planned, steps 0 to 8, in five commits on main. What differs:

- **The perf lines** live in a file of their own, `services/formula-perf-ancestors.test.ts`, which `pnpm test:perf formula-perf` picks up. The two files section 8 named are near the file-length ceiling.
- **The chain statement shares a parent's chain** among its children (`first(...) AS MATERIALIZED`, the tag's state read once), which brought the column from 5 µs a row more to 2.4 µs. Stop condition 4 did not fire.
- **Stop condition 5 did not fire**: the keeper's walk, two seeds of 200 steps (and once 1,000) with moves, trashes, restores, tags and Extends, kept every value equal to a keeper built from scratch.
- **`THIS[` now writes `[@`** after a pick, since `[@Price]` is `THIS[@Price]` written short (D9).
- **A column hears the union of its rows' walks**: moving any one carrier stales the whole column, worked out again in the keeper's slices. Accepted as a known limit; a finer index per row is a follow-up if a column's take shows in a profile.
- **The chip's owner** for ANCESTOR is found by matching its brackets across the formula's tokens, so `ANCESTOR(1+1)[@Price]` draws as the parser reads it.
- **The words** passed the UX copy skill with three changes from section 7 (`docs/copy-audit.md`, FA1 to FA9).
