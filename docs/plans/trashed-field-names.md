# Plan: fields in the Trash (backlog #1374, #1375, #1376)

Written 2026-12-07 from an opus planner's read of main at 453bc41b. Probes ran in a scratch folder.
Model plan for the earlier item: `docs/plans/trashed-fields-keep-their-definition.md` (#1366).

## What the probes showed

| Item | Probe on main | Result |
|---|---|---|
| #1374 | Value in "Venue" A on row R; trash A; make a new "Venue" B; give B a value on R | `Another field on this block is called "Venue".` |
| #1374 | Then trash B and rename a live field R also holds to "Venue" | Raw `SqliteError: UNIQUE constraint failed: block_properties.block_id, block_properties.key` |
| #1375 | Trash "Venue", make a new "Venue", restore the first | Two live definitions named "Venue" |
| #1376 | View on R sorts and groups by Venue and shows [Venue, Seats]; trash Venue, save, load, restore | The files write only `:SHOW: field seats`. After the load the sort and group are gone, and Restore brings back neither |

`settleFieldSources` and `settleViews` (`org-sync/compact.ts`) drop the same references at every open that keeps the index, so the loss also happens on a plain relaunch. The device applier writes a field row with `INSERT OR REPLACE`: under today's `UNIQUE(block_id, key)` a live "Venue" arriving from another device deletes the trashed "Venue" row on that node, values included.

## The root and the design

A definition in the trash is still a definition, and two parts of the engine treat it as if it still owned its name: rows keep a copy of the name that the index makes unique per node, and the files name a field by a slug that resolves against live definitions only (EA4).

One principle fixes all three: **a field in the Trash is addressed by its id alone and holds no name while it is there.**

- #1376: views and hidden marks name it `prop@<id>` in the files. The load, the paste, the reload and the kept open keep it.
- #1374: a node holds at most one row per definition. Name uniqueness on a node counts live fields only.
- #1375: Restore takes back a free name.

The fully from-scratch design stores no name copy on a field row tied to a definition. It costs much more (18 files read `bp.key`). This design moves toward it: uniqueness is keyed on the definition, so dropping the copy later is a column change.

Rejected: rewriting trashed rows' key to `prop@<id>` on trash. The semantic index text, the References "via" labels and the snapshot read `bp.key` without filtering the trash, so the id would leak into them.

## Decisions

1. Views and hidden marks name a trashed definition `prop@<id>` in the files (the form `propertyDrawerKey` writes for an unslugifiable name).
2. Load, paste and reload resolve view and hidden keys with `fieldOfKey` (`services/drawer-fields.ts`, from #1366).
3. The kept open stops dropping trashed references in `settleFieldSources` and `settleViews`. It still drops references to definitions gone for good.
4. `namesTrashed` in `document/document.ts` goes; its caller uses `namesTrashedSchema`.
5. `definitionKeys` stays live-only.
6. Uniqueness moves to identity, migration v51: drop `uq_block_properties_block_key`; create `uq_block_properties_block_field ON block_properties(block_id, property_id) WHERE property_id IS NOT NULL` and `uq_block_properties_block_adhoc_key ON block_properties(block_id, key) WHERE property_id IS NULL`. Measured: 194 ms at 300,000 field rows, 2.3 s at 3,000,000, once.
7. "A node holds one live field of a name" is enforced in code at `ensureFieldRow`, both rename paths, and `fieldsOfGoneDefinitions` (a gone field's row joins the live field of its name on that node, values after the live field's own).
8. Rename refusal words: `Can’t rename this property to “${name}”. A node that holds it has another property called “${name}”.`
9. The load and the paste find a field's row by its definition (defined row by node and definition, loose row by node and key with no definition).
10. #1375: a restored field whose name a live field holds takes the first free `<name> 2`, `<name> 3`. Its holders' keys follow as a rename moves them. Saved searches keep naming the live field. A dedicated `freeRestoredFieldName`, since `updatePropertyDefinition`'s `rewriteSavedQueries` would hand the live field's searches to the restored one. Rests on the user's answer to Open question 1.
11. Commit order: #1376, then #1375, then #1374. `LOAD_VERSION` 34 to 35 in the first, 35 to 36 in the third.

## Commit 1: #1376, views and hidden marks keep a field in the Trash

Tests first, each failing before the code:
- `document/document.test.ts`, `SEED_STOPS`: delete the entries `['after fields holding values go to the Trash', 'both fields in the Trash']` and `['after a view set, its field renamed and made to collide', 'its group field trashed, a field shown']`, with their comments.
- `org-sync/properties-outline.test.ts`: a describe for a view and a hidden mark naming a field in the trash, modelled on #1366's describe in the same file. Create Venue (free) and Seats (number); give a row a Venue value; set its view (sort by Venue, group by Venue, show [Venue, Seats]); hide Venue on a second row; trash Venue; render both files. Expect `:SORT: field prop@<id> asc`, `:GROUP: field prop@<id>`, `:HIDDEN: prop@<id>`. Load into a fresh database and expect the same view and hidden marks. Restore and expect the view unchanged and Venue hidden on the second row.
- `e2e/trashed-field-names.spec.ts` (new), first test, modelled on `e2e/trashed-field-relaunch.spec.ts`: set a sort by status on a row, see the chip `status ↑`, trash status, wait for `:SORT: field prop@<id> asc` in the workspace text, relaunch (`lastOpen()` is `'kept'`), restore from the Trash view, the chip reads `status ↑` again.

Code:
- `org-sync/serialize-data.ts`: private `fieldKey(propertyId)` on `OrgWriter`: a live definition by `propertyDrawerKey`, `prop@<id>` when in `g.trashedDefIds`, null otherwise. Use it for `:HIDDEN:` and the view drawer callback.
- `org-sync/load.ts`: `fieldOfKey(lookups, key)` for the hidden key and `readDrawerView`.
- `services/paste-rows.ts`: the same for the paste's view and hidden keys.
- `org-sync/reload.ts`, `keysReadDifferently`: compare through `fieldOfKey`.
- `org-sync/compact.ts`: `settleFieldSources` deletes hidden marks whose definition is gone (not in `property_definitions`); `settleViews` treats a field as gone only when absent from `property_definitions`. Update the header comment.
- `document/document.ts`: call `namesTrashedSchema(this.db)`; delete `namesTrashed`.
- `services/drawer-fields.ts`: comment on `readFieldLookups` says a hidden mark and a view take a trashed definition by its id too.
- Corpus (`org-sync/corpus/workspace/library/2026-10.org`): add `:SORT: field prop@fb000000-0000-4000-a000-0000000000a1 asc` to the heading `01a1f600-0000-7a00-a000-000000000031` and `:HIDDEN: prop@fb000000-0000-4000-a000-0000000000a1` to `01a1f600-0000-7a00-a000-000000000011`, each after its `:CREATED:`.
- `org-sync/load-version.ts`: `LOAD_VERSION = 35`; run `load-version.test.ts`, which prints the record; put it in `RECORDED`; add the version note.

Docs: `docs/engine.md` (The trash, the #1366 paragraph and its test list; Views in the files) and the matching bullet in `docs/spec.md`.

Commit: `fix(fields): a view and a hidden mark keep a field in the Trash across a save and a load (backlog #1376)`, ending `Closes macedotavares/aleph-backlog#1376`.

## Commit 2: #1375, a restored field takes a free name

Waits on Open question 1. Tests: `services/trash.test.ts` (names read `['Venue', 'Venue 2']`, then `'Venue 3'`; a free name restores unchanged), a scenario in `test-support/scenarios.ts`, the second e2e test. Code: export `isFieldNameTaken` from `services/property-definitions.ts` and add `freeRestoredFieldName`; call it in `services/trash.ts` `restoreBlock` after the join check. Run `pnpm find-similar free name` first. Docs: engine.md and spec.md.

## Commit 3: #1374, a field in the Trash leaves its name free on its rows

Waits on Open question 1 (commit 2 lands first). Tests: `services/tag-fields.test.ts` (four cases: a new field takes a value on a row that held the trashed one; a rename onto the name works; the loose-field guard stays with the new rename words; delete for good joins), a scenario, the third e2e test. Code: migration `db/migrations/v51.ts` and its registration; `ensureFieldRow` checks loose rows and live definitions' rows, then a plain `INSERT`; `moveFieldValues` helper shared with `rebindKeysTo` in `services/adhoc-properties.ts`; `fieldsOfGoneDefinitions` joins; `assertNameFreeOnHolders` in `services/properties-anchor.ts`, called from `updatePropertyDefinition` and `block-edits.ts`; load and paste find rows by definition (`findField`, `findLoose`). Corpus gains a second Venue; `LOAD_VERSION = 36`. Docs: engine.md (The trash, Delete for good) and spec.md.

## Verification

Run through `pnpm test:guarded <files>` in `packages/desktop`, never the full suite. Groups: the org-sync and services files each step names; the kept-index, writer, change-set and save-job files; the document devices files; `pnpm typecheck` at the root; the new e2e spec against a scratch build (`E2E_APP`, `env -u ELECTRON_RUN_AS_NODE`). `services/trash-view.test.ts` "lists, restores and empties from the folder's trash file, in a fresh index" fails on main before this work (#1433); leave it.

## Stop conditions

An existing test fails beyond the expected changes (the `load-version` digest, the two `SEED_STOPS` removals, the known `trash-view` failure). A removed `SEED_STOPS` entry still fails. A kept-index case reports `rebuilt`. A gate refuses a commit in a way that needs a suppression, baseline or config edit. Any e2e positive control fails.

## Open questions

1. **#1375: what Restore does when a live field took the name meanwhile.** Today two fields called "Venue" appear. Options: it comes back as "Venue 2" (recommended: nothing lost, each field keeps its type and options, about 30 lines); it joins the live "Venue" as a tag does (one field, but two fields can differ in type and options, and a join module the size of `tag-join.ts` is needed); Restore is refused until the new field is renamed (Cmd+Z of the delete would also fail silently). A tag holds only its name, so joining tags loses nothing. Fields can disagree on type, so a join can change what values mean.
2. **#1376, does not block: while a field is in the Trash, should a list sorted or grouped by it keep that order?** Today in the session it does, and the chip still reads "Venue ↑". This plan keeps that and makes it hold after a relaunch. The alternative shows the user's own order until Restore. It can follow as its own item.

## Follow-ups to file

1. The Library's view names a field by its slug; a field in the Trash loses it at the next open.
2. A tag's task setting and Required key naming a field in the Trash are dropped at the next load.
3. Rows of a field deleted for good on nodes holding no live field of its name stay loose in the session; a load binds them to a live field of that name.
4. Renaming a property onto the name of a loose property one of its nodes holds is refused; a load would join them.
5. Two devices that each make a field of one name keep two live fields of one name.
