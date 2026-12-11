# FX4: formulas in fields

The plan for the fourth formula stage. Backlog item macedotavares/aleph-backlog#1499. Roadmap: [roadmap.md](/Users/migueltavares/Documents/claude/aleph/docs/roadmap.md), FX. The design comes from [programmability.md](/Users/migueltavares/Documents/claude/aleph/docs/plans/programmability.md). The format follows [fx3-picking-and-pointing.md](/Users/migueltavares/Documents/claude/aleph/docs/plans/fx3-picking-and-pointing.md). Written 2026-12-10, on `main` after FX3 shipped (version 0.1.72). It ships as version 0.1.73.

Every example below is invented: an `#invoice` tag with the properties Price and Qty, and Total set by a formula.

## 0. Goal and non-goals

**Goal.** A property's value can be worked out by a formula, the way a spreadsheet's calculated column works out each row. Three things ship together.

1. **A value that is a formula.** In an empty value of a Free or Number property, `=` typed alone makes the value a formula row. That row sits in the holder's Properties outline. THIS is the holder. Example: an invoice's Note value `=[@Price]*1.23`.
2. **A property set by a formula.** On a property, Set by · Formula writes one formula on the definition, for example Total `=[@Price]*[@Qty]`. Aleph works out its value for every node that has the property. Nothing is written to those nodes. It behaves the way Set by · Created behaves today: the value shows, read only.
3. **Property references.**
   - `[@Price]` reads THIS node's own Price.
   - `list[Price]` reads Price across a list's rows: a node's rows, a search node's results, or a tag's nodes. Example: `=SUM([[#invoice]][Total])` on a day.

**Non-goals** (each is left for later, under "Left for later" in step 12):
- Search, sort, group and filter by a property set by a formula. Show on a list does display it. This is Open question 1.
- A formula value in a Date, Yes/No, Fixed options or Nodes property. This is Open question 2.
- A formula on one tag's binding of a property. FX4 leaves room for it, in 2.1.
- Reading every value of a Multi property. A reference reads the first value.
- A faint value on a property pill inside a formula.
- `{=…}` inside a sentence. That is FX5.
- The functions the roadmap's "Later, not in FX" lists.

## 1. What was read and measured

- **The language already knows references.**
  - FX1 lexes `[` and `[@`, and parses `of[link]` and `[@link]` into a `field` node.
  - The evaluator reads fields in `value()`, `list()` and `either()` through `FormulaWorld.field(node, defId)`. It records `fields` and `fieldsAcross` among the reads.
  - `FormulaWorld.self` is documented as "the row, or the block whose field holds it", in [types/formula.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/types/formula.ts).
  - `parse.ts`'s `thisField` and `fieldAfter` take a link token only, so a typed bare name in the brackets is a syntax error today.
  - Inside a field's brackets, `slot.ts` gives no slot.
- **FX2 says fields can't be read yet.** On the main process, `Evaluating.field()` answers `#NAME?`. [words.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/words.ts) shows "Properties can’t be read in a formula yet." through `readsField`.
- **Tests today.**
  - The shared formula tests: 547 passed in 14 files.
  - The desktop guard over `formula-kept`, `formula-world` and `formula-candidates`: 31 passed in 3 files, 4.65 s.
- **The evaluator's speed with references**, on a scratch bench with a test world:
  - `=[@Price]*[@Qty]` once a row: 2.4 ms for 1,000 rows, 29 ms for 100,000 (0.29 µs a row), 223 ms for 1,000,000 (0.22 µs a row).
  - Parsing it 10,000 times: 19 ms.
- **Reading properties from the index**, on a scratch index at 100,000 carriers built through the real migrations (`openDatabase`):
  - Two property columns across every carrier: 262 to 303 ms reading property first (`block_properties WHERE property_id = ?`, joined to each row's first value). 356 to 368 ms joining from `block_tags` with a MIN subquery. 431 to 443 ms with a correlated `LIMIT 1`. The first shape costs about 1.3 to 1.8 µs a row a property.
  - One property read for one holder: 15 µs (1,000 reads in 15.4 ms).
  - `COUNT(DISTINCT block_id)` over `block_tags` for one tag: 3.5 ms.
  - `tag_carriers` holds a count per tag: `(tag TEXT PRIMARY KEY, count INTEGER)`, migration v17. Membership comes from `block_tags`, through `tag-lineage.ts` (`blocksAtOrBelow`, `tagsAtOrBelow`).
- **Emacs reads the stored form.** Emacs 31.1 with `org-element` parsed headings holding `=[@[[id:aaaa][Price]]]*[@[[id:bbbb][Qty]]]` and `=SUM([[id:cccc][invoice]][[[id:dddd][Total]]])`. Each read as text with links to the right ids, so every link in a formula can be followed in plain Emacs.
- **Set by today.**
  - It is stored as `:SET_BY:` on the definition and in `property_definitions.set_by TEXT`.
  - The loader stores the raw text, and the writer writes `def.setBy` raw. So `:SET_BY: formula` round-trips with no change to [load.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/load.ts) (1,436 lines, at its ceiling) or `serialize-data.ts` (1,256, at its ceiling).
  - It is read through `liveVariable(raw, type)` in [property-definitions.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/property-definitions.ts). Its callers are `valueRowSource`, `definitionOfRow` and `updatePropertyDefinition` (traced with Codebase-Memory).
  - The window draws it with `SystemFieldValue` ([PropertyField.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PropertyField.tsx)). [BlockPropertiesSection.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/BlockPropertiesSection.tsx) hides the value rows when `propertySetBy !== null`.
  - Search's property clause leaves Set-by properties out (`SearchClauseRow`). So do `field-defaults`, `field-from-parent` and `row-facts`.
  - Setting Set by turns Multi off, and its undo puts Multi back (`inversePatch` in [usePropertyDefinitions.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/hooks/usePropertyDefinitions.ts)).
  - The Set by row shows only on Date today (`liveVariablesFor`). Its choices are You, Created and Updated.
- **A definition's own rows.**
  - In the file they are the definition's children. The Options container and the Nodes search are drawn under the Values row (`definitionRows` in [definition-rows.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/definition-rows.ts), and `OwnRows` in [PropertySettingsRows.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PropertySettingsRows.tsx)). Each is kept hidden under the other choices.
  - `createSourceSearch` in [node-sources.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/node-sources.ts) is the model for making such a row. `setValuesMode` makes it and the setting change in one undo step.
- **Value rows.**
  - A value row is an `OutlineItem` with `placement: null`, from [PropertyValueOutlineItem.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PropertyValueOutlineItem.tsx) (1,159 lines, at its ceiling). Its decoration comes from `propertyValueRow` in [decoration.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/decoration.ts).
  - `canBecomeCode` in [useRowEditor.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/outline-item/useRowEditor.tsx) needs a placement, so `=` does nothing in a value today.
  - The `+` row makes an empty value block and types the held key into it (`handleTypeOnAddRow`, `typeHeldKeysInto`).
  - The main process's `=` is `formulaFromPrefix` ([formula-row.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/services/formula-row.ts)). It goes through `applyText`, which works by block id and needs no placement.
  - `typeMismatchLabel` would flag a value whose text starts with `=` in a Number property.
- **The window's values.** [formula-values.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/formula-values.ts) holds one value per id, heard through `formula:<id>` for the window's life. [land-changes.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/land-changes.ts)'s `landFormulas` re-reads the named formula rows in the lists on screen.
- **The snapshot.**
  - The jobs process builds it and returns `formulaNodes`. The main process's keeper answers them (`snapshot-builds.ts`, `withFormulas` in `snapshot.ts`).
  - `SnapshotNode.fields` holds node ids or text. `SnapshotFormula` is `{ name?, value?, error? }`.
  - The phone's `FieldsView` ([RowView.swift](/Users/migueltavares/Documents/claude/aleph/packages/mobile/Aleph/RowView.swift)) shows a node value's title.
- **Channels.** The registry ([registry.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/ipc/registry.ts)) has `read_formula_values`, `formula_candidates`, `formula_fits`, `formula_preview`, `create_property_definition`, `update_property_definition`, `add_tag_property`, `add_property_value`, `add_tag`, `create_block`, `apply_outline_edit` and `create_source_search`.
- **File sizes.** The limit is 1,000 lines unless [file-size-ceilings.json](/Users/migueltavares/Documents/claude/aleph/docs/quality/file-size-ceilings.json) holds a ceiling.

  | File | Lines | Ceiling |
  |---|---|---|
  | `formula-kept.ts` | 887 | 1,000 |
  | `OutlineItem.tsx` | 1,000 | 1,000 |
  | `PropertyValueOutlineItem.tsx` | 1,159 | 1,159 |
  | `useBlockEditor.ts` | 1,615 | 1,625 |
  | `src/lib/ipc.ts` | 1,820 | 1,827 |
  | `search.ts` | 1,604 | 1,604 |
  | `load.ts` | 1,436 | 1,436 |
  | `serialize-data.ts` | 1,256 | 1,256 |
  | `connection-tools.ts` | 931 | 1,000 |
  | `snapshot.ts` | 901 | 1,000 |
  | `change-sets.ts` | 651 | 1,000 |
  | `PropertySettingsRows.tsx` | 656 | 1,000 |
  | `views.ts` | 586 | 1,000 |
  | `gestures.spec.ts` | 631 | 1,000 |
  | `formula-kept.test.ts` | 472 | 1,000 |
  | `formula-perf.test.ts` | 389 | 1,000 |
  | `formula-columns.ts` | 302 | 1,000 |
  | `useRowEditor.tsx` | 465 | 1,000 |
  | `decoration.ts` | 407 | 1,000 |
  | `definition-rows.ts` | 71 | 1,000 |
  | `useRowFormula.tsx` | 109 | 1,000 |
- **The latest migration is v51. `LOAD_VERSION` is 37.** The load corpus (`org-sync/corpus/workspace/`) holds no `:SET_BY:` yet. The load-version test records a digest per version, and its comments show the digest moving with no raise when only the corpus grew.
- **The catalogue.**
  - Set-up runs through `aleph.invoke(channel, args)` in `page.evaluate`, as "a note beside the Map" does.
  - Nodes open with `openUrl(s, 'aleph://id/…')`.
  - FX2's and FX3's steps sit at lines 269 to 396 of [gestures.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/audit/gestures.spec.ts).
  - The LibreOffice oracle (`pnpm oracle`) runs where LibreOffice is installed. It is not installed on this Mac.

## 2. Decisions

### 2.1 The formula sits on the definition

A property set by a formula carries one formula, on its definition. It applies to every node that has the property, under every tag that binds it.

**Reason.** In Aleph, a property is one thing shared by every tag that binds it, with one type, one name and one Set by. A spreadsheet's calculated column belongs to its Table because the column itself belongs to the Table. Aleph's equivalent of the column is the definition.

**The seam for a per-binding formula later.**
- The keeper finds a node's formula through one function, `columnFor(holder, def)`. In FX4 it returns the definition's formula.
- A later stage can add a formula row under one tag's `Fields` binding and have `columnFor` read it first, for nodes that carry that tag.
- Nothing else in the keeper, the window or the file names where the formula came from. Adding the override touches `columnFor`, the binding's own rows, and the settings drawn on the binding.

### 2.2 Who has a property

A node has a property when its Properties list it. That is the case when either holds:
- a tag it carries binds the property, including through Extends (`isBoundOn(db, node, def)`);
- it holds a row of the property in `block_properties`.

A node that doesn't have the property reads it as empty.

**Reason.** These are the nodes whose Properties outline already shows the property. A computed value then appears exactly where the property's row already appears.

### 2.3 The file

A property set by a formula writes `:SET_BY: formula` in its drawer. Its formula is the definition's first child of kind `formula`. For example, in `properties.org`:

```
* Total
:PROPERTIES:
:ID: <uuid>
:TYPE: number
:SET_BY: formula
:END:
** =[@[[id:<price id>][Price]]]*[@[[id:<qty id>][Qty]]]
:PROPERTIES:
:ID: <uuid>
:KIND: formula
:CREATED: …
:END:
```

A formula value is a value block of kind `formula`. It writes as any value heading does in the holder's Properties outline, with its `:KIND: formula`.

- **No migration.** `set_by` is free text, and `kind` already holds `formula`.
- **No `LOAD_VERSION` raise.** The loader already stores both raw, so a load of any file builds the same index as before.
- **No change to `load.ts` or the serializers.**
- **The load corpus gains these headings** so every file walk carries them (step 3). The load-version digest for version 37 is recorded again, with a comment line saying only the corpus grew.

**Reason.** The file holds the formula and never its result, which is the roadmap's FX rule. A formula is a row, as FX2 made it. A definition's own rows are its children, as the Options and the Nodes search are. Emacs follows every link in it (section 1), so rule 4 holds with no written exception.

### 2.4 The types

In `@aleph/shared`, add `FieldSetBy = SystemVariableId | 'formula'`. Every type that holds a definition's Set by (`PropertyDefinition.setBy`, `propertySetBy` and their patch types) takes `FieldSetBy | null`.

On the main process, `fieldSetBy(raw, type): FieldSetBy | null` replaces `liveVariable` at its three callers:
- `'formula'` holds on every type;
- a system variable holds only on its types;
- anything else is null.

`resolveSystemVariable` is reached only with a system variable. Each site that reads `setBy` or `propertySetBy` is checked and listed in step 3's As built: Codebase-Memory `search_code` for `setBy` and `propertySetBy`, then grep the test files.

**Reason.** One Set by with three kinds of answer keeps every "set by something" rule already in place for formulas: no Default, no Fill from the parent, left out of search's property clause, Multi off.

### 2.5 The settings

- **The Set by row.**
  - It shows on every type.
  - On Date its choices are You, Created, Updated and Formula.
  - On Free, Number and Yes/No they are You and Formula.
- **Picking Formula** is one undo step, named as `setValuesMode`'s batch is (`property-set-by-<id>`):
  - it sets `setBy: 'formula'`, which turns Multi off by the existing rule;
  - when the definition has no formula child yet, it makes one with the text `=`, last among the definition's children, through a new main-process service `createFieldFormula(ctx, defId)`. That service is modelled on `createSourceSearch` and sits in a new file, `services/field-formula.ts`;
  - the window opens and focuses the new row with the caret after `=`, so the picker shows the functions.
- **Undo, then redo.** Undo takes back both the setting and the row. Redo makes a formula row again. If the `createBlock` history command can't carry a kind, the step records the creation followed by FX2's `updateBlock` with `beforeKind: null, afterKind: 'formula'`.
- **Leaving Formula** (picking You, Created or Updated) keeps the formula row in the file, hidden. Picking Formula again shows it as it was.
- **While Set by is Formula**, the settings show Type, Set by and the formula row only. Multi, Values, Suggest saved, Fill from the parent, Default, and the relation rows hide.
- **The formula row** is drawn one level in under the Set by row, through `OwnRows`, as the Nodes search sits under Values. It is the ordinary `OutlineItem` of a formula row, with FX3's picker and signature (rule 10).
- **Which child is the formula.**
  - `=` typed on a row directly under a definition makes no formula: `canBecome` is false there. The formula is made by Set by · Formula alone.
  - A formula row dragged or pasted under a definition becomes its formula only when it is the first formula child.
  - The keeper uses the first formula child by position. Any other formula child is an ordinary formula row.
- **The Type stays the user's choice.** A computed value shows as `formulaShown` gives it, whatever the type: a text result in a Number property shows its text.

**Reason.** This is the Options and Nodes pattern the user already knows: one choice, its own rows under it, and nothing lost on the way back. The type says what the property is meant to hold. That matters for the sorting and filtering of Open question 1, and it doesn't rewrite a result.

### 2.6 A computed value is a cell

A value worked out by a property's formula is never a block and never written.

**Where it shows:**
- in the holder's Properties outline: a new read-only `ComputedFieldValue`, beside `SystemFieldValue` in `PropertyField.tsx`, drawn on an inert `BlockRowShell` as that one is;
- in Show on a list;
- in formulas, through `[@Total]` and `list[Total]`;
- in the MCP's `read_node`;
- in the phone's snapshot.

**Where it doesn't show:** search's property clause, sort, group and filter. They leave it out, as they leave Set-by properties out today.

Values the holder held before Set by became Formula stay in the file, hidden and unread. They show again when Set by goes back to You.

**Reason.** A calculated column is worked out from its formula, and the file holds formulas and never results. Writing a value to each node would write a million headings for one keystroke in the formula.

### 2.7 A formula value

- **What it is.** `=` typed alone in an empty value makes that value block a formula, through `formulaFromPrefix`, with the undo step named "Make formula". Backspace on its lone `=` makes it plain again, as FX2 does.
- **Where it works.** In a Free or Number property whose Values is Freeform and whose Set by is You. A new shared helper, `takesFormula(type, valuesMode)`, beside `keepsOnlyAPick`, says where.
  - `propertyValueRow` gains the option `formula: boolean`, which sets a new decoration field, `formulaValue`.
  - In `useRowEditor.tsx`, a row becomes a formula when `(canBecomeCode || (decoration.formulaValue && kind is null)) && taskState === null`.
- **The `+` row** needs no path of its own. `=` typed there makes the empty value and the key lands in it, where the value's `=` works as in any empty value. That is two undo steps, "Add value" and "Make formula", the same as Enter then `=` in FX2.
  - Fallback, only if step 8's e2e shows the held key skipping the gesture: in `handleTypeOnAddRow`, when `char === '='` and the property takes a formula, call `formulaFromPrefix(newBlockId)` once the value is made, and type nothing.
- **The mismatch chip.** `typeMismatchLabel` returns null for a block of kind `formula`.
- **How it shows.** The row draws FX2's rest view, as any formula row does (rule 10).

**Reason.** A value is a block (fields as rows), so a formula value is the same formula row in a new place. Date, Yes/No, Fixed options and Nodes cells have no text row to type `=` into. That is Open question 2.

### 2.8 THIS, CHILDREN and ABOVE in a property's formula

For a formula value and for a computed cell, the formula's `self` is the holder:
- `[@Price]` reads the holder's Price;
- `CHILDREN` is the holder's rows;
- `ABOVE` is the rows before the holder in its first place.

THIS for a formula value is resolved this way:
- when the formula block has a live placement of its own, it is itself, as in FX2;
- otherwise, it is the holder made first among the live holders of that value (`firstLiveFieldHolder` in `node-places.ts`);
- otherwise, it is itself.

For a computed cell, THIS is the node the cell is for.

**Reason.** `FormulaWorld.self` already reads "the row, or the block whose field holds it". On an invoice, `=SUM(CHILDREN)` in Total then adds up the invoice's line rows, which is what such a formula is for. A value shared by two holders has one value, as the design says.

### 2.9 Reading a property

`field(owner, def)` on the main process answers, in this order:

1. **Definition gone** (trashed, or no definition): `#REF!` with the new why `field-gone`.
2. **Owner doesn't have the property** (2.2): empty.
3. **Set by · Formula**: the computed cell `(owner, def)` (2.12).
4. **Set by · Created or Updated**: that variable's date, as the window shows it.
5. **Otherwise**: the first value block's value, through `world.value(valueBlockId)`. That records the value block id in `values`, so a text edit marks its readers through `byValue` with no new statement. A number reads as a number, a date as a date, text as text, a node value as that node's value, and Yes/No as TRUE or FALSE.
6. **No value**: empty, which counts as 0 in arithmetic (FX1's rules).

A Multi property gives its first value, in every place.

The owner goes into a new reverse map, `byHolder`, and the definition into `byDef`.

**Reason.** One door for every kind of property keeps the evaluator unaware of storage. The first value is what Aleph shows first, and a spreadsheet's reference gives one cell a row.

### 2.10 The grammar

- **The stored form** is FX1's:
  - `[@[[id:<def>][Price]]]` for THIS;
  - `[[id:<list>][Invoices]][[[id:<def>][Total]]]` for a list.
- **A link to a tag** in a list place (`list`, or `either` where the tag stands for rows) yields the tag's nodes (2.13).
- **A bare name in the brackets**, `[@Price]` typed with no link, parses to a new node kind, `field-name` (`{ kind: 'field-name', of, name }`). It evaluates to `#NAME?` with the new why `unknown-field`. The name is everything up to `]`, trimmed, and may hold spaces.
- **`]` picks.** Typed inside a field's brackets while the property picker's highlighted entry matches the typed word exactly (case aside), `]` picks it. The text becomes the link and the closing bracket.
- **No LibreOffice oracle entries.** Structured references have no equivalent in the oracle's flat sheet. The arithmetic over the values read uses functions the oracle already holds. The evaluator's tests on the test world hold the references.

**Reason.** Links keep a formula right through renames, which is rule 12's spirit for the user's own properties. The name form and the `]` pick let a formula be typed from the keyboard alone.

### 2.11 Errors and cycles

The new whys, joining `FormulaWhy`:
- `field-gone` (`#REF!`): the property is in the Trash.
- `unknown-field` (`#NAME?`): a name in brackets that links no property.
- `per-node` (`#VALUE!`): a property's own formula linked from elsewhere, or read for a value. It has no value of its own.

FX2's "Properties can’t be read in a formula yet." and `readsField` go.

These give `#REF!` through the keeper's stack, with cycle as their why:
- `[@Total]` inside Total's own formula;
- a property formula that sums its own property across a list holding its node;
- a formula value that reads its own property.

A list column under construction has its own key on the stack (`list:<listId> <def>`). Coming back to it is a cycle.

**Reason.** These are the spreadsheet's tokens, each with the plain words FX2 gave every error.

### 2.12 The keeper

New code goes into new modules beside [formula-kept.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-kept.ts), which only gains the calls:
- `services/formula-fields.ts`: cells, field reads, `columnFor`;
- `services/formula-field-columns.ts`: field columns on kept lists;
- `services/formula-tag-lists.ts`: tag lists.

**Keys.**
- A cell's key is `holder + ' ' + def`, from a new shared helper, `formulaCellKey(holder, def)`, with `cellKeyParts(key)` beside it.
- A list column's stack key is `'list:' + listId + ' ' + def`.
- A key holds a space and an id never does.

**Column formulas.**
- A map from definition id to its formula row's id. It holds every definition whose Set by is `formula` and whose first formula child exists.
- The column formula's tree is parsed once and evaluated per node. It is never kept as a value of its own.

**Cells.**
- `Map<def, Map<holder, KeptCell>>`, where `KeptCell` holds the value and the ids of the value blocks it read.
- A cell is made when something reads it: a window (`read_formula_values` with keys), a formula's `[@Total]` or `X[Total]` on a single node, or Show on a list.
- It is kept until a rebuild, or until its holder stops having the property.
- `read_node` and the snapshot evaluate without keeping.

**Formula values** are formula blocks, so FX2's `formulas` map keeps them, with THIS from 2.8. When a formula value's result changes, the keeper also names its holder's key (`holder def`) in the change set (2.14).

**What the take hears.** `FormulaChanges` gains `fields`, `tags` and `tagNames` from the change set, plus a main-only `formulaDefs`: the raw `definition` kind from the `property_definitions` trigger, dropped in the drain as `formulaRows` is.

| What changed | What the keeper does |
|---|---|
| A value block's text (`blocks`) | `byValue`: the cells and formulas that read it, evaluated again |
| A holder's values or properties (`fields`) | `byHolder`: that holder's cells and readers, evaluated again; a cell whose holder no longer has the property is dropped |
| A node's tags (`tags`) | as `fields`, for that node; and the tag lists (2.13) |
| A definition named in `formulaDefs`, `blocks`, `places` or `lists` that `byDef` holds | that definition read again (Set by, live, first formula child): one statement for the named definitions it reads, none otherwise. A trashed definition drops its cells and gives its readers `#REF!`. A restored one comes back. A new Set by makes or drops cells |
| The column formula's own text (`formulaRows`) | parsed again; the kept cells of that definition evaluated again; its list columns built again in 8 ms slices |
| A link the column formula reads | every kept cell of that definition evaluated again, and its list columns built again in slices |
| Nothing a formula reads | no statement |

**Cycles.** The existing `stack` and `inCycle` hold keys as well as ids.

**Reason.** Keeping only what is read bounds memory by what the user looks at. A cross-list read goes through the compact columns of 2.13 and keeps no cells.

### 2.13 Lists, tags and the thread

**Field columns.** A kept list (`formula-columns.ts`) gains one column for each property read across it.
- **A stored property:** a kind byte, a number, the value block's hash, and its place in the hash order. 17 bytes a row. A formula value keeps its id.
- **A computed property:** worked out per row and kept as a kind byte and a number, with the value text only when it isn't a number. 9 bytes a row.
  - A column formula that reads only THIS's properties, constants and functions (a plain column) is worked out from the stored columns it names, at about 0.3 µs a row.
  - A column formula that reads positional words or links is worked out per row through the main world, at about one statement a row.
- **On the thread.** Lists over 5,000 rows (`THREAD_LIST`) read their field columns on the search thread, with the property-first shape of section 1. The working out runs on the main process in 8 ms slices. The column and its readers are pending meanwhile, with FX2's pending rules.
- **Per-row changes.** A row named in a change set is worked out again alone:
  - a holder in `fields`, `tags` or `blocks`;
  - a holder in `lists` when the column reads `CHILDREN`;
  - for `ABOVE`, the rows of each parent named in `lists`. That is one statement a parent, the keeper's existing above-rows rule applied to the holder, and past `MOVED_ROWS` (2,000) the column is built again in slices.

**A tag's nodes.** A link to a tag block, where a list is taken, yields its carriers:
- the live nodes that carry the tag or a tag at or below it (`blocksAtOrBelow`);
- in `blocks.rowid` order;
- each node once.

How the list follows changes:
- A node named in `tags` is checked and placed by binary search on rowid, with no whole read.
- A tag named in `tagNames`, or in `fields` as a tag whose properties or lineage changed, reads its list again: on the thread past 5,000 rows.
- `FormulaWorld.rows(tagId)` answers the carriers. The world's comment already lists "a tag's blocks".

**Search nodes.** A search node's results are already its rows (FX2), so `[[Results]][Total]` works once field columns exist.

**Reason.** Rowid order is stable and costs no sort, since a tag has no order of its own. The columns keep FX2's no-id-strings rule, so a million rows fit in memory.

### 2.14 Change sets and the window

- **Keys travel with ids.** The keys of cells whose values changed go out in the change set's existing `formulas` array, with the formula ids.
- **`landFormulas`.** For an entry holding a space, it adds the topic `formula:<key>` and adds the key's holder to the rows it re-reads. That refreshes Show on a list and the holder's `properties:<id>` topic.
- **`read_formula_values`** takes keys as well as ids. `formula-values.ts` holds a key as it holds an id, with no change.
- **Formula values** appear in `formulas` by their own id (their row's rest view) and by their holder's key (Show).

**Reason.** One array and one store already reach every window. A new array would need a new landing and a new store for the same job.

### 2.15 The picker

- **The caret.** `FormulaCaret` gains `field: { of: 'this' | { link: string } | 'children' | 'above'; word: string } | null`. It is set when the caret is inside a property's brackets.
- **A new channel, `formula_fields({ self, of, query })`,** answers up to 20 properties, `FormulaFieldCandidate { id, name, type, value? }`, matched by name as FX3 matches words:
  - for THIS in a formula value: the holder's properties in the order its Properties list them, the value's own property left out;
  - for THIS in a column formula: the properties of the tags that bind the definition, in binding order, the definition itself left out;
  - for a link to a tag: the tag's properties in binding order;
  - for a link to a search node or a node with rows: the properties of its first 200 rows, the most common first;
  - for a link to a single node: its own properties.
- **Values in the list.** THIS and single-node entries show the value the property holds there, in the faint value style FX3 gave picked rows.
- **Picking** inserts `formatOrgLink(def, name)` followed by `]`. The group label is "Properties". There is no pointing in property brackets, since the slot is null there.
- **Tags in the picker.** Tags join the candidates for list and either places, in a "Tags" group, matched by name. A small read over the tag blocks under the Tags anchor, at most 20, with the count from `tag_carriers`. `FormulaFitNode` gains `tag`. The block search leaves tags out as schema blocks, so this read is separate.
- **Property pills.** A property pill inside a formula shows the property's name and no faint value, as Excel's structured references show none. `useLinkValues` in [useRowFormula.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/outline-item/useRowFormula.tsx) skips links that sit in a property's brackets. Today it would show the definition's text.
- **A column formula** shows its text at rest, with no value and no rest view.

**Reason.** A property picked from the list is always linked, and the name never needs remembering. The values show what the formula is about to read.

### 2.16 Show, the MCP, the snapshot and the phone, search's Kind

- **Show on a list** (`viewDetails` and `shownValues` in [views.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/views.ts)):
  - a formula value shows its result;
  - a computed property shows its cell, kept;
  - pending shows `…`;
  - an error shows its token.
  - The Show choices list computed properties. The sort and group choices leave them out.
- **The MCP** ([connection-tools.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/connection-tools.ts)):
  - `read_node`'s properties show a formula value's result and a computed property's value, or `{ error: { token, words } }` or `{ calculating: true }`. They come through `fieldValueForConnection(ctx, holder, def)`, exported from `formula-fields.ts`;
  - `tags_and_properties` names a property's formula as its shown text (`formulaShownText`);
  - `set_property` on a computed property is refused with words (2.19);
  - the guide gains one line.
- **The snapshot.**
  - The build returns `computedFields: Array<{ def; holders }>` for the snapshot's nodes that have a computed property, bounded by `snapshotLimit`.
  - The main process works out each value without keeping, from the field columns in 8 ms slices, and writes `{ field, values: [shown text or error token] }` into the node's `fields`. `field` is the same identifier the node's other properties use.
  - A formula value's node already carries `formula`.
  - `SNAPSHOT_VERSION` stays 1.
- **The phone.** `FieldsView` draws a value node that has `formula` as `formula.value`, or `formula.error.token`, in the style `FormulaRest` uses.
- **Search's Kind · Formula** is unchanged. It finds the formula blocks it finds today. A column formula is a row under a definition and is found as the rows under a definition are.

**Reason.** Each surface reads the keeper once, through one function. Search is at its size ceiling, and leaving configuration rows out of search is one rule for every row under a definition, a follow-up filed at ship.

### 2.17 Trash, restore, rename, reload, devices, rule 12

- **Trash and restore.** A definition in the Trash takes its formula row with it (its subtree). Its cells drop and its readers show `#REF!`. Restore brings both back and the values return.
- **Rename.** Renaming Price rewrites the labels in formula texts through the existing label upkeep. The ids stay, so the values stay. Step 3's test holds it.
- **Reload.** A reload names the formula rows it changes (FX2), so an outside edit to a column formula lands.
- **Devices.** Each device works out its own values. The document carries the text and the Set by.
- **Rule 12.** FX4 makes no tag, property or value of its own, so it needs no role.

### 2.18 States, motion, accessibility, themes (design system D152)

**States and motion:**
- **Set by · Formula picked:** the formula row arrives (motion rule 4, as Values' own rows do, through `useOwnRowsArrive`), with the caret after `=`.
- **Set by changed away:** the row leaves as space (`leaveAsSpace`).
- **A computed value:** shows at once, with no motion. While pending it shows `…`. An error shows its token, with its words on hover and to assistive tech, as FX2's errors do.
- **`=` in a value:** the bullet becomes `=` at once (FX2).
- **The property picker:** uses FX3's pop and leave.

**Accessibility:**
- `ComputedFieldValue` has `aria-readonly="true"` and an `aria-label` that reads the property, its value and "set by a formula".
- The picker keeps FX3's listbox roles and `aria-activedescendant`.

**Themes and pixels:**
- The computed value uses the ink token `SystemFieldValue` uses.
- Its text baseline matches the stored values in the same outline within 0.75 px, checked with [ink.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/ink.ts) in both themes.

### 2.19 Copy

Drafts, written for the ux-writing skill. Step 8 or 9 passes each through the skill and [voice-and-words.md](/Users/migueltavares/Documents/claude/aleph/docs/voice-and-words.md). The user-facing word for a field is "property".

- Set by choice: "Formula".
- A computed value's hover title: "Set by a formula".
- Pending: `…`, read aloud as "Calculating".
- `field-gone`: "This property is in the Trash."
- `unknown-field`: "“{name}” isn’t linked to a property. Type [@ and pick it from the list."
- `per-node`: "This formula works out a value for each node with the property, so it has no value of its own."
- Picker group labels: "Properties", "Tags".
- Picker empty states: "No properties match “{typed}”." and "This node has no properties."
- MCP refusal: "{Property} is set by a formula, so it can’t be written. Change the formula on the property."
- MCP guide line: "A property set by a formula works out its value for each node that has it. read_node shows the value. set_property can’t write it."
- Removed: "Properties can’t be read in a formula yet."

### 2.20 Efficiency targets

All lines are held at 100,000 and 1,000,000 blocks, measured in step 7. The statement counts outside the thread's reads must be equal at both sizes.

| Line | Target |
|---|---|
| A digit typed in a stored value a kept computed cell reads | ≤ 4 statements in the keeper, ≤ 3 ms |
| The same, with a day's `SUM([[#invoice]][Total])` over 100,000 carriers kept | the SUM's new value in the same take, ≤ 16 ms at 100,000, ≤ 150 ms at 1,000,000 |
| A write that names nothing a formula reads | 0 statements in the keeper |
| A key in a property's formula with 1,000 cells kept | ≤ 16 ms for the cells; its 100,000-row list column built again in 8 ms slices, landing ≤ 1 s (plain) or ≤ 3 s (a statement a row) |
| The first `[[#invoice]][Total]` over 100,000 carriers | read on the thread; the main process's longest task ≤ 16 ms; lands ≤ 1 s at 100,000 and ≤ 8 s at 1,000,000 |
| A tag added to one node while a 100,000-row tag list is kept | ≤ 3 statements, no whole read; the take ≤ 16 ms at 100,000 and 1,000,000 (added in step 7, part 6) |
| The heap | 25 bytes a row, plus 17 for each stored column and 9 for each computed column; ≤ 100 MB at 1,000,000 rows with two stored columns and one computed |
| 10,000 cells kept | ≤ 5 MB |
| `formula_fields` | ≤ 3 statements for THIS; ≤ 10 ms for a list's first 200 rows |
| The snapshot with one computed property on 100,000 nodes | ≤ 3 µs a node added, no task over 16 ms on the main process |

### 2.21 Files and gates

- No file passes its size limit or its ceiling. New code goes into the new files named in each step.
- `PropertyValueOutlineItem.tsx` and `OutlineItem.tsx` gain no line. Step 8 first moves `typeMismatchLabel` (lines 1143 to 1159) out of `PropertyValueOutlineItem.tsx` into `src/lib/value-mismatch.ts`, which makes room.
- `src/lib/ipc.ts` has 7 lines of headroom. When the new channels don't fit, the step moves every formula channel wrapper (`readFormulaValues`, `formula_*`) into [formula-ipc.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/formula-ipc.ts), where they already belong.
- No `ratchet:` commit, no new suppression, no `as unknown as`, no `--no-verify`.
- Before each helper, run `pnpm find-similar <words>`.
- Before changing a shared function, run Codebase-Memory `detect_changes` on the diff, then grep the tests.
- Every new file is checked against its folder's `README.md` (`pnpm check:readmes`).

## 3. Steps

The main session announces the item (`in-progress` and a `working` note) before the first spawn. Each step is one commit, with its tests, run with `pnpm test:guarded <files>` in `packages/desktop`. Shared tests run with `pnpm exec vitest run src/formula` in `packages/shared`. Each step ends with an "As built" paragraph in this plan, written by its executor: what differs from the plan and why, and the sites listed.

### Step 1. Shared types, keys and words
**Opus 5.5, medium.**

**Files:**
- [types/formula.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/types/formula.ts): the whys `field-gone`, `unknown-field`, `per-node`; the node `field-name`; `FormulaCaret.field`; `FormulaFitNode.tag`; `FormulaFieldCandidate`.
- `packages/shared/src/types/block.ts` (1,163 lines, ceiling 1,225): `FieldSetBy`, and the Set by types that take it.
- New `packages/shared/src/formula/cell-key.ts`: `formulaCellKey` and `cellKeyParts`.
- `takesFormula(type, valuesMode)` beside `keepsOnlyAPick`.
- [words.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/words.ts): the new words; `readsField` and the FX2 sentence removed.
- `values.ts`'s `ERRORS`: `fieldGone`, `unknownField`, `perNode`.

**Tests:**
- `words.test.ts`: each new why's words; the removed sentence is gone.
- A new `cell-key.test.ts`: round trip, and an id gives null.
- `takesFormula` cases next to `keepsOnlyAPick`'s tests.

**Checks:**
- `pnpm exec vitest run src/formula` in `packages/shared` passes.
- `pnpm -w typecheck` (the root's typecheck script) shows only the errors the new union causes in desktop, each listed for step 3.

**As built (2026-12-10).**
- The types, keys and words are as planned. `FieldSetBy` sits in `types/block.ts` beside `PropertyDefinitionPatch`; `FormulaFitNode.tag` is optional (`tag?: true`), so no desktop caller changes until step 9 sets it. `FormulaFieldCandidate` (its `type` a `PrimitiveType`) sits in a new `types/formula-field.ts`: in `types/formula.ts` it made a cycle through `block.ts` and `row-facts.ts`, which dependency-cruiser refuses. `FormulaCaret.field` is required and null everywhere until step 2 fills it.
- `ErrorDetail.field` (FX2's flag) became `fieldName`, the first `field-name` node's name, read by `errorDetail` through one tree walk shared with the unknown word.
- The words, passed through the ux-writing skill and the copy guide's formula error rule (one sentence on what fails, then what to do), differ from the 2.19 drafts: `field-gone` "A property this formula reads is in the Trash. Bring it back, or link another." (the shape of FX2's `trashed`); `unknown-field` "“{name}” isn’t linked to a property. Type it again and pick it from the list." (the draft's "Type [@" is wrong inside `X[Name]`), with "A name in brackets" when the name is unknown; `per-node` "A property’s formula here works out a value for each node, so it has none of its own."
- Two pieces moved forward because the commit hook typechecks desktop on any shared change, and a step must commit green: the evaluator's `field-name` case (`#NAME?`, `unknown-field`), planned for step 2, and the one desktop error the union causes, `PropertyField.tsx` handing `propertySetBy` to `resolveSystemVariable`, now skipped for `'formula'` (planned for step 3). The typecheck showed no other desktop error: the main process's `liveVariable` returns `SystemVariableId`, which the wider type takes.
- `slot.test.ts`'s empty caret gained `field: null`, which the type now requires.
- Tests: the shared formula tests 554 passed in 15 files (547 before: 3 in the new `cell-key.test.ts`, 3 more `has words for` cases, the FX2 sentence's test replaced by two); `property-capabilities.test.ts` 8 passed.

### Step 2. Parser, evaluator and slot
**Opus 5.5, high.**

**Files:**
- [parse.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/parse.ts): `field-name` for a bare name in brackets, in both `thisField` and `fieldAfter`.
- [evaluate.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/evaluate.ts): `field-name` gives `unknownField`. The rest of the field reads stay as they are.
- [slot.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/slot.ts): `caret.field` set inside brackets, with `of` and the typed word.
- `stored.ts`, `shown.ts`, `signature-parts.ts`: `field-name` shown as typed.
- `test-world.ts`: a node's fields, a tag node whose rows are carriers.

**Tests:**
- `parse.test.ts`: `[@Price]`, `[@Unit price]`, `X[Price]` as `field-name`, and the link forms unchanged.
- `evaluate.test.ts`, on the test world:
  - `=[@Price]*[@Qty]`;
  - an empty value counts 0;
  - a node without the property reads empty;
  - `SUM(L[Total])` over rows, with one row lacking it;
  - a tag node's carriers;
  - `field-name` gives `#NAME?`.
- `slot.test.ts`: the caret in `[@Pr|` and in `L[To|`.
- `stored.test.ts`: the escape round trip with `field-name`.

**Checks:**
- The shared formula tests pass, 547 plus the new ones.
- `pnpm oracle` is not needed, since the corpus is unchanged.

**As built (2026-12-10).**
- The bare name is read by the lexer: right after a `[` or `[@` token, when no block link follows (spaces aside), everything up to the next `]`, or the end, is one `field-name` token, trimmed and without zero-width spaces. Reading it in the parser from tokens would have broken on a name holding a mark the lexer refuses (`#`, a lone `"`). The parser's `thisField` and `fieldAfter` share one `fieldIn`; an empty name (`[@]`, `X[ ]`) or a missing `]` stops the parse there.
- So `stored.ts`, `canonical.ts`, `shown.ts` and `signature-parts.ts` needed no change: the canonical rewrite capitalises `ident` tokens only, so the name stays as typed (`[@sum]` stays lower case, where FX3 would have written `[@SUM]`), and the escape round trip holds with marks in the name (`stored.test.ts`). `signature-parts.ts` writes signatures and never reads a tree.
- The evaluator's `field-name` case landed in step 1 (`#NAME?`, `unknown-field`, nothing recorded in `fields`). `list()` and `either()` reach it through `value()`.
- `slot.ts`: the field frame records whose properties the brackets read (`[@` and `THIS[` give `'this'`, `CHILDREN[` and `ABOVE[` theirs, a link's `[` gives `{ link }`), whether a link is in them, and the name typed; `caret.field` is set only while the caret is in brackets with no link and with one of those owners. `word` is a plain string, as 2.15 gives it: step 9 finds the text to replace from the bracket before the caret. An object literal `{ link }` typed against that union with strings trips ESLint's `no-deprecated` (it reads the key as `String.prototype.link`), so `slot.ts` builds it through a typed `linkOwner(id)`, and step 9 meets the same rule wherever it writes one.
- `parse.test.ts`'s "says where it stops" case `=Rent[2]` now parses, as a `field-name` "2" (2.10's grammar); the case became `=Rent[]`, `=Rent[ ]`, `=[@Price` and `=[@]`, and `[2]` moved to the field-name test.
- `test-world.ts`: a node's `carriers`, which `rows()` answers for a tag node. A node with no entry for a field already read it as empty.
- Tests: the shared formula tests 576 passed in 15 files (554 after step 1: parse 2 new tests, evaluate 6, slot 12, stored 1, words 1). Desktop `src/lib/formula-assist.test.ts`, which reads the caret, 27 passed.

### Step 3. Definitions set by a formula
**Opus 5.5, medium.**

**Files:**
- [property-definitions.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/property-definitions.ts): `fieldSetBy` replaces `liveVariable` at its three callers. `updatePropertyDefinition` takes `'formula'` on every type.
- New `services/field-formula.ts`: `createFieldFormula(ctx, defId)`, returning null when a formula child exists; and `firstFormulaChild(db, defId)`.
- Registry: `create_field_formula`.
- `src/lib/formula-ipc.ts`, the local data service and the recorded data service: the method and its history record (2.5).
- Every `setBy` and `propertySetBy` site from step 1's typecheck: `SystemFieldValue` is reached only with a system variable.
- The required-binding check skips set-by properties (grep `required` in `block-properties.ts` and its window hook).
- The load corpus (`org-sync/corpus/workspace/properties.org`, `tags.org`, `home.org`): Price, Qty and Total with its formula; an `#invoice` tag binding them; a carrier with values; a formula value.
- `load-version.test.ts`: the version 37 digest recorded again, with its comment line.

**Tests:**
- `property-definitions.test.ts`: Set by formula on all four types; Multi off; system variables still refused on the wrong type.
- A new `field-formula.test.ts`: made once; made again gives null; it writes `:SET_BY: formula` and `** =…` with `:KIND: formula` under the definition; load, save and load again are equal; a rename of Price rewrites the formula's label.
- The history tests: undo removes the setting and the row; redo gives a formula row.
- `org-writer.test.ts`, `kept-index.test.ts`, `reload.test.ts`, `document.test.ts` and `devices.test.ts` run over the grown corpus.

**Checks:**
- Each test above passes.
- Any assertion besides the digest that the corpus moved is named in the commit. One that FX4's headings don't explain is a stop (section 5).

**As built (2026-12-10).**
- `fieldSetBy(raw, type)` replaces `liveVariable` at its callers: `updatePropertyDefinition` and `definitionOfRow` in `property-definitions.ts`, and `valueRowSource` in `block-properties.ts`. `'formula'` holds on every type, Multi goes off by the existing rule, and a system variable still goes with a type it doesn't fill.
- `services/field-formula.ts`: `createFieldFormula(ctx, defId)` (`=`, kind `formula`, last under the definition; null when a formula child exists) and `firstFormulaChild(db, defId)` (the first live formula child by position). The channel `create_field_formula` is in the registry and in `activity-channels.ts` (the made row and its parent, as `create_source_search`); `formula-ipc.ts`, the local data service and the recorded data service carry `createFieldFormula`. The recorded call pushes a `createBlock` command: undo takes the row away and redo brings it back whole (`take-away.ts` holds the block row, kind and text included), so 2.5's fallback through `updateBlock`'s kinds is not needed. The batch with the setting (`property-set-by-<id>`) is the window's `setSetBy`, step 8.
- The commit hook's jscpd found three new clones: `createFieldFormula` written as `createSourceSearch` is, and the recorded `createBlock` written out again for the formula row. A new `services/definition-rows.ts` holds `writeDefinitionRow(ctx, defId, content, kind)`, the block of its kind placed last under the definition, which both now call (`createSourceSearch` sets its query after); the recorded data service's `pushMade(made, content)` records a row the main process made, for the source search, the formula row, a link target and a clipping.
- `src/services/local-data-service.ts` stood at 999 lines, with no ceiling, and the two new lines would pass the 1,000-line limit. `showTextInEditors` and its selector moved, as they were, into a new `src/lib/show-outside-text.ts`; the service imports it. The file is at 977.
- The required check skips a field something sets: `getMissingRequiredProps` (`tag-schema.ts`) reads `set_by IS NULL`, and `getBlockProperties` gives `isRequired: false` when `propertySetBy` is set. The same check covers system variables, whose required fields prompted before.
- The sites that read `setBy`, `propertySetBy` or `set_by`, each checked:
  - Changed: the three `fieldSetBy` callers, `block-properties.ts`'s `isRequired`, `tag-schema.ts`, and `PropertyField.tsx`, where `SystemFieldValue` now takes a `variable: SystemVariableId` and a formula-set field draws nothing until step 8's `ComputedFieldValue`.
  - Right for a formula as they are: `field-defaults.ts`, `field-from-parent.ts` and `row-facts.ts` (`set_by IS NULL` / `!== null`: no Default, no Fill from the parent); `change-sets.ts` (a `set_by` change names `fillSetting`); `BlockPropertiesSection.tsx` (no value rows and never in the tray while set); `PropertySettingsRows.tsx` (`setBy === null` hides Multi, Fill from the parent and Default; its Set by row still shows on Date only, with choices typed as system variables, which step 8 widens); `SearchClauseRow.tsx` (leaves set properties out of the property clause, as 2.6 asks); `usePropertyDefinitions.ts`'s `inversePatch` (puts Multi back with Set by); `load.ts`, `serialize-data.ts`, `@aleph/org`'s `parse.ts` and `serialize.ts` (raw text, unchanged; the writer's comment still names only system variables, left since the serializers don't change).
  - Not a site: `tag-field-settings.ts`'s `set_by_tag` is another column's alias; `RowText.swift` matched `offsetBy`. Unchanged tests that name it: `field-defaults.test.ts`, `row-facts.test.ts`, `reload-drawer-keys.test.ts`, `SearchSetupPanel.save.test.tsx`, `e2e/field-defaults.spec.ts`.
- The corpus gained Price, Qty, Total (Number, `:SET_BY: formula`, its formula row `=[@Price]*[@Qty]` as links), Note (Free), an `#invoice` tag binding all four, and Invoice 1 in Home with Price 12, Qty 3, a stale Total 99 and a Note formula value `=[@Price]*2`. Before it grew, the version-37 digest held with this step's code; after, it moved to `6db08c82e7e3555a`, recorded with its comment line. No other corpus assertion moved.
- Tests: `property-definitions.test.ts` (new, 5: `fieldSetBy`, Formula on four types with Multi off, through a change of type and back, variables still refused on the wrong type, the required prompt; the last fails with `tag-schema.ts`'s check taken out), `field-formula.test.ts` (new, 6: made once, last under the definition, the file's `:SET_BY: formula` and formula heading, load, save and load again equal, kept through You and back, a rename of Price relabels the formula, undo and redo through `takeAwayMade` and `bringBack`), `recorded-data-service.test.ts` and `activity-channels.test.ts` (a case each). The run: `property-definitions.test.ts` 5 passed, `field-formula.test.ts` 6, `recorded-data-service.test.ts` 26, `activity-channels.test.ts` 16; with `load-version`, `org-writer`, `kept-index`, `reload-plan`, `reload-files`, `reload-parts`, `reload-drawer-keys`, `snapshot-format`, both `folder.test.ts` (`org-sync/` and `document/`), `properties-outline`, `clone-repairs`, `document`, `devices` and `change-sets` over the grown corpus, 19 files, 724 passed and 1 expected fail. After the clones' fix, the files that reach the calls it touched (`kept-index`, `property-value-modes`, `clippings`, `field-formula`, `library-filing`, `library-home`, `outline-edit`, `recorded-data-service`, `property-definitions`): 9 files, 266 passed and 1 expected fail.
- The grown corpus made the reload walks' one-edit cases fail at raised seeds, on two older reload gaps that FX4's headings only exposed: a month retitled into no date kept its place in its year (2a500f2b), and a row that is one link stayed a block when a row read anew gave its node a second place (9481a555). Both were fixed in commits of their own before this step; the walks run at their usual seeds here.

### Step 4. The keeper's cells and field reads
**Opus 5.5, high.**

**Files:**
- New `services/formula-fields.ts`: cells, `columnFor`, `field()` per 2.9, `byHolder`, `byDef`, `fieldValueForConnection`.
- [formula-evaluating.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-evaluating.ts): `field()` through it; `self` per 2.8.
- [formula-world.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-world.ts): a node's first value block per property; the Set by and live state of definitions.
- [formula-kept.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-kept.ts): calls only (it stays under 1,000 lines); `readFormulaValues` takes keys.
- [session/kept.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/session/kept.ts) and [change-sets.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/change-sets.ts): `formulaDefs` from the raw `definition` kind, main-only, dropped in the drain; `fields`, `tags` and `tagNames` passed to the take.

**Before the shared change,** run Codebase-Memory `detect_changes`, and confirm `landFormulas` is the only reader of `formulas` on the window. Another reader that treats the entries as ids is a stop.

**Tests:**
- A new `formula-fields.test.ts`, a walk in the shape of `formula-kept.test.ts`'s. After each write, every kept cell and formula must equal a keeper built from scratch reading the same keys. The writes:
  - values typed;
  - a value added and removed;
  - a tag added and removed;
  - the column formula edited;
  - Set by toggled;
  - the definition trashed and restored;
  - a formula value made and unmade;
  - a cycle made and broken;
  - a shared value with two holders.
- The same file asserts that a write naming nothing read runs no statement in the keeper.

**Checks:** the guard passes on `formula-fields`, `formula-kept`, `formula-world`, `change-sets` and `formula-candidates`.

**As built (2026-12-10).**
- **A cell is kept as a formula is.** The keeper's entry (`KeptF`) and what it read (`Reads`) moved from `formula-kept.ts` into `services/formula-fields.ts`, and `Reads` gained `holders` and `defs`. A cell is a `KeptF` under its key, held in `KeptFields`' `Map<def, Map<holder, KeptF>>`, with the property's formula parsed once per definition and shared by its cells, and THIS its node. The keeper looks an id up in its formulas, then a key in the cells (`entry`), so `Pass`, `close`, `settle`, `resultFor` and the cycle stack serve both: `[@Total]` in Total's own formula meets its key on the stack. A formula reading a cell records the key among its `values`, so `byValue` carries a cell's readers as it carries a formula's.
- **What is read, and kept.** A definition (live, Set by, its formula row and text) is read in one statement and kept until a change set names it; the open reads every definition set by a formula, so its formula row is known for what it is. Whether a node has a property (`block_properties`, or a tag binding it through `effective_tag_properties` and `tag_properties`, the shape `settleStoredSources` reads) and its first value's block come in one statement per node and property, kept until a change set names the node. `read` follows 2.9's order. A Set by variable gives its date in the workspace's zone.
- **The take** (`KeptFields.take`): the definitions named in `formulaDefs`, or held and named in `blocks`, `places` or `lists`, or the parent of a formula row named, are read again in one statement, and one whose state changed marks its readers (`byDef`), its old and new formula rows and its cells stale, a new formula text parsed into its cells. Each node in `fields`, `tags` or `blocks` lets go of its kept slots and marks its readers (`byHolder`) stale: `blocks` too, since a node's own edit moves its Updated date and the Trash makes it gone. Nothing named that is held: no statement.
- **THIS (2.8).** `readFormulas` and `readFormulasAmong` give each formula whether it has a place (and its first place's parent, for the definitions above); a formula value's holders come in one statement the first time it is evaluated (`selfOf`), kept until `places` or `formulaRows` names it, which a holder trashed or a value shared does. Its holders' keys go out with its value when it changes.
- **`per-node` and orphans.** Before evaluating, `gate` gives a property's own formula row `#VALUE!` (`per-node`) and a cell whose node no longer has the property, or whose definition has no formula, empty; such a cell is let go once the pass settles, its key named in the change set.
- **The windows' and the connection's reads.** `valuesOf` reads a key as `[@…]` would, keeping the cell. `fieldNow(ctx, holder, def)` (on the `FormulasPort`) works a property out keeping nothing: a preview's world evaluates a cell it doesn't keep for itself, a cell on its way a cycle (`Transient` holds the options and the cells being worked out). `fieldValueForConnection` waits for step 10, its first caller (knip refuses an export nobody imports): it is `ctx.formulas?.fieldNow(ctx, holder, def) ?? null`. *Landed with step 10, part 3 (2026-12-10):* exported from `formula-fields.ts` as written here, its caller `computedForApp` in the new `connection-formulas.ts`, which `read_node` reads. A field read across a list's number row reads its block by the row's rowid, one statement a row, until step 5's columns.
- **Change sets.** `formulaDefs` is the raw `definition` kind, set beside `renamed` and `formulaRows` in a new `mainOwn` (it kept `nameWhatChanged` inside its complexity), and taken off in the session's drain. `FormulaChanges` takes `fields` and `tags` as optional, so the tests that build a change set by hand still type.
- **Found, and left for the main session: a load drops a formula value's kind.** `foldValue` (`@aleph/org`'s `properties-outline.ts`) gives a value heading the kind `value`, and `load.ts` stores a value heading with no kind, while the writer writes its `:KIND: formula`. So a formula value turns into plain text at every load and reload, and the index stops being what a load builds. 2.3's "the loader already stores both raw" holds for a definition's formula row. A formula value loses its kind, and the corpus's Note value (step 3) loads as text. Fixing it changes `@aleph/org` and `load.ts` (at its ceiling) and moves the load-version digest, which section 5 makes a stop for the main session. `formula-fields.test.ts` makes its formula value after the load.
  - *Fixed with step 7 (2026-12-10).* A value's heading read from a Properties outline keeps the kind its own drawer held beside the `value` marker (`OrgBlock.valueKind`, set by `foldValue`), and the loader stores it (`writeTreeSteps` in `load.ts`, which reads a search node's query and a trail's question by it too). A formula value is a formula after a load and a reload, and the next save writes its `:KIND: formula` again; so is any other kind a value's node holds. `load.ts` stays at its 1,436 lines, with no function split out: the change adds two lines and joins two. The load version rises to 38, since a kept index held those values as plain text: every workspace's index is built again at its next open. `field-formula.test.ts` holds it (a formula value saved and loaded, the index after equal to the index before; it fails with the old loader, the kind null), `properties-outline.test.ts` the parser's side, and `formula-fields.test.ts` writes its formula value in its file, the kind no longer set after the load. Run with them: `load-version`, `reload-files`, `reload-plan`, `org-writer`, `value-times`, `value-children`, `value-parity`, `node-places`, `recent-blocks`, `labels-catch-up`, and the org package's suite.
- **Checks run.** `detect_changes` read `origin/main` at `c4322a71` (local `main` is 12 commits ahead), so it named steps 1 to 4 together; the window's readers of `formulas` were found with `search_code` and grep: `landFormulas` (with `mergeChanges`, which collects them) alone. With `byHolder`'s lookup taken out of `take`, the walk fails at step 175 (seed f4a1) and step 11 (seed f4a2).
- **Corrected by step 7 (2026-12-10).** A cell is no longer a whole `KeptF` in a map by definition and node: it is a `KeptCell` (its value, and the ids of the value blocks it read) in one map by its key. A node's slots are no longer kept until a change set names the node: they come with the cell's evaluation, read together for the cells a pass works out, and are kept nowhere. A cell's own node and its definitions no longer stand among `byHolder`'s and `byDef`'s readers: a node named finds its cells by their keys, and a definition changed by `cellReads`. Step 7's part 3 has the reasons and the bytes.
- Tests: `formula-fields.test.ts` (new, 12: the walk at two seeds of 200 steps, the computed Total and its change set, empty and `#REF!` and back, the cycle, `per-node`, an orphan let go, the formula value's THIS and its key, its cycle, a variable's date, no statement for a write naming nothing read, `fieldNow` keeping nothing). The guard over `formula-fields`, `formula-kept`, `formula-world`, `change-sets`, `formula-candidates`, `connection-formula` and `statement-scans`: 7 files, 304 passed. Over `change-sets-made-at`, `value-labels`, `kept-during-write`, `days-kept`, `row-facts`, `trash-view`, `property-definitions` and `field-formula`: 8 files, 161 passed.

### Step 5. Field columns, tag lists and the thread
**Opus 5.5, high.**

**Files:**
- New `services/formula-field-columns.ts` and `services/formula-tag-lists.ts`.
- [formula-columns.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-columns.ts): a place for the per-property columns.
- `formula-world.ts`: `rows(tagId)` gives carriers.
- [search-worker.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/search-worker.ts) and the long-list read: the property columns for lists past 5,000 rows, as typed arrays.

**Tests:** `formula-fields.test.ts`'s walk gains:
- `SUM([[#invoice]][Total])` and `SUM([[Results]][Price])`;
- carriers tagged and untagged;
- the tag's lineage changed;
- rows moved under a carrier with `CHILDREN`, and siblings moved with `ABOVE`;
- a list past 5,000 rows read on the thread;
- ids sharing hashes (the existing helper).
- A heap line asserting the bytes a row of 2.20.

**Checks:** the guard over the walk files passes.

**As built (2026-12-10).**
- **The lists left the keeper.** `formula-kept.ts` stood at 937 lines and this step took it to 1,106, past the 1,000-line limit, so the lists it reads moved into `services/formula-lists.ts` (`KeptLists`: reading a list whole, here or on the thread, the late reads, and the list side of a take) and the long list's row placing into `services/formula-list-places.ts` (`placeNamed`, moved with no change). The keeper keeps evaluation, the stack and the reverse maps: 890 lines.
- **A tag's list** (`formula-tag-lists.ts`). `listKindOf` tells in one statement whether a link stands for a node gone, a search node, a tag (with `tag_carriers`' count) or a node's rows. `readTagColumns` reads the names at or below the tag through the `tag_lineage` view, the tag blocks below it through `tag_extends` (those in the Trash among them, so a restore is heard), and the live carriers in rowid order, by SQL alone, so the search thread runs it too: the lineage graph `tag-lineage.ts` caches is the main connection's, and a read-only connection's `total_changes()` never moves. A tag's list is read again whole when a tag block of its lineage is named in `blocks`, `places` or a new main-only `formulaTags` (the raw `tagBlock` kind: Extends added or taken away, a tag placed); while `tagNames` names one of its tags, the nodes in `tags` and `blocks` are checked in one statement and placed by a binary search on rowid (`placeTagged`). A change set naming none of its tags reads nothing. Rows kept by rowid (`KeptList.byBlock`) cover a search node's results and a tag's carriers alike.
- **Property columns.** `FieldColumn` (`formula-columns.ts`): a stored property keeps a kind byte, a number, the value block's hash and its place in the hash order (17 bytes a row); a computed one a kind byte and a number (9). Values that are no number, links' targets and formula values' ids sit in maps by row. A splice moves the columns with their rows, the rows new to the list stale. `readFieldRows` (`formula-field-columns.ts`) reads a stored property for any of a list's rows in one statement by their rowids, in 2.9's order; past 5,000 stale rows it goes to the search thread (`formula-field` beside `formula-tag`, two new messages; the other messages are unchanged). A computed column is worked out per row through `RowEvaluating`, whose THIS reads the same list's columns at the row, under the stack key `list:<list> <definition>`; a row reading its own column is a cycle. Past 500 stale rows it is worked out in 8 ms slices, its readers pending meanwhile.
- **What a change does to a row.** A node named in `fields`, `tags`, `blocks` or `lists`, or a value block named in `blocks`, makes its rows stale in every column of every kept list, found by the hashes with no statement, and the list's readers stale; a stale row is read or worked out again when it is next read. A definition whose state changed lets its columns go on every list.
- **Taken default (2026-12-10): a computed column's own reads.** The plan works a row out alone when its node's rows change (`CHILDREN`) or its parent's (`ABOVE`). As built, a row's node's properties and value are left out of the column's reads (a change to them names the row), but the lists a row read stay among them: left out, the keeper dropped those lists after each pass and a read of one landing late reached no reader, so the walk spun forever. A change to a carrier's rows therefore works the whole column out again: one statement a row, as 2.13 prices such a formula, and in slices past 500 rows.
- **Three traps the walk found.** A column's entry that recorded its own key among its reads marked itself stale at every landing; a slice run that made no progress (its rows waiting on a read) landed its readers again at once; and a cycle through a column worked out in slices (a formula summing the column, placed under one of the list's carriers that `CHILDREN` reads) went unseen, since the formula waiting on the column was off the stack, so each landing staled the column again. All three spun forever. The column's key is left out of its reads; a slice run lands its readers only when it worked a row out; the formulas waiting on a column go on the stack beneath it while a slice runs, so a row reading one is a cycle, as when the column is worked out in one go; and a column landing is not staled by its own readers.
- **Previews** read a kept list's column where it is ready; otherwise a row's block in one statement, keeping nothing, and past 5,000 rows too long.
- Tests: `formula-fields.test.ts` gains `SUM([[#invoice]][Total])`, `COUNT([[#invoice]])+SUM([[#bill]][Price])` and `SUM([[Results]][Price])` over a search node; the walk gains Extends toggled and rows moved under a node and among Invoices' rows, and runs at four seeds: two plain, one with the keeper's lengths lowered (whole 2, moved 3, thread 3) and every list, tag and column read late through stand-ins of the thread, and one of those with ids sharing three hashes. Single cases: a node tagged placed by one statement each for the two tag lists kept and no whole read; a lineage change read again; a long list's carriers and properties read on the thread; a search node's results; 17 and 9 bytes a row.
- **Corrected by step 7 (2026-12-10).** A column marked stale keeps its reads until the rows worked out next replace them: the taken default above held while the column was worked out in one go, and a column worked out in slices dropped its lists between them (step 7, part 3). A row reading `CHILDREN` of its own node reads the rows when asked and keeps no list for them. A new column makes its numbers, hashes and order when a row is first set, or takes a whole read's; a list's values that are no number are kept as the read's two arrays in row order, with the rows set since over them, where they sat in a map by row. A field across a list is read through the column at once (`across`), and the aggregates read its numbers there.
- Checks: `formula-fields.test.ts` 19 tests, its walks at 200 steps; the guard over it, `formula-kept`, `formula-world`, `formula-candidates`, `change-sets`, `connection-formula`, `statement-scans` and `search-runs`, 322 tests in 8 files, all passing. With `rowsAgain` taken out three of the four walks fail; with a tag list's change taken out all four do.

### Step 6. The window's landing
**Opus 5.5, medium.**

**Files:**
- [land-changes.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/land-changes.ts): keys add `formula:<key>`, and their holder joins the rows re-read.
- [formula-values.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/formula-values.ts): keys pass through unchanged (a comment line saying so).

**Tests:** `land-changes.test.ts`: a key re-reads its holder's row and topic.

**Checks:** the guard passes.

**As built (2026-12-10).** `landFormulas` gives each name its topic, `formula:<id>` or `formula:<node> <definition>`, and reads again the row of the node a cell's key names (`cellKeyParts` from `@aleph/shared`), where the row is on screen; a formula's own id reads its row as before. A column's key never reaches the window: its entry's value stays empty, so a settle never names it. `formula-values.ts` gains the comment line. The window's other readers of `formulas` were looked for again: `land-changes.ts` alone reads them. `land-changes.test.ts` gains the case (a node's row on screen read again, its cell's topic, a node off screen reading its cell alone): 19 tests, all passing.

### Step 7. Measured on the Mac
**Opus 5.5, medium.**

**Files:** a new `services/formula-perf-fields.test.ts`. Its name holds `formula-perf`, so `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf` runs it with FX2's and FX3's files. It has one line per row of 2.20, at 100,000 and 1,000,000 blocks.

**Checks:** each line within its target, run under the measuring lock as FX3's step 5 was. The numbers go into the As built and, at ship, into the efficiency ledger.

**As built (2026-12-10): stopped, five lines missed by more than half (section 5).** `services/formula-perf-fields.test.ts` grows as many #invoice nodes as the size, each holding its Price and Qty in value blocks of their own (three blocks a node, as every typed value is a block), Total set by `[@Price]*[@Qty]`. The thread's reads are done just before the SUM is made, as FX2's perf test reads its long list, so the main side's work is the keeper's alone. Run with `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf-fields` under the measuring lock, on the Mac.

At 100,000 nodes:

| Line | Measured | Target | Ratio |
|---|---|---|---|
| A digit in a Price a kept Total reads | 4 statements, 0.10 ms | 4, 3 ms | met |
| The same, `SUM([[#invoice]][Total])` kept | 7 statements, 26.6 ms | 16 ms | 1.7, missed |
| A write naming nothing a formula reads | 0 statements, 0.02 ms | 0 | met |
| A key in Total's formula, 1,000 cells kept | 2 statements, 25.9 ms; the column landed in 327 ms | 16 ms; 1 s | 1.6, missed; met |
| The same, a formula reading each node's rows (`COUNT(CHILDREN)`) | 4,006 statements, 81 ms; landed in 1,667 ms | 16 ms; 3 s | 5.1, missed; met |
| The SUM made: the main process's longest hold | 49.5 ms | 16 ms | 3.1, missed |
| The SUM made: landed | 353 ms | 1 s | met |
| A node tagged while the list is kept | 4 statements, 56 ms, no whole read | 3, none | 1.33 |
| The heap | 194 bytes a row, 18.5 MB | 68 bytes (25 + 2 x 17 + 9) | 2.85, missed |
| 10,000 cells kept | 25.2 MB | 5 MB | 5.0, missed |

The SUM's value equals the index's own sum (14,398,805). At 1,000,000 nodes the test ran past its 30-minute limit, growing three million blocks and building the list, and gave no lines: the statement counts at both sizes are therefore unchecked. `formula_fields` and the snapshot's lines wait for steps 8 and 10.

Where the time and the memory go, as far as the run shows:
- The SUM over a column evaluates `[Total]` a row at a time through `fieldAt` (a key built and a read recorded a row): about 0.26 µs a row, so 26 ms at 100,000. A read of the whole column at once would take it under the target.
- A cell is a whole `KeptF` with five sets of reads, its holder's slots and its index entries, about 2.5 KB; 2.12 asks for its value and the value blocks it read.
- A tagged node costs one statement to place it and three to work out the SUM's new row (the row's holder, its Price and its Qty); the 56 ms is the SUM evaluated again over the whole list.
- A formula reading each node's rows keeps a list for each node it reads.

**Fixed on the way.** A computed column's reads were copied whole at every row and indexed again whole at every batch, so a column whose rows each read a list of their own cost the square of its rows: 11.6 s at 20,000 rows. They now grow in place, the keeper indexing only what a batch adds (`BuiltReads`, `indexMore`): 269 ms at 20,000, 1,667 ms at 100,000. The walks hold it (the guard over `formula-fields`, `formula-kept`, `formula-world`, `formula-candidates` and `connection-formula`, 58 tests, passing).

**As built, the second run (2026-12-10): stopped again, three lines missed by more than half (section 5).** The main session took the from-scratch way for each line missed (its decisions 1 to 5), built in parts, each a commit named FX4 step 7, part n. Every line of time is met at 100,000, and at 1,000,000 all but the SUM made's longest hold. The heap and the 10,000 cells are missed at both sizes; the table and what they wait on follow the parts.

- **Part 1, a field across a list read at once (decision 1).** `FormulaWorld` gains `across(of, field)`: a field across `of`'s rows, or with null the rows above THIS, as a `FormulaColumn` (`at(i)`, and `numbers()`: the count, sum, least and greatest when every item is a number or empty). The evaluator reads `X[Total]`, `CHILDREN[Total]` and `ABOVE[Total]` through it when the world has it, and a world without it a row at a time as before (the test world gives both, `across: true`, and `evaluate.test.ts` holds them equal). SUM, AVERAGE, COUNT, COUNTA, MIN and MAX read a column's numbers at once; a column's sum is added in its order as one item, so `SUM(4;list[Total])` adds 4 to the column's sum. The keeper answers from the list's column (`across` in `formula-kept.ts`, `ColumnView` in the new `formula-column-view.ts`): the column read or worked out once for the list, its numbers summed from its typed arrays (`FieldColumn.numbersUpTo`), a formula row of the list read by its id and a stale row pending, as `fieldAt` read them a row at a time. A preview reads a column a row at a time, as before. At 100,000 nodes, a digit in a Price with the SUM kept went from 26.6 ms to 3.7 ms.

- **Part 2, the column's rows found once, and a pending column made no row.** A column's stale rows were looked for from its first row at every batch of 64, so working out a column of n rows cost n²/128 steps (7.8 billion at 1,000,000): `FieldColumn` keeps where its first stale row is. A column still out gives the formula reading it pending with no item made a row (the 100,000 items made and let go took 8 ms of the landing). A stored column's first order is filled by a loop. The perf file's heap is counted after two collections: one leaves the garbage of the reads just made (a list read and dropped measured 150 bytes a row after one collection, none after two). At 100,000 nodes the SUM made's longest hold went from 24.9 ms to 18.0 ms.

- **Part 3, the cells slimmed, a cell's rows read when asked, a row's stored properties read together, the column's numbers kept (decisions 2, 3 and 4).**
  - *Where a cell's 2.7 KB went* (10,000 cells kept, measured by letting each part go in turn, bytes a cell): the reads' six sets 1,023; the node's slots kept 469; the value blocks' readers, a set each, 396; the cell, its key and its map 310; its node among the readers of nodes 198; the value blocks' cells kept 172; the definitions' readers 98.
  - *A cell now* (`KeptCell` in `formula-fields.ts`, 2.12's shape) holds its value and the ids of the value blocks it read; any other read (a list, the clock, another node) keeps a `Reads` of its own. Its node's slots (whether it has each property its formula links, and the first value's block with that block's text) come in one statement with its evaluation, for every cell of one definition a pass works out together (`prefetch`, one statement a definition), and are kept nowhere. Its own node and its definitions get no entry: a node named in a change set finds its cells by their keys, and a definition changed finds the cells of every definition whose cells read it (`cellReads`, kept for the session). The keeper's readers keep one reader as itself, and a set only from a second (`Readers`, the new `formula-readers.ts`).
  - *THIS's rows* (decision 3): a cell or a column's row reading `CHILDREN` reads its node's rows when asked, as ids with their cells (`readRowsNow`), and keeps no list; it reads them again when a change set names that node among its lists, or names a row it read. A node's rows another formula reads are kept as before, and used.
  - *A row's stored properties together* (the tagged line's fourth statement): a column read here brings the list's other stored columns' stale rows in the same statement (`readFieldRowsOf`, each row naming its property); the thread's read keeps its one property.
  - *The numbers kept by the change alone* (decision 4): a column keeps its count, sum, least and greatest while every row is a whole number or empty; a row set again, gone stale, or taken out of the list (a node untagged) changes them by its own number, and a row that held the least or the greatest leaves those two to be read again. Kept only for whole numbers under 2^47, where adding and taking away gives the sum of the rows added in order, bit for bit; a row that is anything else lets them go, and they are read from the column when next asked. `formula-columns.test.ts` (new) holds them to a read of the rows in order after each of 400 changes, at three seeds.
  - *The hash order kept in place*: a column's rows whose value block changed were sorted again whole at the next change set (100 ms at 1,000,000 rows); they are now merged back into the order in one walk, and a list's splice carries the column's order with it.
  - *A cell's rows read with its pass's*: the cells one pass works out read their nodes' rows (`CHILDREN`) in one statement the first time one asks (`FormulaFields.rowsOf`, `readRowsOfMany`), as their slots come. A key in Total's formula reading `COUNT(CHILDREN)` went from 2,005 statements to 4. The slots' statement reads the tags binding each definition once (`dt`), where it read them again for every node: a key with 1,000 cells went from 24 ms to 13 ms.
  - *A column read whole, landed whole* (decision 5, at 1,000,000): a stored column whose every row is stale asks for the list's rowids as they stand, and its read lands by taking the read's arrays (`FieldColumn.fill`): no row set one at a time. The thread's read makes the hash order and the column's numbers where it runs (`readFieldRows`), so neither the sort nor the sum is done on the main process. A new column makes its numbers, hashes and order only when a row is first set one at a time. A computed column keeps its numbers from its first row, so a SUM over it reads them when the column is worked out, with no pass over a million rows; a column holding a row that is no whole number reads them once until a row changes. A list's values that are no number (its carriers' names) are taken as the read gives them, two arrays in row order, with the rows set since kept over them (`RowValues`): no map of a million entries made at a landing or a splice. A column still out gives SUM, COUNT and the rest no numbers to read: they see none, with no item made a row. A column's rows in one batch are worked out by one world moved from row to row (`RowEvaluating.moveTo`), so a million rows make no million worlds and their sets.
  - *Found and fixed: a column waiting on a list read late spun forever.* A computed column whose rows read `ABOVE` under a list read on the thread was let go of its reads when the list landed, so the keeper dropped the list, and the next slice read it again: the 600-step walk at seeds f4a3 and f4a4 never settled (it did before this part too, at 400 steps). A column marked stale now keeps its reads indexed until the rows worked out next replace them (`renew`). `formula-fields.test.ts` gains the case, which fails with the old reads let go.
  - *The fixture* rests the kept graph's log while it grows the nodes, as a load does, and leaves the graph without them: settling three million blocks at the first change set took 90 s at 1,000,000. The 1,000,000 run now takes under two minutes (the fixture 70 s).

The numbers after part 3, `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf-fields` under the measuring lock, both sizes in one run:

| Line | 100,000 | 1,000,000 | Target | Held |
|---|---|---|---|---|
| A digit in a Price a kept Total reads | 1 statement, 0.11 ms | 1 statement, 0.07 ms | 4, 3 ms | met |
| The same, `SUM([[#invoice]][Total])` kept | 3 statements, 0.3 ms | 3 statements, 1.5 ms | 16 ms; 150 ms | met |
| A write naming nothing a formula reads | 0 statements, 0.02 ms | 0 statements, 0.01 ms | 0 | met |
| A key in Total's formula, 1,000 cells kept | 3 statements, 12.2 ms; landed in 199 ms | 3 statements, 12.2 ms; landed in 1,935 ms | 16 ms; 1 s at 100,000 | met |
| The same, `COUNT(CHILDREN)` | 4 statements, 12.8 ms; landed in 594 ms | 4 statements, 13.6 ms; landed in 6,328 ms | 16 ms; 3 s at 100,000 | met |
| The SUM made: the longest hold | 10.0 ms | 35.4 ms (13 to 14 ms in half the runs) | 16 ms | 1,000,000: 2.2, missed |
| The SUM made: landed | 182 ms | 2,162 ms | 1 s; 8 s | met |
| A node tagged while the list is kept | 3 statements, 9.7 ms, no whole read | 3 statements, 112 ms, no whole read | 3, none | met |
| The heap | 168 bytes a row, 16.0 MB | 169 bytes a row, 161.5 MB | 68 bytes; 100 MB | 2.5, missed |
| 10,000 cells kept | 8.35 MB | 8.33 MB | 5 MB | 1.7, missed |

The SUM equals the index's own sum at both sizes (14,398,805 and 143,996,893), and the same writes run as many statements at both sizes.

What the three lines missed wait on:
- *The heap.* Of the 168 bytes a row, 92 are the list's values that are no number: each carrier's name, a text value and its string, kept for every row of the #invoice list (measured by letting them go). 2.20's 25 bytes a row hold no such value. Leaving them out means a row's text is read from its block when a formula asks for it (COUNTA and the aggregates read the kinds alone), which none of decisions 1 to 5 covers: the main session's call.
- *The SUM made's longest hold at 1,000,000.* A slice works rows for 8 ms. In the runs over 16 ms, one row of a batch took 14 to 30 ms, with no statement in it: a collection of the old heap, whose length follows the objects alive. In the runs where the collector worked in short steps (3 to 6 ms each), the hold stayed at 13 to 14 ms. The million names above are most of those objects, so this line waits on the heap's.
- *10,000 cells: 875 bytes a cell.* What is left is the cell, its key, the ids of its two value blocks (Price and Qty) and those value blocks' entries among the readers. Part 3 measured the other parts gone; these were not measured one by one. Under 500 bytes means trimming these further, past what decision 2 named: the main session's call.

**As built, the third run (2026-12-10): every line of 2.20 met at both sizes.** Part 4 takes the from-scratch way for the three lines the second run missed, part 5 is the loader's fix (step 4's As built), and part 6 brings a node tagged under a frame. The table is at the end.

- **Part 4, no text kept; a cell trimmed; the hold measured without the thread's garbage.**
  - *A list and a stored column keep no text* (the heap). A row's kind byte now says what it is: a number, a date, a date with a time, a truth (each held in the row's number: a date as its day count, kept there only when it reads back the same), text, a link, or another value such as an error (`packCell`, `unpackCell` in `formula-cells.ts`). `ListColumns` and `FieldColumn` lost their `own` values; a computed column alone keeps a row's text or error, since no block holds it. The carriers' names are never read into a list, kept or sent between threads.
  - *The aggregates read the kinds.* The evaluator reads a plain list (`[[Expenses]]`, `CHILDREN`, `ABOVE`) through `across(of, null)` when the world has it, as it reads a property across a list since part 1; `RowsView` (`formula-column-view.ts`) answers from the list's arrays. `FormulaNumbers` gains `texts`: a column's numbers stand when every row is a number, text or empty, COUNTA adds the texts, and SUM, AVERAGE, COUNT, MIN and MAX leave them out. A formula row of the list is read by its result. `evaluate.test.ts` holds 20 formulas equal with a list read a row at a time and at once.
  - *A row's text is read when a formula asks for it* (`RowsAsked`, the new `formula-rows-asked.ts`; `readCellsAt` in `formula-world.ts`, `readFieldCells` in `formula-field-columns.ts`). A criterion, a comparison or `&` reads the row's block by its rowid, the asking rows after it with it in one statement: 16 rows at the first miss, four times as many at each miss after, up to 512, one window held for the one evaluation. A list holding a date, a truth, a link or an error sends its aggregates the same way, a row at a time.
  - **Taken default (2026-12-10): the cost of text criteria over a long list.** `COUNTIF([[#invoice]];"A*")` over a million names now reads them 512 at a statement at each evaluation, about 2,000 statements, where the names kept in memory cost none and 92 bytes a row for every list. Formulas that sum or count pay nothing. A list whose text criteria are slow can keep its texts in a column of their own later, for that list alone; nothing built here rules it out.
  - *A list's numbers are made with its first number.* A list whose rows hold no number but zero keeps no `nums` array (`ColumnsBuilder`, `KeptList.setCell`, `splice`): a tag's carriers, named in words, keep 17 bytes a row where 2.20 counts 25. The heap at 1,000,000 was 67 to 68.3 bytes a row without this, on a target of 68 that is the arrays' own sum.
  - *Where a cell's 875 bytes went* (10,000 cells kept, each part let go in turn, bytes a cell): its node's slots, kept by a window's read of its key, 365; the cell's array of value ids with the two id strings 167; the value blocks' entries among the readers 92; the cell 80 and its key's string 107; the cells' map 46; its value 40.
  - *A cell now*: a window's keys read their nodes' slots in one statement for each definition and keep none (`KeptFields.prefetch` with `asked`, `batchOf`): `valuesOf` had read them a key at a time and kept them until a change named the node. The first two value ids sit in fields of the cell (`KeptCell.first`, `second`), with no array. What is left, by the same measure: the two id strings 103, the readers' entries 91, the cell 88, its key 107, the cells' map 46, its value 40.
  - *Tried and dropped: the cells indexed by a 32-bit hash of the ids they read.* It saves the two id strings (about 100 bytes a cell), and makes a cell a reader of every id sharing a hash. The walk with ids that share hashes (seed f4a4) never settled: a column landing marked cells that had not read it, their readers' columns were worked out again, and those landed in turn. The ids stay exact.
  - *The SUM made's longest hold at 1,000,000 was the test's own.* The perf file does the thread's reads on the main thread, just before the SUM is made, and their garbage stayed on its heap: 341 MB of dead rows when the hold was measured. With that much heap no major collection ran while the column was worked out, and two turns took 16 and 32 ms with no statement and no collection in them, each inside one row, at rows 338,000 and 688,000: with the 11,000 entries a table already held, the sizes at which a hash table of V8's own doubles. Which table was not found; a major collection empties it. With the reads' garbage collected first, the heap is 33 MB, as the main process's is, a major collection runs every 165 ms for 2 ms, and no turn passes 11 ms. The perf file now collects before the hold is measured. The 8 ms slice is as it was.

- **Part 6, a row put in or taken out in place (the tagged line's hold).** After part 4 a node tagged while a 1,000,000-row list is kept still held the main process 66 ms (112 before it; 6.3 ms at 100,000): the splice made every array of the list and of its three columns again, and each hash order through arrays of a million numbers. 2.20 held its statements alone. Now a splice of four rows or fewer (a node tagged or untagged, a row made, deleted or moved) moves the rows after the change in place (`KeptList.rowIn`, `rowOut`, the same on `FieldColumn`; the new `formula-row-arrays.ts`): each array is made with room for a 64th more rows, 64 at least, and grows into it; a hash order is renumbered in one pass and the row placed or taken by a binary search; a copy is made only when the room runs out. An array a read hands over whole keeps its room across the thread (`adopt`). A larger splice makes the arrays again in one walk, as before. 2.20's line gains the hold: 16 ms, held on the slowest of the five takes, the first, which nothing has warmed. `formula-columns.test.ts` gains a walk: 300 splices and sets at three seeds, ids sharing hashes, every array, each hash order, the formula rows, the stale rows and the kept numbers held to the rows themselves after each; it fails with one renumbering off by one.

The numbers after part 6, both sizes in one run:

| Line | 100,000 | 1,000,000 | Target | Held |
|---|---|---|---|---|
| A digit in a Price a kept Total reads | 1 statement, 0.11 ms | 1 statement, 0.07 ms | 4, 3 ms | met |
| The same, `SUM([[#invoice]][Total])` kept | 3 statements, 0.3 ms | 3 statements, 1.4 ms | 16 ms; 150 ms | met |
| A write naming nothing a formula reads | 0 statements, 0.02 ms | 0 statements, 0.01 ms | 0 | met |
| A key in Total's formula, 1,000 cells kept | 3 statements, 12.0 ms; landed in 201 ms | 3 statements, 12.0 ms; landed in 1,868 ms | 16 ms; 1 s at 100,000 | met |
| The same, `COUNT(CHILDREN)` | 4 statements, 13.1 ms; landed in 661 ms | 4 statements, 14.0 ms; landed in 6,802 ms | 16 ms; 3 s at 100,000 | met |
| The SUM made: the longest hold | 8.5 ms | 10.5 ms | 16 ms | met |
| The SUM made: landed | 181 ms | 2,289 ms | 1 s; 8 s | met |
| A node tagged while the list is kept | 3 statements, 0.5 ms (the slowest of five 1.1 ms), no whole read | 3 statements, 2.0 ms (the slowest of five 5.9 ms), no whole read | 3, 16 ms, none | met |
| The heap | 55.5 bytes a row, 5.3 MB | 60.8 bytes a row, 58.0 MB | 68 bytes; 100 MB | met |
| 10,000 cells kept | 4.40 MB | 4.38 MB | 5 MB | met |

The take of a key with `COUNT(CHILDREN)` is one take, with no best of five: at 100,000 it read 13.1 to 14.6 ms in seven runs and 18.5 ms in one, over its 16.

The SUM equals the index's own sum at both sizes (14,398,805 and 143,996,893), and the same writes run as many statements at both sizes. FX2's and FX3's lines were run again, since a plain list is now read at once (`formula-perf.test.ts`, both sizes, all met): a digit in a SUM over 999,000 rows takes 35.5 ms against 150, and the keeper's heap is 25 bytes a row against 64.

### Step 8. The window: settings, computed values, formula values
**Opus 5.5, high.**

**Files:**
- First, move `typeMismatchLabel` into `src/lib/value-mismatch.ts`.
- [PropertySettingsRows.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PropertySettingsRows.tsx): the Set by row on every type, its choices, the rows that hide, the formula row under Set by.
- [definition-rows.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/definition-rows.ts): `definitionRows(mode, setBy, rows, nested)` returns `formula` as well; the first formula child is hidden unless Set by is Formula.
- `usePropertyDefinitions.ts`: `setSetBy`.
- `PropertyField.tsx` or a new `ComputedFieldValue.tsx`: the computed value.
- `BlockPropertiesSection.tsx`: the formula branch.
- `decoration.ts`: `formulaValue`.
- `PropertyValueOutlineItem.tsx`: the `formula` option, in place, on the existing line; the mismatch skip.
- `useRowEditor.tsx`: the `canBecome` rule, and no `=` under a definition.
- `PropertyField.tsx`: the `+` row fallback, only if needed.
- [useRowFormula.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/outline-item/useRowFormula.tsx): property pills skipped.
- The copy through the ux-writing skill.

**Tests:**
- A new `e2e/formula-fields.spec.ts`, set up from org source as [field-defaults.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/field-defaults.spec.ts) is:
  - Set by · Formula makes the row with the caret after `=`;
  - typing the formula shows Total on a carrier;
  - a typed Qty updates Total;
  - `=` in an empty Note value and in the `+` row makes a formula, whose result shows;
  - `=` in a Date value types `=`;
  - undo and redo;
  - Set by back to You hides the row, and Formula brings it back;
  - `#REF!` for `[@Total]` in Total;
  - ARIA;
  - the ink baseline in both themes (2.18).
- Unit: `definition-rows.test.ts`, `decoration` and `useRowEditor` cases.

**Checks:** the spec passes on a scratch build (section 4).

**As built (2026-12-10).**
- **Set by on every type.** `PropertySettingsRows.tsx` shows Set by under Type on every type, with You, the type's variables and Formula (`setByChoices`). Picking Formula runs `setSetBy` (`usePropertyDefinitions.ts`): one undo step, `property-set-by-<id>`, which writes `:SET_BY: formula` and, where the definition has no formula row, makes one (`createFieldFormula`); the caret lands after its `=`. Picking You hides the row and keeps it; Formula shows it again. While Set by is Formula, Values and its own rows, the relation rows and Suggest saved hide; Multi, Fill from the parent and Default show only while Set by is You, as before.
- **The formula row under Set by.** `definitionRows(mode, setBy, rows, nested)` sends a definition's first formula row to the rows drawn under a setting and hides it while Set by isn't Formula, with search and options rows hidden while it is. Values' own rows and the formula row never show together, so they share the one slot (`valuesRows`) and `DefinitionRows.under` (`'values' | 'set-by'`) says which setting they sit under; `PropertySettingsRows` places them by it. `OutlineItem.tsx` gains no line. The rows arrive and leave as Values' own rows do (`arriveAsSpace`, `leaveAsSpace`), keyed by the setting they sit under, so a switch from Nodes to Formula plays the arrival. Set by reaches the rows through `PropertyDefinitionsContext`'s new `setBy` store, read by id as `modes` is (`usePropertyDefinitionSetBy`).
- **A computed value** (`ComputedFieldValue` in `PropertyField.tsx`, the formula branch of the field the Properties section draws) reads its cell's value from the window's store (`useFormulaValue(formulaCellKey(holder, def))`) and draws it read only, as a variable's date is drawn, on the stored values' baseline (0.50 px off in both themes, measured from pixels). Its three states: pending `…` in the faint ink, the value in tabular figures, an error's token in the danger ink with its words on hover. No motion: a value changes in place, as a formula row's does.
- **A formula value.** `propertyValueRow` takes `formula` where the property takes one (`takesFormula`), and `equalsMakesFormula` (`formula-text.ts`) is the one rule for where `=` makes a formula: a plain row outside a definition, or an empty value row of such a property; never a task, and never a row under a definition. `typeMismatchLabel` moved to `src/lib/value-mismatch.ts` and skips a formula value. The `+` row's held `=` works through the plain path, so the plan's fallback wasn't needed.
- **Done here from 2.15:** property pills show no faint value (`useLinkValues` skips a link inside a property's brackets), and a column formula shows its text at rest with no value and no rest view.
- **Copy** (the ux-writing skill, `docs/voice-and-words.md`): the choice is "Formula"; the value's hover is "Set by a formula", or an error's words; a screen reader hears "Total: 36. Set by a formula.", and "Calculating…" while pending.
- **Specs changed.** Set by now shows on a free property, so `e2e/field-settings.ts`' `freeFieldSettings` and `row-consistency.spec.ts`' two lists gain it. `outline-edit.test.ts`' call of `definitionRows` gains the argument: Codebase-Memory's `trace_path` missed that caller, as it leaves tests out, and the typecheck caught it.
- **Tests.** `e2e/formula-fields.spec.ts`, new: 5 tests, all passing on a scratch build (Set by · Formula and the caret, a carrier's Total, You and Formula again; undo and redo in one step; a typed Qty changes Total from 36 to 48, `#REF!` for a formula reading itself, read only, ARIA; `=` in an empty Note value and in the `+` row, Backspace, `=` typed as text in a Date; the baseline in both themes). Unit: `decoration`, `definition-rows`, `value-mismatch` and `formula-text` (new) and `outline-edit`, 42 tests in 5 files. Section 4's guard with this step's files, 310 tests in 14 files (`org-sync/reload.test.ts`, which section 4 names, doesn't exist). The e2e guard (`formula-rows`, `formula-picker`, `formula-pointing`, `field-defaults`, `packaged-app`, `row-consistency`, `field-own-rows`, `values-nodes`, `property-value-editing`, `inverse-relations`, `properties-anchor`, `tag-tasks`, `undo-coverage`): 107 passed.
- **How to try it** (in Aleph rebuilt on this step):
  1. Open a tag's Fields and expand a Number field, say Total. Its settings show Set by under Type. Pick Formula. A row with `=` appears under Set by, the caret after it.
  2. Type `=2*3` and press Esc. Every node carrying the tag shows Total 6, faint while it works out, read only.
  3. Set Set by back to You. The formula row goes and Values comes back; set Formula again and the row returns with its text.
  4. Press Cmd+Z: Set by goes back with its row in one step.
  5. On a node with a free field, say Note, type `=1+1` in its empty value. It becomes a formula and shows 2. In a Date field, `=` types as text.

**Corrected (2026-12-11, backlog #1555).** Backspace on the `=` of a property's formula made the row a plain note, as FX2's rule for a formula row does, and left Set by on Formula with no formula.
- The property's formula keeps its kind: `setBlockKind` refuses to change a definition's first formula row (`assertKindChangeAllowed`, `block-kind-change.ts`), so no write unmakes it, whoever sends it.
- In the window a formula right under a definition has no unmake gesture: Backspace on its lone `=` rings and changes nothing (`useFormulaRow`'s `keepsKind`).
- Its text emptied another way (select all, cut), it takes its `=` back when the caret leaves, where an empty row is put in the Trash (`useRowPointer.tsx`). An empty formula has no width to click, so the empty state is the `=` Set by · Formula makes.
- Tests: `field-formula.test.ts` (the unmake write and `setBlockKind` refused, the kind kept with no text and with words; it fails with the check taken out), `e2e/formula-fields.spec.ts` (Backspace, the text emptied, typed again, a node's value).
- Seen and left: while a property's formula is `=` alone, its nodes show `#ERROR!` ("This formula can’t be read."). Not checked: what the row's own delete (Cmd+Shift+Backspace) leaves of Set by.

### Step 9. The property picker and tags in the picker
**Opus 5.5, high.**

**Files:**
- New `services/formula-field-candidates.ts`: `formula_fields`.
- [formula-candidates.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-candidates.ts): tags for list and either places.
- Registry and `formula-ipc.ts`.
- `useFormulaAssist.ts` and [FormulaPicker.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/FormulaPicker.tsx): the Properties and Tags groups, `]` picks.

**Tests:**
- A new `formula-field-candidates.test.ts`: each of 2.15's five cases on an invented invoice page, with statements equal at two sizes.
- `formula-candidates.test.ts`: tag candidates fit list places only.
- `formula-assist.test.ts`: `]` picks.
- `e2e/formula-fields.spec.ts` gains:
  - `[@` lists Price and Qty with their values;
  - Enter and `]` pick;
  - `SUM(` lists the `#invoice` tag;
  - `[` after it lists Total;
  - ARIA;
  - D152's pixels in both themes.

**Checks:** the guard and the spec pass.

**As built (2026-12-10).**
- **`formula_fields`** (`services/formula-field-candidates.ts`, the registry, `formula-ipc.ts`, a read in the activity log's map): 2.15's five cases, matched by name with `rankByWords`, up to 20. THIS in a formula value finds its holder and its own property in one statement; THIS in a property's own formula, the tags binding the definition (`BINDING_TAGS`), each tag's fields in binding order; a tag link, `effectiveFieldIds`; a search node, its first 200 results; a node with rows, its first 200 rows; a node with none, its own properties, which THIS in a formula row reads too. A list's rows' properties are their tags' and their own, counted, the most common first and then as the first row lists them; each tag's fields are read once, since the lineage's cache asks the index whether it is current at every read (one statement a row before this was caught by the two-size test). THIS and a single node give each property's value through `fieldNow`, kept nowhere.
- **Taken default (2026-12-10): CHILDREN and ABOVE.** 2.15 names five cases; `CHILDREN[` and `ABOVE[` read THIS's rows, and the rows above THIS, by the list rule. In a property's own formula THIS is every node with the property, so their rows are unknown: there the list offers every property, by name.
- **Tags in the picker** (`formula-candidates.ts`): where the place takes a list (the fit rule's new `tag` case: list and either places, never a value place), the tags under the Tags anchor named by the typed word, matched as a tag picker matches them (`_` read as a space), up to 20, after the nodes, with `tag_carriers`' count, settled first as every reader of a count does. Nothing typed offers no tag. `FormulaCandidate` and `FormulaFitNode` gain `tag`. `formula-candidates.test.ts`' test of a word in list and value places now expects the list place's two statements more, and settles the counts in its set-up as a change set does.
- **The window** (`formula-assist.ts`, `FormulaPicker.tsx`, `formula-picker-values.ts`): inside a field's brackets the store opens on the name typed since `[` or `[@` (`fieldOpen`) and asks at once, with no pause, so a `]` typed on a name finds it; `Enter` or `Tab` puts in the highlighted property's link and `]` (the link alone, the caret past it, before a `]` already there); a `]` typed on a name the list holds exactly, case and accents aside, picks it, and otherwise types. A property's title is its name as the Properties list shows it (`formatPropertyName`); its value shows at the line's end as a node's does. The groups' labels follow one rule (`groupLabels`): Functions, Nodes and Tags when the list holds two of them, the near rows' always, and Properties always, since the brackets list nothing else (taken default, 2026-12-10). A tag's row reads `#invoice` with its count. Empty states: "No properties match “{typed}”." and "This node has no properties.", from 2.19 through the ux-writing skill.
- **States and motion:** FX3's (the picker pops from the word and leaves as the @ menu does; rows, highlight and values change at once).
- **Seen on the way.** A `=` typed in an empty value makes it a formula a moment later, and its editor becomes the formula's: `[@` typed in that moment opens no list until the next key. The spec waits for the formula's glyph. A `]` typed before the list has answered for the name types a plain `]`.
- **Tests.** `formula-field-candidates.test.ts`, new: 8 tests (the five cases, the match, CHILDREN and ABOVE, and the statements equal with 2 invoices and 600 for each of the five). `formula-candidates.test.ts`: tags where a list is taken only, 12 tests. `fit.test.ts`: a tag's fit. `formula-assist.test.ts`: the brackets' store, Enter and `]`, the tags' order, 33 tests. `e2e/formula-fields.spec.ts` gains 3: `[@` lists Price, Qty and Total with 12, 3 and 36, Note left out, under Properties, ARIA, Enter and `]` put them in and Note works out 36; `SUM(invo` offers #invoice with "1 node", `[` after it lists its properties with no value, `Total]` picks, and the row shows 36; a property's value on its title's capitals, 0.25 px in both themes. Section 4's e2e list on a scratch build (`formula-fields`, `formula-picker`, `formula-pointing`, `formula-rows`, `field-defaults`, `packaged-app`): 52 passed. Section 4's desktop guard with this step's files: 332 tests in 14 files; the shared formula tests, 579.
- **How to try it** (in Aleph rebuilt on this step):
  1. On a node with a tag whose fields include Price and Qty, open an empty free property, type `=`, then `[@`. A list headed Properties shows the node's other properties with their values.
  2. Press Enter. The first property goes in as a pill, with its `]`.
  3. Type `*[@qty]`. The `]` puts Qty in. Press Esc: the value works out.
  4. In a new row type `=SUM(` and part of a tag's name. The tag shows as `#name` with how many nodes carry it. Press Enter, type `[`, and the tag's properties show.

**Corrected (2026-12-11, backlog #1556).** Section 7's steps were written from this plan and never walked in the app. Walked on a scratch build, in a node's Properties with Total, Price and Qty bound by its tag, they showed four things.
- **A node kept showing nothing for a property whose formula came back.** A window reads a cell's key once and then only when a change set names it (`formula-values.ts`), and the keeper let a cell go when its definition lost its formula or its node the property (2.12), so nothing named the key once it had a value again: Set by · You and Formula again, a formula row made anew, a node untagged and tagged, a property put in the Trash and restored. `KeptFields` now remembers such keys (`lapsed`: a cell let go, and a window's read of a key that kept no cell while its definition is set by a formula), and a change set that names the node or changes the definition makes the cell again and marks it, so its value goes out by name. A write naming none of them still runs no statement.
- **`[` alone opened nothing.** The grammar reads a property of THIS as `[@Price]`, and a `[` after `=` or an operator was a syntax error with no list. **Taken default (2026-12-11):** a `[` typed where a value is due opens THIS's properties as `[@` does (`formulaSlotAt`), and a pick, by Enter or by a `]` typed on a name the list holds, writes the `@` with the link, so the file holds the one spelling. A spreadsheet's table takes `[Price]` the same way. A name typed in `[…]` that the list doesn't hold stays a syntax error, as before.
- **Step 9's `+[@Total]` gives `#NAME?`.** The list in a property's own formula leaves the property itself out, so the name links nothing. `#REF!` for a property reading itself is reached by a paste or a file edit, and `e2e/formula-fields.spec.ts` holds it from a file.
- **A property picked as a node.** Left open, for the user (backlog #1556's brief): `@` in a property's own formula lists the other properties as nodes, and a click on a property's row links its definition. Such a link reads the definition's name as text, the same for every node, and fits no number place, so after `*` neither offers it and nothing says why.
- Tests: `formula-fields.test.ts` (a window's key named at each of the four returns, and a key first read on a node without the property; it fails without `lapsed`), `slot.test.ts` (a `[` where a value is due, and none after a number), `formula-assist.test.ts` (the list at `[`, the `@` written by Enter and by `]`, none after `THIS`), `e2e/formula-fields.spec.ts` (a node's value after You and Formula again; `[` in a property's own formula, its picks and the value worked out).

**Corrected (2026-12-11, backlog #1556, the property picked as a node).** Decided by the main session, the from-scratch design: in a property's own formula a property picked with `@`, a click on a property's row, and a click on one node's value of it (the 10 of one invoice) all mean each node's own value, `[@link]`, exactly what `[` writes. A property's name as text is typed in quotes. Anywhere else (a formula row, a formula value, a sentence) nothing changed: a click or `@` links the row.
- **The fit rule** (`fit.ts`): a node read as a property (`FormulaFitNode.field`) fits a value or either place by what its type yields (`fieldCellKind`: Number a number, Date a date, Yes/No a test, Free text, set by a formula a formula's value, set by Created or Updated a date), as `'field'`, and no list place. After `*` a Number property fits and a Free one doesn't, as for any row.
- **The main process** (`services/formula-own-fields.ts`): a formula knows it is a property's own from its first place, under a definition, a column of the statement `placesOf` already ran. There `formula_candidates` puts the properties of the tags that have it first, the property itself left out, and a node found that is a definition or one node's value (`standingFields`, one statement) goes in as its property; `formula_fits` answers such a node `{ as: 'field', id, name }`. Elsewhere both read no statement more.
- **The window:** a pick or a press of a property writes `[@link]` (`nodeContent`), with no sum asked; the picker lists them first under Properties, and Nodes gets its label when both show. Pointing takes the property's id and name from the answer, with no read of the label: the node pressed may be one invoice's value.
- **Tests:** `fit.test.ts` (each type's places); `formula-field-candidates.test.ts`, 4 new (`@` in a property's own formula, by what the place takes; a click on a property's row and on one node's value; the same rows anywhere else, linked; the statements equal with 2 invoices and 600, none reading a large table whole); `formula-candidates.test.ts` reads the fits' new answer; `formula-assist.test.ts`, 2 new (a pick and a point write `[@…]`); `formula-pointing.test.ts`, 1 new (a property pressed by one node's value); `e2e/formula-fields.spec.ts`, 2 new, on the shape of the item (Total, Price and Quantity bound by `#invoice`, invoices at 10 × 2 and 12 × 3): a click on Price's row, `*`, `@` and Quantity give 20 and 36; Total's formula opened on Invoice A, a click on its 10 and its 2 write `[@price]*[@quantity]`. Both fail on the build before the fix (`=price`, `=10`).
- Section 7 was rewritten and walked on a scratch build.

### Step 10. Show, the MCP, the snapshot and the phone
**Opus 5.5, medium.**

**Files:**
- [views.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/views.ts) and `view-fields.ts`.
- [connection-tools.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/connection-tools.ts).
- `org-sync/snapshot.ts`, `org-sync/snapshot-builds.ts`, `snapshot-format.ts`.
- [RowView.swift](/Users/migueltavares/Documents/claude/aleph/packages/mobile/Aleph/RowView.swift).

**Tests:**
- `views.test.ts`: Show displays a computed value and a formula value's result.
- `connection-tools.test.ts`: `read_node`, `tags_and_properties` and the refusal.
- `snapshot-format.test.ts`: a computed property's values.
- A Swift test in `packages/mobile/AlephTests/`, beside FX2's formula test: a value node with `formula` draws its value.

**Checks:**
- The guard passes.
- `xcodebuild … test` as section 4 gives the "✔ Test run with N tests" line, all passing.

**As built (2026-12-10).**
- **Part 1, the walk reaches `create_field_formula`.** `walk-paths.test.ts` failed since step 3: no shared walk called `createFieldFormula`, which the channel routes to. The writer's walk (`test-support/writer-workspace.ts`) gains a case: Set by turned to Formula on a free property, its `=` written under the definition, its formula typed reading another property of each holder, then Set by back to You with the row kept, each step checked as every case's is. The channel needs no excuse. Run with it, every test file that iterates the walk's cases: `walk-paths`, `org-writer`, `change-sets`, `change-sets-made-at`, `save-job`, `kept-index`, `saved-files-load`, `document` (8 files, 543 passed, 1 expected fail), and `devices-cases`, `devices-after-a-take`, `search-kept`, `list-kept`, `holders-kept`, `days-kept`, `row-facts`, `unlinked-kept`, `file-nodes`, `list-rows`, `list-filter`, `list-window`, `indexer`, `semantic-documents` (14 files, 1,099 passed).
- **Part 2, Show on a list.** `shownDetails` (`views.ts`) reads a definition's Set by with its name: a property set by a formula shows the value worked out for each row (`computedShown`, the new `view-formulas.ts`), read through the keeper's `valuesOf` on the rows' keys, so each cell is kept from then on and a change to what it reads names the row's key, which reads the row on screen again (step 6); a value whose block is a formula shows its result (`formulaValueShown`, the keeper's `fact`). Each shows as a row's rest view shows it, an error by its token, `…` while it is worked out (`keptShownText`, new in `@aleph/shared`'s `formula/shown.ts`, which the picker's values now read too, where `formula-picker-values.ts` held its own copy). A row without the property shows nothing, as a row with no value does. To reach the keeper, `placeInView`, `placeWindowInView` and `viewDetails` take the context where they took the index (their callers: `child-rows`, `list-window`, `search`, `snapshot`; Codebase-Memory's `trace_path` named the nine, and no test calls them). With no keeper (the snapshot's thread), a computed property shows nothing and a formula value `…`; the phone draws no Show. The View options (`ViewPanel.tsx`) leave a property set by a formula out of Sort and Group, unless it is the one chosen already, reading every definition's Set by through the new `usePropertyDefinitionsSetBy` (`PropertyDefinitionsContext.tsx`); Show lists it as before, since `viewFieldIds` finds it through the rows' tags. The invoice workspace `formula-fields.test.ts` built moved to `test-support/invoice-workspace.ts`, where the views test reads it too. Tests: `views.test.ts` gains 2 (Total worked out as Show reads it and kept, Note's result landing with the keeper's open, Invoice 2's empty Note left out, a cycle's `#REF!`, a number grouped in threes; with no keeper, nothing and `…`), 18 in the file; `shown.test.ts` (shared) gains `keptShownText`; with them `view-fields`, `list-window`, `formula-fields`, `formula-picker-values` and `snapshot`: 6 files, 129 passed. `e2e/formula-fields.spec.ts` gains 1 (below, with the scratch build's run).
- **Part 3, the MCP.** `read_node`'s properties (`propertiesOf` in `connection-tools.ts`) give a property set by a formula as the value worked out for the node (`computedForApp`, through `fieldValueForConnection`, keeping nothing), and a value that is a formula as its result: the text Aleph shows at rest, `{ error: { token, words } }`, or `{ calculating: true }`; an empty value reads as `[]`, as an empty property does. The values the node held before Set by became Formula are not read. `tags_and_properties` gives a property set by a formula its `formula`, its text in the workspace's marks (`formulaShownText`, links as Org links). `set_property` and `clear_property` refuse it, writing nothing: "Total is set by a formula, so it can’t be written. The person changes its formula in Aleph." The guide gains: "A property set by a formula works out its value for each node that has it. read_node shows the value; set_property and clear_property can’t write it." Both through the ux-writing skill; the refusal says who changes the formula, since no tool lets an app change one, and the guide's line names `clear_property` too. FX2's `formulaOf` moved with the new reads into `services/connection-formulas.ts`; `connection-tools.ts` stands at 935 lines. Tests in `connection-formula.test.ts` (FX2's file for formulas through the connection, where the plan named `connection-tools.test.ts`): 5 new, over the invoice workspace (the values and a formula value's result, an error's token and words and `calculating`, the formula in `tags_and_properties`, the two refusals writing nothing, the guide's line); with `connection-tools`, `formula-fields` and `connections`, 4 files, 72 passed.
- **Part 4, the snapshot and the phone.** The build, on the snapshot's thread, lists the properties set by a formula that the snapshot's nodes have, each with those nodes (`computedFields`, `computedFieldsOf` in the new `org-sync/snapshot-computed.ts`): one statement over the live definitions set by a formula that hold their formula row, the tags binding each (through their lineage) and the nodes carrying such a tag or holding a row of the property, kept to the snapshot's nodes, so `snapshotLimit` bounds it. The main process works them out after the search nodes and the filters, through the keeper's new `fieldsNow(ctx, def, holders)` (`formula-kept.ts`): `fieldNow` for each holder, their slots read together by `KeptFields.prefetchHolders` in one statement for each 256, keeping nothing, in 8 ms slices that a stop ends (`computedValues`). The write (`withComputed`) puts each in the node's `fields` after its own, `{ field: <definition id>, values: [the text Aleph shows at rest, or the error's token] }`; one still worked out, or empty, is left out. The values a node held before Set by became Formula are left out of the build (`filledFields` reads every definition but those set by a formula). The write request to the thread carries them (`SnapshotWorked`, the formulas' results with them), and the writer keeps the last run's, which a write before the next run's results (a flush at quit) writes again, as it does the results. `SNAPSHOT_VERSION` stays 1; `docs/formats/snapshot-and-captures.md` gains the paragraph. The plan's word, "from the field columns", is the slots' batch read: a column belongs to a list, and the snapshot's holders are no list. On the phone, `FieldsView` (`RowView.swift`) draws a value that is a formula node as `FormulaRest` draws its result, `formula.value` in figures of one width, or its error's token in the danger ink; a property set by a formula arrives as text and draws as text. The choice is `FieldsView.shown`, which the test reads. The fixture (`packages/shared/fixtures/snapshot.json`, edited by hand as FX2's was, since writing it again would drop FX2's budget) gains Invoice 7 and Invoice 8 under the Budget, with a Total of `36` and `#REF!` and a Note that is a formula, `24` and `#DIV/0!`, and the total and note definitions. Tests: `snapshot-format.test.ts` gains 1 (a written snapshot over the invoice workspace: each holder's Total worked out, none for a node without it, the 99 Invoice 1 held before left out, which fails with the filter taken out, the Note's result, no problem), 5 in the file; `snapshot.test.ts`'s thread test writes what the keeper worked out through the thread and here, the same; `formula-fields.test.ts` gains `fieldsNow` (as `fieldNow` one by one, keeping nothing, in 1 statement where one by one takes 5). With the plan's guard (`formula-fields`, `formula-kept`, `formula-world`, `formula-candidates`, `connection-formula`, `search-runs`, `snapshot`, `snapshot-format`, `snapshot-reopen`, `views`: 10 files, 130 passed; `change-sets` and `statement-scans`: 2 files, 255 passed). The phone: `FormulaTests.swift` gains `aFormulaValueDrawsItsResultAndAComputedPropertyItsValue`, and its count of the fixture's formula nodes goes from 7 to 9; `xcodebuild … test` in the simulator: "✔ Test run with 64 tests in 0 suites passed". `formula-kept.ts` stands at 999 lines, under the limit of 1,000, with the keys built in `KeptFields.prefetchHolders` (`formula-fields.ts`).
- **Part 5, the checks.** A scratch build of part 4 (a worktree under `.claude/worktrees/`, since electron-builder refuses to pack from under `/private/tmp`, packaged to the scratchpad): the new spec in `e2e/formula-fields.spec.ts` (a list showing `36`, `40 · 20` and its tooltip, Sort and Group without total, a qty typed under Invoice 2 opened in the list turning its row to `50 · 20`) needed the list hoisted by a double click and View options opened by the page's button, as `pressed-buttons.spec.ts` opens them; with it, `views`, `formula-rows`, `formula-picker`, `formula-pointing`, `field-defaults`, `packaged-app`, `connections`, `view-options-in-line` and `view-panel-layout`: 10 specs, 93 passed. Codebase-Memory's `detect_changes` from the step's start named the test files the diff reaches, most through `search.ts`'s `placeInView`, which takes the context now: 53 files beyond the guard, 531 passed, 9 skipped (2 files that run only on request).
- **Not measured here.** No timing ran (step 11): what `computedFieldsOf`'s statement and the main process's slices cost at 100,000 blocks with a property set by a formula on many nodes is step 11's to measure.

**Try it** in your Aleph, once it is rebuilt on this step:
1. Make a property Price and a property Qty (Number) and a property Total, and set Total's Set by to Formula, its formula `[@Price]*[@Qty]`. Give #invoice the three, and make a node Invoices with two rows tagged #invoice: one with Price 12 and Qty 3, one with Price 10. *Expected:* each invoice's Total shows 36 and 0.
2. Open Invoices, open its View options by the button beside its title, and under Show turn on Total. *Expected:* each row shows its Total at its right: 36 and 0.
3. In the same panel, open Sort by and Group by. *Expected:* Total is in neither; Price and Qty are.
4. Give the second invoice a Qty of 4. *Expected:* its row on Invoices shows 40 without a reload.
5. Give the first invoice a property Note whose value is `=[@Price]*2`, and turn on Show › Note. *Expected:* its row shows `36 · 24`, and the tooltip `Total: 36 · Note: 24`.
6. With Claude connected to Aleph (Settings › Connections), ask it to read the first invoice. *Expected:* its properties list Total as `36` and Note as `24`. Ask it to set Total to 5. *Expected:* it says Total is set by a formula and can't be written, and nothing changes.
7. On the phone, once it holds this build and the snapshot is written again, open the first invoice. *Expected:* the Total line reads 36, and the Note line reads 24 in figures of one width.

### Step 11. The catalogue and the budgets
**Opus 5.5, medium.**

**Files:** [gestures.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/audit/gestures.spec.ts), after FX3's steps, and [budgets.json](/Users/migueltavares/Documents/claude/aleph/packages/desktop/audit/budgets.json).

**Set-up** runs through `aleph.invoke`:
- `create_property_definition` for Audit price and Audit qty (number), Audit note (free) and Audit total (number);
- `update_property_definition` with `{ setBy: 'formula' }`;
- `create_field_formula`;
- `apply_outline_edit` writing its text `=[@…Audit price]*[@…Audit qty]` with the links;
- `add_tag_property` for all four on `t.tag`;
- a row on the day made with `create_block` and `add_tag` `t.tag`, with values 12 and 3 through `add_property_value`;
- a row on the day made a formula by `apply_outline_edit` with `rowKind`, holding `=SUM([[t.tag]][[Audit total]])`.

**Gestures**, with no comma in any name:
1. "open a node with a property set by a formula" (`openUrl` to the row).
2. "type a digit in a value a property's formula reads".
3. "type = in an empty value" (the Audit note `+` row).
4. "type a formula in a value" (`[@Audit qty]*2`, 60 ms a key).
5. "edit a property's formula" (`+1` at the end of Audit total's formula, on the definition's page).
6. "a number a SUM over a tag's property reads typed".

**Checks:**
- Run the six steps on both workspaces as FX3's step 9 ran them.
- `pnpm test:budgets --read --set --only "<each name>"` writes their ceilings.
- `pnpm test:budgets --read --only "<each name>"` passes.
- The other entries stay as they are (#1491's reds aren't FX4's).

**As built (2026-12-10).** Built in parts, each a commit named FX4 step 11, part n. Part 2 stopped the step under section 5, with two lines of 2.20 missed by more than half; part 3 built both reads again and both lines are met; part 4 renamed a part of one statement the budgets' rule misread; part 5 is the catalogue and the budgets.

- **Part 1, a `]` typed before the property list answers** (step 9's gap). The store holds the `]` (`FormulaAssist.held`, the caret where it was typed) until the list answers for the name, then picks the property the name matches exactly, or puts the `]` in as typed. The next key, an input or the list closing puts it in as typed first, so typed order holds. An editor that lost the focus drops it: putting it in would take the focus back. `formula-assist.test.ts` gains 2 tests (35 in the file), both failing before.
- **Pointing at a tag, recorded for later** (step 9's other gap). A tag shows on a row as its chip (`.block-tag`), which pointing leaves ordinary (`ORDINARY` in `formula-pointing.ts`), and `formulaFits` reads a tag's node as a plain node, with no `tag` fit. Pointing at a tag means making its chip a target (its frame drawn from the pixels in both themes, an e2e spec) and giving `formulaFits` the tag fit the picker's tags use: more than a few lines. Left for later, for the main session to file.
- **Part 2, the reads steps 9 and 10 added, measured, as step 10 built them** (`formula-perf-fields.test.ts`'s second `describe`, over the same invoices; `countedAsync` in `test-support/counted.ts` counts the statements of an act that awaits). `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf-fields -t "reads of a property"`, under the measuring lock, at 100,000 invoices (300,000 blocks, under the snapshot's limit of 400,000), three runs:

| Line | Measured | Target | Held |
|---|---|---|---|
| `formula_fields`, THIS in a formula value | 28 statements in the first of five runs, 18 in the fastest; 0.19 ms (the slowest 2.6 ms) | 3 statements | 6 to 9.3, missed |
| `formula_fields`, a list's first 200 rows | 13 statements, 0.46 ms | 10 ms | met |
| `read_node` of an invoice (MCP) | 45 statements, 10.0 to 10.4 ms (the slowest of five 15.6 ms) | no target; the same statements at every size | 100,000 alone |
| The snapshot, the build's statement (`computedFieldsOf`, on the thread) | 1 statement, 47 to 50 ms for 100,000 holders | on the thread | |
| The snapshot, the main process's slices (`computedValues`) | 979 to 1,048 ms; the longest turn 16.8, 17.3 and 15.6 ms | 16 ms a turn | missed in two runs of three, by under a tenth |
| The snapshot, the write (`withComputed`) | 26 to 27 ms | | |
| The snapshot, a node added (the three together) | 10.5 to 11.2 µs | 3 µs | 3.5 to 3.7, missed |

  Where it goes, from a run counting the slices' statements: the slices run 391 statements, one a batch of 256 holders (`KeptFields.prefetchHolders`, the slots' read), 554 ms of the 979, about 1.4 ms a batch and 5.5 µs a node; evaluating `[@Price]*[@Qty]` for each holder takes the other 4.3 µs a node. A batch of 256 takes about 2.5 ms on average, so the turn over 16 ms is one batch far slower than the rest; which part of it was not measured. THIS's 18 statements in the fastest run are the node's own properties read whole (`getBlockProperties`, about 10 statements: its bindings, its hidden fields, its tags, its values), the definitions read by name, `set_by` read once for each property, and each property's value worked out by `fieldNow`, with its own reads; its time is 0.19 ms, well under a frame. Neither line was tried at 1,000,000: no snapshot is built past 400,000 blocks, and the stop came first.

- **Part 3, the two reads redesigned** (`0e252c0e`), at the launching session's word: each from the design a first build would choose.
  - **`formula_fields` for THIS takes three statements**, whatever the node has. One finds where the formula sits (`SOURCE` in `formula-field-candidates.ts`: the definition a formula row is under, or a value's first live holder and its property). One lists the node's properties in the order its Properties show them, each with its id, name and type (`OWN_DEFS`, one recursive statement: the node's tags in the order it got them, each tag's lineage with the farthest ancestor first, the nearest binding winning and the first tag winning, a hidden bound field with no stored row left out, then the stored rows no tag binds, a definition in the trash left out). One reads the slots of those the query keeps, with their definitions' states and those of the properties their formulas read (`KeptFields.prefetchSlots` in `formula-fields.ts`, through the keeper's `fieldsNow(ctx, holders, defs)`, keeping nothing). `getBlockProperties` is no longer read there. `formula-field-candidates.test.ts` gains 2 tests: the order held to `getBlockProperties`' on a node with two tags, a diamond in their lineage, a hidden field, a row no tag binds and a definition in the trash; and three statements with 4 properties and with 16.
  - **The snapshot's computed values come from the keeper's columns** (`formula-snapshot-reads.ts`, new, and `org-sync/snapshot-computed.ts`, written again). For each property set by a formula the keeper holds the lists of the tags that bind it, none of them below another that does (`BINDERS`), from one snapshot to the next (`KeptLists.held`, which `dropUnread` leaves alone), with the property's column worked out across each list by the machinery steps 5 and 7 built: the carriers and the stored columns read on the search thread past 5,000 rows, the column worked out in the keeper's 8 ms slices. A node's value is then read from the column by its block's rowid (`valuesAt`: the next row when the nodes come in the list's order, a search for any other), a number straight from the column's arrays. A change set stales the rows it names, as it does for every kept column, so the next snapshot works out those rows alone. A node no held list carries (a stored row of the property with no tag binding it) and a row stale at the read are worked out by themselves, 256 to a statement (`workAlone`). A run that names no property set by a formula, or a workspace past the snapshot's limit, lets the lists go.
  - **The values cross to the snapshot's thread as columns.** Step 10 sent a map from each node's id to its values. At 100,000 nodes its copy took one task of 40 to 50 ms on the main process (8 to 22 ms to build the message, 30 to 38 ms in `postMessage`), which part 2's lines did not time and which breaks "no task over 16 ms on the main process". The build now keeps each property's node ids and sends the main process their rowids alone (`computedAsks`), and the main process answers with a column a property, `{ def, rowids, texts }`: about 1 ms to post at 100,000 nodes. The write finds each value's node by its place in the build's list, or by its rowid when the column answers an older build (`withComputed`).
  - **A write with no time to wait** (a flush at quit, a write that comes after its run) reads the columns as they stand then (`ComputedReads.valuesNow`), with the rows the columns hold no value of worked out alone for a quarter second at most. Step 10 kept the last run's values for this; the columns are that store now. Before a first run a flush writes none, as before.
  - Tests: `formula-fields.test.ts` gains the describe "a property across the nodes that have it, as the snapshot reads it", 2 tests (the columns equal `fieldNow`'s values; the list held with no formula reading it; a digit typed in a value stales one row, worked out again in 3 statements; a node tagged joins; a read naming no property lets the lists go; `stop` gives null), and its `fieldsNow` test reads by holders and definitions. `snapshot-format.test.ts`'s computed describe is written again, 3 tests: a run's write, a flush before and after a first run, and the crossing through the snapshot's thread with a column that answers an older build. `snapshot.test.ts` loses the six lines that passed the map through the thread.
  - **Measured** with the same describe, which now times the first snapshot since launch and the snapshot after a digit typed in one invoice's Price, each with the values' message to the thread, and holds each to 3 µs a node and each turn to 16 ms (`ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf-fields -t "reads of a property"`, under the measuring lock, at 100,000 invoices, 300,000 blocks, the last three runs of part 3's code):

| Line | Measured | Target | Held |
|---|---|---|---|
| `formula_fields`, THIS in a formula value | 3 statements, 0.16 ms (the slowest of five 2.2 to 2.3 ms) | 3 statements | met |
| `formula_fields`, a list's first 200 rows | 12 statements, 0.47 to 0.48 ms | 10 ms | met |
| `read_node` of an invoice (MCP) | 45 statements, 10.2 to 10.4 ms; at 1,000,000 invoices 45 statements, 128 ms (the slowest of five 842 ms) | no target; the same statements at every size | 45 at both |
| The snapshot, the build's statement (`computedFieldsOf`, on the thread) | 1 statement, 54 to 55 ms for 100,000 holders | on the thread | |
| The first snapshot since launch, the thread's reads of the carriers and the two stored columns | 684 to 700 ms | on the thread | |
| The first snapshot, the main process's slices | 1,566 statements, 210 to 215 ms; the longest turn 8.4 to 8.9 ms | 16 ms a turn | met |
| The first snapshot, the values' message to the thread | 1.1 ms | 16 ms a turn | met |
| The first snapshot, the write (`withComputed`) | 14 to 17 ms | on the thread | |
| The first snapshot, a node added (the build, the slices, the message and the write together) | 2.82 to 2.85 µs | 3 µs | met, by a twentieth |
| The snapshot after a digit typed, the main process's slices | 3 statements, 40 to 42 ms; the longest turn 8.1 ms | 16 ms a turn | met |
| The snapshot after a digit typed, the message and the write | 1.1 ms and 11 to 13 ms | | |
| The snapshot after a digit typed, a node added | 1.07 to 1.08 µs | 3 µs | met |

  The first snapshot's margin is thin. Of the 19 runs since the columns, 18 read 2.79 to 2.95 µs and one 3.07 µs, whose write took 28.6 ms where the others take 11 to 17: the test made the thread's snapshot of 300,000 nodes on the main heap just before timing its write, and now collects first. Before the columns' reads waited a turn of the loop after a column lands (`ComputedReads.values`), three runs in eight had a turn of 15.6 to 16.2 ms; since, the longest of 11 runs is 10.2 ms. Where the first snapshot's 213 ms go: the column's rows worked out, 64 to a statement (`readRowHolders`, step 7's read), about 93 ms in the statements and 100 ms in evaluating `[@Price]*[@Qty]`; the reads of the column into texts, about 20 ms. The plain-column path 2.13 names (a formula over two stored columns of the same list worked out from the columns alone, about 0.3 µs a row) is not built: it would take the first snapshot well under 2 µs, and it is the next cut if the line is missed on another Mac.
  - **Step 7's lines, again.** Part 3 changed the keeper (`fieldNow`'s batch, the lists held, `dropUnread`), so the first describe ran again on the step's last code, once at each size, under the lock: every line met at 100,000 and at 1,000,000 as step 7 left them (a digit in a Price 1 statement, 0.12 and 0.15 ms; the same with the SUM kept 3 statements, 0.3 and 1.5 ms; a key in Total's formula 12.6 and 13.1 ms; the SUM made's longest hold 8.2 and 10.4 ms; a node tagged 0.44 and 4.0 ms; the heap 55.4 and 59.3 bytes a row).
  - **The million.** `ALEPH_PERF_FORMULA_READ_SIZES=100000,1000000` ran the reads at 1,000,000 invoices: THIS in 3 statements and 0.10 ms, a list's first 200 rows in 12 statements and 0.42 ms. The snapshot's lines cannot run there: 3,000,000 blocks are past the snapshot's limit of 400,000, and no snapshot is built.
  - **Taken defaults, 2026-12-10** (each the design a first build would choose; none changes what a person sees):
    - The snapshot's columns are kept from one snapshot to the next. 2.12 has the snapshot evaluate without keeping; a snapshot follows every save, so keeping lets the second and later ones work out the changed rows alone (1.07 µs a node against 2.83), at the columns' cost in memory (2.20's 68 bytes a row), held only while the workspace is under the snapshot's limit and has a property set by a formula on a tag.
    - The values cross to the thread as columns keyed by the blocks' rowids, and a flush reads the columns as they stand.
    - The describe times the first snapshot with the thread's reads apart, as the first describe times a column's landing, and the snapshot after a typed digit.
  - **Found, and left** (for the main session to file):
    - **The lineage views cost the square of the tags.** A statement that reads `tag_lineage` or `effective_tag_properties` (V27) takes 3.1 ms in a workspace with 100 live tags, 28 ms with 300 and 114 ms with 600, whatever it asks. The fixture has one tag, so no line here shows it. Every reader pays it: the slots' and the row holders' reads (`SLOT`, `SLOTS` and the `ROW_HOLDERS` statements, through `BINDING_TAGS`), `OWN_DEFS`, the snapshot's build, and outside formulas `kept-counts.ts`, `search.ts`, `tag-schema.ts`, `tag-fields.ts`, `typed-field-rows.ts` and `tagged-window.ts`. With 300 tags added to the perf fixture at 20,000 invoices, THIS took 35 ms for its 3 statements, `read_node` 347 statements, and the first snapshot's 316 statements 10.7 s, with turns of 35 ms; with none, 0.16 ms, 45 and 47 ms. A probe with the view's live tags marked `MATERIALIZED` gave the same rows in 0.16, 0.5 and 1.0 ms at 100, 300 and 600 tags: one migration that makes both views again. It changes the index's schema and every reader's plan, so it is its own item, ahead of FX4's ship.
      *Done with macedotavares/aleph-backlog#1526 (`42883467`, 2026-12-10):* migration v52 makes `tag_lineage` and `effective_tag_properties` tables under the same names, kept by triggers inside each write and filled by a load, so a read costs the rows it returns (0.001 to 0.009 ms at 100, 300 and 600 tags). With 300 tags beside #invoice at 100,000 invoices, THIS takes 3 statements and 0.19 ms, `read_node` 46 statements, and the first snapshot 1,566 statements in 190 ms with turns of 8.3 ms. The per-write costs are in `docs/efficiency-audit.md`, Formulas in properties (FX4).
    - `read_node` takes 128 ms at 1,000,000 invoices for the same 45 statements that take 10 ms at 100,000: one of its statements reads with the workspace's size. No target holds it.
- **Part 4, a name in the property picker's read** (`557a3e78`). The catalogue's first run of "type a formula in a value" counted 9 statements reading a large table whole, one for each key typed inside the brackets. `OWN_DEFS` named one of its parts `b`, the alias its first part gives `blocks`, and the rule resolves a plan's names through the statement's aliases (`db/whole-scans.ts`), so the plan's scan of that part read as a scan of `blocks`. The part is `binds` now; the plan read no large table whole before or after. The test that holds THIS to three statements asks each one's plan and holds it to the budgets' rule, and fails on the old name. `statement-scans.test.ts` does not run the property picker's reads or the snapshot's: it stands at 989 lines, and the case belongs there once it has room.
- **Part 5, the catalogue and the budgets.** The six steps joined `audit/gestures.spec.ts` after FX3's, with the set-up the plan lists, through the channels (`invokeIn`, new in `audit/harness.ts`, which the harness's own read of the semantic index's state now uses too). What differs from the list above:
  - The tag is the one on the most rows (`t.tag`), so each of its rows has the four properties and a value of Audit total: 426 nodes at the small size and 1,276 at the grown one, the new row with them. The sum on the day reads 834 and 1 684 once step 5 has added its `+1`.
  - Each step opens what it acts on, so one can run alone; "type a formula in a value" follows the `=` of the step before it. "a number a SUM over a tag's property reads typed" opens the day first, so the sum is worked out and kept, then types in the row's Audit price.
  - After the steps the tag loses the four properties, the two rows go to the trash and the four definitions are deleted, so the steps below find the tag as it was (`remove_tag_property`, `trash_blocks`, `delete_property_definition`).
  - The tray's button reads `+ Audit Note`: it shows a name with each word's capital (`formatPropertyName`).
  - In "type a formula in a value" the `]` typed after `Audit qty` picks the property, as part 1 made it: the file holds its link at both sizes.

  **What ran.** A scratch build of part 4 (`557a3e78`, a worktree under `.claude/worktrees/`, packaged to the scratchpad, the model set aside), under the measuring lock, the six steps alone on each of the two budget workspaces (`AUDIT_ONLY` naming the six, `AUDIT_PEER=0`, `AUDIT_INDEX_MINUTES=0`, about 9 minutes a size, 2026-12-10, 22:35 to 22:53), all six measured at both. The whole catalogue did not run on part 3's or part 4's code. The steps' results went into the last whole runs' (`audit/results/budget-small.json` and `budget-grown.json`, FX3's of 09:32 and 10:17 the same day), after FX3's steps, and `pnpm test:budgets --read --set --only <name>` wrote the eleven entries (the six and the five `, after`; the open writes nothing, so it has no wait after). No other entry moved: the file gains 116 lines and loses none. `pnpm test:budgets --read` then names none of the eleven; its 105 other lines are #1491's. The runner refuses `--only` without `--set`, so the check the plan names (`--read --only`) is `--read` read for these names.

| Gesture | Size | Calls | Trips | Statements | Files | Bytes | Renders | Answer, ms | Hold, ms |
|---|---|---|---|---|---|---|---|---|---|
| open a node with a property set by a formula | small | 64 | 29 | 354 | 0 | 0 | 1,150 | 24 | 14 |
| | grown | 64 | 29 | 354 | 0 | 0 | 1,150 | 32 | 14 |
| type a digit in a value a property's formula reads | small | 12 | 8 | 481 | 3 | 876 | 145 | 8 | 62 |
| | grown | 12 | 8 | 497 | 3 | 876 | 129 | 7 | 36 |
| type = in an empty value | small | 55 | 27 | 1,541 | 3 | 1,605 | 1,793 | 10 | 28 |
| | grown | 56 | 28 | 1,615 | 3 | 1,606 | 1,793 | 6 | 32 |
| type a formula in a value | small | 45 | 32 | 1,945 | 3 | 1,382 | 925 | 6 | 33 |
| | grown | 45 | 32 | 1,961 | 3 | 1,382 | 925 | 8 | 41 |
| edit a property's formula | small | 21 | 17 | 1,349 | 3 | 13,393 | 487 | 6 | 43 |
| | grown | 22 | 18 | 1,405 | 3 | 13,393 | 474 | 13 | 45 |
| a number a SUM over a tag's property reads typed | small | 12 | 8 | 470 | 3 | 1,181 | 145 | 13 | 35 |
| | grown | 12 | 8 | 486 | 3 | 1,181 | 145 | 9 | 37 |

  Each ceiling is the small size's count, as `--set` writes it. Every answer and every hold is under the 250 ms line; no statement reads a large table whole. The five waits after hold 0 calls, 0 statements (3 after "type = in an empty value") and nothing written. Two gestures take a ceiling of their own at the grown size, each apart from the small one's by more than the slack of 30 statements and by under the share that asks for a reason:
  - "type = in an empty value", 1,541 then 1,615: the search nodes on screen run again after the write (`execute_search_query`), reading `tag_properties` 14 times at the small size and 40 at the grown one, and `total_changes()` 19 and 43 times. None of it is the formula's.
  - "edit a property's formula", 1,349 then 1,405: the property's column is worked out again for every node that has it, in one statement up to 500 nodes and 64 nodes a statement past that (step 7's slices): 1 statement for the 426 nodes of the small size, 20 for the 1,276 of the grown one. The other 25 are the same search nodes' reads.
- **Pointing at a tag** stays recorded above and is not built.
- **Not gestures of their own**, for the main session to weigh: Set by turned to Formula in the settings (the set-up does it through the channels), a tag and its property picked in the picker (`SUM(` and a word, then `[`), and Show turned on for a property set by a formula. The plan's six leave them out; steps 8 to 10 built each.

### Step 12. Ship
**Sonnet, medium.** It follows FX3's step 10.

**Files:**
- [engine.md](/Users/migueltavares/Documents/claude/aleph/docs/engine.md), Formulas: properties, keys, cells, columns, tags, with their rules and tests.
- [spec.md](/Users/migueltavares/Documents/claude/aleph/docs/spec.md) 6.8: the heading says formulas in properties are built (FX4), and line 2082's "Not built" is updated.
- [roadmap.md](/Users/migueltavares/Documents/claude/aleph/docs/roadmap.md): FX4 marked shipped, with its write-up moved to the archive.
- The root `package.json` at 0.1.73 and the local tag `v0.1.73`.
- [copy-audit.md](/Users/migueltavares/Documents/claude/aleph/docs/copy-audit.md): a section for FX4.
- [voice-and-words.md](/Users/migueltavares/Documents/claude/aleph/docs/voice-and-words.md): the new words.
- [efficiency-audit.md](/Users/migueltavares/Documents/claude/aleph/docs/efficiency-audit.md): "Formulas in properties (FX4), measured", from steps 7 and 11.
- [design-system.md](/Users/migueltavares/Documents/claude/aleph/docs/design-system.md): D152.
- This plan's As built, and its "Left for later":
  - search, sort, group and filter by a computed property (Open question 1);
  - formula values in Date and Yes/No properties (Open question 2);
  - the per-binding formula;
  - every value of a Multi property;
  - releasing cells no window shows;
  - leaving rows under a definition out of search;
  - a faint value on property pills.
- The main session files each as an issue.

**The commit** says `Closes macedotavares/aleph-backlog#1499`.

**Checks:**
- A ux-writing pass over every new string.
- `pnpm check:ratchet` shows no rise.
- The main session asks the user, then runs the full unit suite.

**As built (2026-12-11)** (an Opus 5.5 executor). The docs in the list above are written: `docs/engine.md`'s "Formulas in properties" with its three rules, and its world's line on a property read; `docs/spec.md` §6.8's heading, "Properties" and "Not built", with §5's Set by paragraphs; `docs/copy-audit.md`'s section "Formulas in properties (FX4)" (FF1 to FF14) and F17 marked removed; `docs/voice-and-words.md`'s row "set by a formula"; `docs/efficiency-audit.md`'s "Formulas in properties (FX4), measured", from steps 7 and 11 and #1526; design-system D152; the roadmap's mark in the table, the queue line and phase 1's summary, with the stage's row and its Decide first note moved to the archive's write-up. The version is **0.1.73** with the local tag `v0.1.73`. The final `ux-writing` pass over the strings steps 1 and 8 to 10 wrote changed none; three differ from 2.19's drafts, as steps 1 and 10 say (`unknown-field`, `per-node` and the MCP's refusal).
- **The summary.** FX4 built, in twelve steps: the types, keys and words (1); the bare name in brackets, the evaluator's field reads and the caret in brackets (2); Set by · Formula on every type with its formula row, and the corpus's invoice (3); the keeper's cells and property reads (4); a property's column on a kept list, a tag's nodes as a list, and the thread's reads (5); the window's landing of a cell's key (6); the targets measured, met after three runs that rebuilt the cells, the columns and the lists, and a formula value's kind kept through a load (`LOAD_VERSION` 38) (7); Set by, the computed value and `=` in a value in the window (8); the property picker and tags in the picker (9); Show, the MCP, the snapshot and the phone (10); the reads steps 9 and 10 added, rebuilt and measured, and the catalogue's six gestures with their budgets (11); and this release (12). Every line of 2.20 is met at 100,000 and 1,000,000 blocks. The tags' lineage became tables on the way (#1526). No ceiling rose.
- **Left for later** (the main session files each):
  - search, sort, group and filter by a property set by a formula (Open question 1);
  - a formula value in a Date or Yes/No property (Open question 2);
  - a formula on one tag's binding of a property (2.1's seam, `columnFor`);
  - every value of a property with several values (a reference reads the first);
  - releasing the cells no window shows (section 5's known risk: about 440 bytes a cell, kept until a rebuild);
  - leaving rows under a definition out of search (2.16);
  - a faint value on property pills (2.15);
  - pointing at a tag, and `formulaFits`' tag fit (step 11);
  - Set by · Formula in the settings, a tag and its property picked in the picker, and Show turned on for a property set by a formula as gestures of their own in the catalogue (step 11);
  - `read_node` at a million invoices, 128 ms for the 45 statements that take 10 ms at 100,000 (step 11);
  - the first snapshot's thin margin, 2.8 to 2.95 µs a node against 3: a formula over two stored columns worked out from the columns alone (2.13's plain column) is the next cut (step 11);
  - `statement-scans.test.ts` running the property picker's and the snapshot's reads, once it has room (step 11, part 4);
  - two unit tests red before FX4 began, at FX3's ship commit already: `long-reload.test.ts`' "a try whose texts pass a million characters reads its files in one task and compares in the next" (its large-try log line counted 0 for 1), and `scripts/quality/depcruise-gate.test.ts`' "lists no more violations of a rule than the baseline counts" (`components-not-services` 81 listed against 80 in the baseline of 2026-12-09, a gate's file this stage leaves alone).
- **Fixed on the way, before this commit.**
  - *A quit's last snapshot waited on a turn of the loop* (`ff28d0d7`). Step 11's part 3 gave `ComputedReads.values` a turn of the loop after the columns land, and took it with nothing asked too, in every workspace with no property set by a formula. The unit tests that quit under fake timers, which hold `setImmediate`, waited forever: the three of macedotavares/aleph-backlog#1529 (`long-write`'s "a quit in the middle", `labels-catch-up`'s two) and three more (`labels-steps`' two, `long-reload`'s "a quit in the middle"). Bisected from FX3's ship to `0e252c0e`. With nothing asked the run answers in its turn; `snapshot-format.test.ts` gains the case, which fails with the turn put back.
  - *`file-nodes.test.ts`' upgrade case ran v52 twice* (`dec5c158`): it rewound `user_version` to 49 and opened the index again, and #1526's v52 can't make its tables over tables. The case runs v50 alone, as `db/kept-fills.test.ts` runs the other fills.
- **Release checks.**
  - *The full unit suite* (`pnpm test:guarded --full`, at `42883467`, under the measuring lock, 34 minutes): 473 files, 6,467 tests: 6,427 passed, 9 failed, 1 expected fail, 30 skipped. Seven of the nine were FX4's and #1526's, fixed in the two commits above and run again with the snapshot's, the keeper's and the quit tests' files: 10 files, 152 passed. The two left are older than FX4 (Left for later).
  - *The tag gestures' budgets after #1526*, on a scratch build of `dec5c158`: no count past its ceiling and no new line among `--read`'s failures, 93 where FX3's runs named 105 (`docs/efficiency-audit.md`, Formulas in properties (FX4)).
  - `e2e/packaged-app.spec.ts` against the stage's scratch build is the main session's, before it pushes the tag.

## 4. Verification

**Tests written with the change.** Each step names its own. These hold the whole item:
- `formula-fields.test.ts`'s walk against a fresh keeper;
- the corpus walks;
- `e2e/formula-fields.spec.ts`;
- the perf file;
- the catalogue's six gestures.

There is no bug, so no test needs to fail before the fix. The walk does fail with the `byHolder` lookup taken out: step 4 checks this once and says so in its As built.

**Commands, run the project's way** ([testing.md](/Users/migueltavares/Documents/claude/aleph/docs/testing.md)):

1. **Shared tests.** `cd packages/shared && pnpm exec vitest run src/formula`. Expect every file to pass, 547 tests plus the new ones.
2. **Desktop unit tests.** `cd packages/desktop && pnpm test:guarded electron/main/services/formula-fields.test.ts electron/main/services/formula-kept.test.ts electron/main/services/formula-world.test.ts electron/main/services/formula-candidates.test.ts electron/main/services/formula-field-candidates.test.ts electron/main/services/field-formula.test.ts electron/main/services/property-definitions.test.ts electron/main/change-sets.test.ts electron/main/org-sync/load-version.test.ts electron/main/org-sync/reload.test.ts src/lib/land-changes.test.ts src/lib/definition-rows.test.ts`. Expect all to pass.
3. **Perf, on the Mac under the measuring lock.** `ALEPH_PERF=1 pnpm exec vitest run --project main formula-perf`. Expect every line within 2.20, with FX2's and FX3's lines unchanged.
4. **E2E against a scratch build**, never `release/` while the user's Aleph runs:
   ```
   cd packages/desktop
   node_modules/.bin/electron-vite build && \
   node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) \
     --config.directories.output=$SCRATCH/release
   env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
     node_modules/.bin/playwright test e2e/formula-fields.spec.ts e2e/formula-rows.spec.ts e2e/formula-picker.spec.ts e2e/formula-pointing.spec.ts e2e/field-defaults.spec.ts e2e/packaged-app.spec.ts --workers=1
   ```
   Expect all to pass. Stop each test app by its pid.
5. **The phone.**
   ```
   xcodebuild -project packages/mobile/Aleph.xcodeproj -scheme Aleph \
     -destination 'platform=iOS Simulator,id=<udid>' -derivedDataPath $SCRATCH/dd \
     -parallel-testing-enabled NO test
   ```
   Expect "✔ Test run with N tests" to pass.
6. **Budgets.** `pnpm test:budgets --read --only "<each of the six>"`. Expect exit 0 for them. Do not run the whole `--read`, which is red on #1491's counts.
7. **Gates.** `pnpm check:ratchet` shows no number above its ceiling. `pnpm check:readmes`, knip, dependency-cruiser and jscpd run through the commit hook and must pass.
8. **The full unit suite**, `pnpm test:guarded --full`, runs once at the end, by the main session, after asking the user.

## 5. Risks and stop conditions

Stop and report to the main session when any of these happens:
- **A target of 2.20** is missed by more than half: more than 1.5 times its number.
- **A ceiling would rise:** a file size, a budget already set, or a gate's count. Split the file in the way 2.21 names. Any other rise is a stop.
- **Another reader of `formulas`** treats its entries as ids, besides `landFormulas` (step 4's check).
- **A trashed definition** is named in no field of the change set the keeper hears (step 4's walk shows it).
- **The corpus** moves an assertion that FX4's headings don't explain, or the digest moves on a load with no FX4 headings. Either means the loader changed and `LOAD_VERSION` would need a raise.
- **The `+` row**'s held `=` fails in both the plain path and the fallback of 2.7.
- **The thread's long-list read** can't carry the property columns without changing its message for every other list.
- **A design fork** this plan doesn't settle.

**Known risks, held by the steps:**
- Cells kept for windows aren't released before a rebuild, since `formula-values.ts` hears an id for the window's life. The cost grows with what the user scrolls past in one launch, about 500 bytes a cell. It is measured in step 7 and filed at ship.
- A column formula with positional words costs a statement a row the first time it is built. At 1,000,000 carriers that takes several seconds, with `…` showing meanwhile.

## 6. Open questions

Each has a default already taken. The plan builds the default.

**Q1. Search, sort, group and filter by a property set by a formula.**
- *What's decided:* whether a computed Total can be searched, sorted, grouped and filtered in FX4, or waits for a stage of its own.
- *What changes for you:* with the default, Total shows in a node's Properties and in Show on a list, but "Total is over 100" can't be asked for, and a list can't be sorted by Total.
- *Scenario:* a search for `#invoice` nodes with Total over 100.
- *Cost to build:* search would need each computed column worked out whole and kept current, inside the kept searches. Reading the columns costs about 1.4 µs a node a property, around 3 seconds on first use at a million nodes. It would touch `search.ts`, which is at its size ceiling. That is roughly a stage of its own (M).
- *From scratch:* a computed column is searchable, as in a spreadsheet. FX4's columns are the parts that stage would use, so the default leads toward it.
- *Default and reason:* later, as its own item. It keeps FX4 to its outcome, and the search work is its own size.

**Q2. A formula value in a Date or Yes/No property.**
- *What's decided:* whether `=TODAY()+7` can be typed into a Date value.
- *What changes for you:* with the default, a Date or Yes/No property can be set by a formula on the property, but a single value can't be a formula.
- *Cost to build:* those values have a picker and a switch, with no text row. A formula there would need a text mode in each.
- *Default and reason:* not in FX4. Set by · Formula already covers a computed date for every node.

## 7. Try it

In your Aleph, once the main session rebuilds it. Rewritten on 2026-12-11 (backlog #1556) and walked as written on a scratch build that day, from a file holding steps 1 and 2, the hand a Playwright script's: each step marked **Walked** ran end to end, with what the screen held. A step marked **Unwalked** names the test that holds it.

1. **Unwalked** (the walk began from a file holding it). In Properties, make Price, Quantity and Total (Number) and Note (Free).
2. **Unwalked**, as 1. In Tags, make `#invoice` and give it Price, Quantity, Total and Note. On Home, make Invoice 1 (Price 12, Quantity 3) and Invoice 2 (Price 10, Quantity 2), both tagged `#invoice`, and a row Totals.
3. **Walked.** In Properties, click Total's bullet to open its settings, and set Set by to Formula. *Expected:* the settings are Type and Set by alone, and a row with `=` appears under Set by, with the caret after it. Press Backspace. *Expected:* the `=` stays: the row is the property's formula whatever it holds.
4. **Walked.** Click Price's row in the Properties list. *Expected:* the formula reads `=[@Price]`, Price as a pill: each invoice's own price. Type `*@`. *Expected:* a list headed Properties holds Price and Quantity. Note isn't offered, since a Free property holds no number, and Total isn't, since its formula can't read itself. Type `qua` and press Enter. *Expected:* `=[@Price]*[@Quantity]`. Typing `[` there lists the properties too, Note among them. Press Esc.
5. **Walked.** On Home, click the bullets of Invoice 1 and Invoice 2. *Expected:* Total shows 36 and 20, read only; hovering it says "Set by a formula".
6. **Walked.** Change Invoice 1's Quantity to 4. *Expected:* its Total shows 48 at once.
7. **Walked.** Click at the end of Totals, press Enter, and type `=SUM(invo`. *Expected:* `#invoice` under Tags, with "2 nodes". Click it and type `[`. *Expected:* Price, Quantity, Total and Note under Properties. Type `Total`, press Enter, type `)` and press Esc. *Expected:* 68.
8. **Walked.** On Invoice 1, click "+ Note" and type `=[@Price`. *Expected:* the value becomes a formula, and the list holds Price with 12. Type `]*2` and press Esc. *Expected:* 24. **Unwalked:** in a Date property `=` types as a character (`e2e/formula-fields.spec.ts`, `= on an empty value makes it a formula…`).
9. **Walked.** In Properties, click at the end of Total's formula and type `+[@Total`. *Expected:* the list says No properties match “Total”. Type `]` and press Esc. *Expected:* Invoice 1's Total shows `#NAME?`, and hovering it says the name isn't linked to a property. Press Cmd+Z. *Expected:* 48 again.
10. **Walked.** On Invoice 1, click Total's bullet in its Properties. *Expected:* the same settings open there, with the formula. Click the formula, press → to its end, type `+` and click Invoice 1's Price value, 12. *Expected:* `+[@Price]` goes in, and Invoice 1's Total shows 60 and Invoice 2's 30: each reads its own price. Press Cmd+Z. *Expected:* 48.
11. **Walked.** In a new row under Totals type `=` and click Invoice 1's Price value, 12. *Expected:* a link to that value, showing 12: outside a property's own formula a click links the row as ever. In another row type `="Price"` and press Esc. *Expected:* Price, a property's name as text.
12. **Walked.** In Properties, rename Price to Unit price. *Expected:* Total's formula reads `=[@Unit price]*[@Quantity]`, Invoice 1's Total stays 48 and the sum 68.
13. **Walked.** Set Total's Set by to You, then to Formula again. *Expected:* the formula comes back as it was, and Invoice 1 shows 48.
14. **Unwalked** (`formula-fields.test.ts`, `reads empty on a node without the property, and #REF! when the definition is in the Trash…`). Put Total in the Trash. *Expected:* the sum shows `#REF!`. Press Cmd+Z. *Expected:* 68.
15. **Unwalked** (`e2e/formula-fields.spec.ts`, `Show on a list draws a computed value…`). On a node whose rows are the invoices, open its View options by the button beside its title, and under Show turn on Total. *Expected:* each row's Total beside it. Sort by and Group by don't offer Total.
16. **Unwalked** (`connection-formula.test.ts`, `set_property and clear_property refuse a property set by a formula…`). With Claude connected to Aleph (Settings › Connections), ask it to read Invoice 1, then to set its Total to 5. *Expected:* Total reads 48; the write is refused, saying Total is set by a formula, and nothing changes.
17. **Unwalked**: it waits for the phone. On the phone, once it holds this build and the snapshot is written again, open Invoice 1. *Expected:* Total reads 48 and Note 24.

## Relevant paths

- [programmability.md](/Users/migueltavares/Documents/claude/aleph/docs/plans/programmability.md), [fx3-picking-and-pointing.md](/Users/migueltavares/Documents/claude/aleph/docs/plans/fx3-picking-and-pointing.md), [fx2-formula-rows.md](/Users/migueltavares/Documents/claude/aleph/docs/plans/fx2-formula-rows.md)
- [formula-kept.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-kept.ts), [formula-evaluating.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-evaluating.ts), [formula-world.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-world.ts), [formula-columns.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/formula-columns.ts)
- [property-definitions.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/property-definitions.ts), [node-sources.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/node-sources.ts), [PropertySettingsRows.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PropertySettingsRows.tsx), [definition-rows.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/definition-rows.ts)
- [PropertyValueOutlineItem.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PropertyValueOutlineItem.tsx), [PropertyField.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PropertyField.tsx), [useRowEditor.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/outline-item/useRowEditor.tsx)
- [gestures.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/audit/gestures.spec.ts), [testing.md](/Users/migueltavares/Documents/claude/aleph/docs/testing.md)

The scratch bench folder `/tmp/fx4-bench` was removed. No project file was changed.