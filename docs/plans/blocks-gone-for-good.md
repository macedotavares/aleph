# What names a block gone for good, from the shared record to the index

Planned 2026-11-30 on Opus (high effort), on main at 24d92509, for backlog
01a21aa9 (critical: a reopen after a property is deleted for good) and
01a210b1-0c86 (ask first: a computer new to the workspace joins it).
Executor: opus/medium. Desktop only. No migration. No change to what a load
builds, so `LOAD_VERSION` stays as it is. No new string on screen, no new
state, no motion.

Examples are invented. The counts of the user's record were read from
backups of his `index.db` and `document.db`, without writing. Paths are
relative to the repo root.

The user's answer of 2026-11-30 fixes the order: the reading end first, then
the source. The reading end is two commits here (steps 1 and 2), for the
reason in decision 2.

## Read and measured (2026-11-30, on main at 24d92509)

These were checked with throwaway scripts and a scratch build in the planning
session's scratchpad. Nothing was written in the repo.

- **Item A reproduced end to end.** A scratch build ran this flow:
  `ONE_PROPERTY_ONE_TAG`, `notes` trashed, Trash › Delete for good, then
  `ws.reopen()`. The reopen timed out after 30 s waiting for the sidebar.
  `userdata/startup-error.log` says `SqliteError: FOREIGN KEY constraint
  failed at Applier.writeSettings`. The folder's `.aleph/document` existed
  before the reopen. The reopen wipes `userdata/workspaces`, `document.db`
  with it, so the open joins from the base and the logs. **A and B take the
  same path.**
- **Headless join, two devices plus a third that joins.** Four cases fail the
  join:
  - a plain field deleted for good: fails at `writeSettings`
    (`property_definitions`);
  - a tag deleted for good: fails at `writeSettings` (`tag_colors`,
    `tag_extends`);
  - a field a tag binds, with a row's value, deleted for good: fails at
    `writeFields`;
  - the same field held ad hoc on a row: fails at `writeFields`.

  A load of the saved files reads the holder's value as an ad hoc field:
  `key = 'rating'`, `property_id NULL`, `source 'adhoc'`. The writer's own
  index after Delete for good keeps `property_id = <gone id>` and leaves
  `foreign_key_check` non-empty (1 or 2 rows).
- **Another device's take, one pass.**
  - Delete for good of a plain field, of a bound field with a value, and of a
    tag: each lands today.
  - Three takes fail on main, found while planning:
    1. **A field's settings changed on one computer**
       (`updatePropertyDefinition(..., { multi: true })`) while the other's
       rows hold its value: FK failure at `Applier.writeSettings`. The
       delete-then-insert of the `property_definitions` row is refused by
       `block_properties.property_id` (no `ON DELETE` action).
    2. **The same change with no holder lands, but the delete cascades.** It
       takes the field's tag binding (`tag_properties`) away on the taking
       computer, and the translator then writes that loss back. **Both
       computers lose the binding.**
    3. **A field made on one computer with a row's value, taken in one
       take:** FK failure at `writeFields`. The holder's field row is written
       before the definition's settings row, which comes later in the same
       apply. Seen in 11 runs of 12. The one run that passed was not
       explained.
  - A crossing fails at `Applier.drop` in all three role pairs: one computer
    gives a row a value of a field while the other deletes the field for
    good.
- **Foreign keys on a fresh index.** These are the shared record's settings
  tables with foreign keys:
  - `property_definitions.id` → blocks: CASCADE
  - `tag_properties.property_id` → property_definitions: CASCADE
  - `tag_colors.tag_id`, `tag_tasks.tag_id`, `tag_clippings.tag_id`: CASCADE
  - `tag_extends.tag_id` and `.parent_id`: CASCADE
  - `tag_children.tag_id` and `.child_id`: CASCADE
  - `tag_field_settings.property_id` → property_definitions: CASCADE
  - `block_search_queries.block_id`, `block_trails.block_id`: CASCADE
  - `block_views.block_id`: CASCADE; `block_views.sort_property_id` and
    `.group_property_id`: SET NULL

  `trash`, `org_preamble`, `graph_node_positions`, `asset_widths` and
  `workspace_settings` have no foreign key. The applier also writes
  record-level rows with keys:
  - `block_hidden_fields.property_id`: CASCADE, unguarded today;
  - `block_properties.property_id`: NO ACTION, unguarded today;
  - `block_property_values.ref_block_id`: guarded since part 7;
  - `block_template_declines`: guarded.
- **Kept index against a rebuild,** with trash and Delete for good in one
  session. These differ on main today:
  - a field with a value, a binding, a hidden mark and a view:
    `property_definitions`, and the holder's `property_id`;
  - a tag with a colour and Extends: `tag_colors`, `tag_extends`;
  - the field a tag's checkbox maps onto: `property_definitions`, the holder,
    and `tag_tasks` (field, done and todo are all null in a rebuild);
  - a field's Options container: `tag_tasks.done_id` is null in a rebuild.

  Views and hidden marks already settle at the next open
  (`settleFieldSources`). A tag's `Fields` container can't be trashed on its
  own ("A tag's Fields go with the tag").
- **The user's record, read only, from backups of his `index.db` and
  `document.db`:**
  - 10 settings rows name a block his index doesn't hold: 3
    `property_definitions`, 4 `tag_colors`, 3 `block_search_queries`.
  - 5 records of blocks his index doesn't hold, none of them placed in any
    list: 3 empty search nodes (made 17, 23 and 25 Nov, with trash rows in
    the record) and 2 other rows.
  - His index has no foreign-key violations.
  - The item said five rows on 2026-11-25. There are ten now.
- **Baselines on main, all pass:**
  - `devices.test.ts` and `document.test.ts`: 94 tests, 37 s;
  - `kept-index`, `trash-view`, `org-writer`, `writer-role`,
    `statement-scans`, `value-parity`: 239 tests, 2 min 8 s;
  - `fields-owed`, `graph-kept`, `tag-deletion`, `role`;
  - `pnpm typecheck`: clean, 7 s.
- **One test already fails on main:** `org-sync/load-version.test.ts` asks
  for `LOAD_VERSION` 34 (`digest: '4284698f2af1c000'`, version 33 recorded).
  Nothing in this plan touches the load. (The main session found the cause
  the same day: d476d866, E39, whose migration v47 adds `value_fields` and
  fills it itself; filed in the Inbox.)

## 1. Goal and non-goals

**Goal.**
- A computer opens the workspace whenever it reads the shared record (the
  Loro document every computer keeps in step) into an index built from the
  files: a computer joining, a reopen with the index wiped and the record
  kept, or a Rebuild Index or `LOAD_VERSION` raise on a computer that doesn't
  write the files. It skips each row naming a block or a field its index
  doesn't hold, as the foreign key's cascade would, and names the skipped
  rows in one log line.
- Another computer's take lands in four cases that fail or lose data today: a
  field's settings changed, a field made with a value, a value given as the
  field goes for good, and a definition dropped while rows hold its value. A
  field's tag bindings survive a change of its settings.
- Delete for good leaves the index as a load of the files builds it, for a
  field definition, a tag and an Options container. The shared record follows
  through the translator. A row's value of a deleted field stays, as an ad
  hoc field of the same name.
- The user's own record loses its leftovers once: the 10 dead settings rows,
  the 5 records of blocks gone, and their trash rows.

**Non-goals.**
- Removing from the shared record, in the product, the dead rows a crossing
  can still leave. An example: a tag coloured on one computer while the other
  deletes it for good. The reader skips such rows. Filed as a follow-up.
- The cause of the 5 records of blocks gone in his record. Suspected: blocks
  the open drops (`compactUnwritten` at the open, a rebuild) go before the
  record's triggers are installed, so the record never hears of them. A
  computer joining would bring them back. Filed for the main session. This
  plan leaves it.
- `needsRebuild` and the open's rebuild decision: unchanged.
- The `load-version.test.ts` failure already on main: not this item's.
- The ad hoc text value with no node (`addPropertyValue(..., text, null)`),
  which a load gives a node of its own. Seen while probing; the tests here
  use values that name a node.

## 2. Decisions already made

1. **One plan, the reading end first, then the source.** This is the user's
   answer of 2026-11-30.
2. **Step 1, the definition's row written in place and first, comes before
   the guard as its own commit.** If the guard were built alone, it would
   read "a field naming a definition the index doesn't hold" for a field
   whose definition the same take is still to write. It would leave the value
   out, and the translator would write it out of the record on every
   computer.
3. **`property_definitions` is written in place (UPDATE), never deleted and
   inserted again.** It is the one settings table other tables point at, so a
   delete cascades bindings away and is refused while rows hold values.
4. **The guard is generic, read from `pragma_foreign_key_list` and cached per
   table.** A table that gains a foreign key is covered with no change here
   (the join-fk design, 1d48897b).
5. **The reader skips and never writes the skipped rows out of the record.**
   The record keeps no record of an empty year, month or day the files leave
   out, so a row naming a block the index lacks doesn't prove the block is
   gone. A view on an empty day is a real case. Writing such rows out from a
   joining computer would delete them on every computer.
6. **A field whose definition is gone reads as the index holds it.** The
   holder's ad hoc rows that the record doesn't name stay, values and all,
   and the gone field is left out. A load of the files made those rows (the
   files write such a field as a heading with its name). On a take, the
   deleting computer's own ad hoc row keeps the value through a crossing.
7. **Before a definition's row or block leaves the index, its holders' fields
   turn ad hoc** (`fieldsOfGoneDefinitions`). That is what a load of the
   files reads, and the delete is no longer refused. The same function serves
   the applier and Delete for good.
8. **Delete for good settles explicitly what the cascade would, inside
   `compactUnwritten`'s transaction, foreign keys still off.** The foreign
   keys stay off so a value keeps the id a stub is rebuilt from (pass 5).
   Turning them on would set the value's reference to null.
9. **`tag_tasks` follows the writer.** A gone field clears field, done and
   todo. A gone option clears its own column. This is what
   `serialize-data.ts` writes and a load reads back.
10. **Views are settled by `settleViews` within the delete, and only when a
    definition went.** The record then hears it in the session. The next open
    settles it anyway, but before the record's triggers are installed.
11. **A test holds every foreign key to a block or a field against what Delete
    for good settles** (`GONE_KEYS`). This item happened because a table's key
    was left out silently.
12. **His record is cleaned by a one-off script, run by the main session
    after a dry run on copies.** It is not committed and is not product code
    (his rule on dev-stage files). Records made after step 3 gain no new
    leftovers from Delete for good, and the reader skips what a crossing
    leaves.
13. **No `LOAD_VERSION` raise.** No step changes `load.ts` or what a load
    builds from a given file.
14. **No gesture joins `audit/gestures.spec.ts`.** No new gesture exists.
    Delete for good and takes are not in the catalogue. The guard's added
    reads are primary-key lookups, a few per row, held by the landing's
    statement ceiling in `devices.test.ts`.
15. **No e2e for two computers.** No spec runs two (the reason is in
    `delete-for-good-held.spec.ts`). `devices.test.ts` holds those cases. The
    reopen is e2e.
16. **The engine description goes in `docs/engine.md` (Devices in step, The
    trash). CLAUDE.md is unchanged.** Backlog item 01a22bdd-433c is moving the
    engine rules out of CLAUDE.md.

## 3. Ordered steps

Run every test from `packages/desktop` with `pnpm test:guarded <files>`,
never plain `pnpm test` (`docs/testing.md`). Each step writes its tests first
and runs them on the unchanged code to see them fail, then makes the change.
One commit per step. The main session commits this plan before step 1.

### Step 1: a field's definition written in place, before the fields that name it

**Files:** `packages/desktop/electron/main/document/applier.ts`,
`packages/desktop/electron/main/document/document.ts`,
`packages/desktop/electron/main/document/devices.test.ts`, `docs/engine.md`.

**Tests first, in `devices.test.ts`.** Import `createPropertyDefinition` and
`updatePropertyDefinition` from `../services/blocks.js`, and `SHARED` from
`writer-workspace.js`.

- In `describe('another device (EA13b)')`:
  - **"a field's settings changed on one computer keep the tags that bind it,
    on both".** On b: `createPropertyDefinition(b.ctx, 'rating', 'free',
    false)`, `addTagProperty(b.ctx, 'note', id)`, `settled(b)`,
    `exchange([a, b])`. Then `b.clock.now += 60_000`,
    `updatePropertyDefinition(b.ctx, id, { multi: true })`, `settled(b)`,
    `exchange([a, b])`. Expect `SELECT tag FROM tag_properties WHERE
    property_id = ?` to be `['note']` on both, `multi` 1 on a, and `same(a,
    b, ...)`. On main both lose the binding (measured).
  - **"a field's settings changed on one computer reach the other while a row
    holds its value".** `updatePropertyDefinition(b.ctx, STATUS, { multi:
    true })`. WRITE holds a status value in `SOURCE`. Then `settled(b)`,
    `exchange`. Expect STATUS `multi` 1 on a, WRITE's status value kept on
    both, and `same`. On main, `exchange` throws FOREIGN KEY at
    `writeSettings` (measured).
  - **"a field made on one computer with a row's value in it reaches the
    other in one take".** On b: create `rating`, then `addPropertyValue(b.ctx,
    { id: 'held', blockId: PERSON, propertyId: id }, 'A shared node',
    SHARED)`, `settled(b)`, `exchange`. Expect PERSON's `rating` value naming
    SHARED on a, and `same`. On main: FOREIGN KEY at `writeFields` (measured
    with a text value; the ref value takes the same insert).
- In `describe('a large take, imported in the jobs process and applied in
  ticks (EA15b part 8c)')`:
  - **"a field made on one computer with a row's value lands whatever the
    order of its parts".** The same writes made on a, then
    `takeThroughRecord(b, 1)`, `exchange([a, b])`, `same`. Expected to fail on
    main at `writeFields`. If it passes on main, keep it and say so in the
    commit message.

**Change in `applier.ts`:**
- Add `const DEFINITIONS = SETTINGS.filter(t => t.table ===
  'property_definitions')` beside the module's constants.
- In `write()`, right after `for (const [id, rec] of written)
  this.writeRow(id, rec, fill(id), tagName)` and before the loop that calls
  `writeTags`, `writeHidden`, `writeDeclined` and `writeFields`, insert `let
  settings = this.writeSettingsOf(DEFINITIONS, names, contentOf, now)`.
  Comment it: a row's field and hidden mark name their definition by a
  foreign key, so the definition goes first (2026-11-30).
- Change the trash line to `settings += this.writeSettingsOf(TRASH, ...)`.
- Change the last call to `SETTINGS.filter(t => t.table !== 'trash' &&
  t.table !== 'property_definitions')`.
- In `writeSettings()`, when `table.table === 'property_definitions'`, branch
  before the generic `DELETE`:
  - **The record holds no row for the owner:** `DELETE FROM
    property_definitions WHERE id = ?`, as today. Step 2 adds the holders'
    turn here.
  - **The record holds the row:** build `out` as the generic path does.
    - If `SELECT 1 FROM property_definitions WHERE id = ?` finds the row:
      `UPDATE property_definitions SET … WHERE id = ?` over every column of
      the table but `id` and `created_at`. Each column takes `out[c]` where
      present, and `updated_at` takes `now`. A nullable column the row leaves
      out is set to NULL. A NOT NULL column it leaves out is left as it
      stands. Read the columns once with `SELECT name, "notnull" FROM
      pragma_table_info('property_definitions')` and cache them on the
      applier.
    - Otherwise: `INSERT` as today.
  - Comment the branch: a delete of the row cascades to the tags that bind
    the field, its per-tag settings and the rows hiding it, and is refused
    while rows hold its value (2026-11-30).

**Change in `document.ts`, `applyPart()`:** after the existing value-node
loop (the one popping `holders`), add a loop over `[...names.records]`. For
each id, read `side.record(id)`. For each key of its `fields` that doesn't
start with `key:`, and each id in `own['hidden']` (an array of ids, when
present):
- if `t.records.has(k)` and `!names.records.has(k)`: add `k` to
  `names.records`;
- if `t.settings.get('property_definitions')?.has(k)`: add `k` to
  `names.settings`' `property_definitions` set, creating the set if missing.

Comment it as the value-node rule's twin: a field's definition the take has
still to write joins its holder's part. The removal from `t.settings` after
the apply already handles any table.

**`docs/engine.md`, Devices in step.** After the sentence "A value naming a
block the index holds no row of is left out of the index, and the translator
writes it out of the record.", add one paragraph:

> A field's definition is written before the fields and hidden marks that
> name it, in place: a delete and an insert of its row took the tags binding
> it away on both computers, and failed where a row held its value
> (2026-11-30). In a landing, a field's definition the take has still to
> write joins its holder's part, as a value's node does.

**Check:** `pnpm test:guarded electron/main/document/devices.test.ts
electron/main/document/document.test.ts electron/main/writer-role.test.ts
electron/main/document/role.test.ts` passes, the four new tests with them.
`pnpm typecheck` is clean.

**Commit:** `fix(document): a field's definition is written in place, before
the fields that name it`. The body names the three take faults it fixes and
that each test failed before.

### Step 2: the reader leaves out what names a block or a field the index doesn't hold

This fixes items A and B.

**Files:** `packages/desktop/electron/main/services/tag-fields.ts`,
`packages/desktop/electron/main/document/applier.ts`,
`packages/desktop/electron/main/document/devices.test.ts`,
`packages/desktop/e2e/delete-for-good-reopen.spec.ts` (new),
`packages/desktop/e2e/delete-for-good-held.spec.ts`, `docs/engine.md`.

**Tests first, in `devices.test.ts`, `describe('a computer new to the
workspace (EA13c, §8)')`.** Start from join-fk's test: `git show 1d48897b --
packages/desktop/electron/main/document/devices.test.ts`. Import
`setTagColor` from `../services/tag-colors.js`, `NOTE_TAG` from
`writer-workspace.js`, and `type State` from `./test-support.js`.

Add a helper `asBeforeTheFix(d: Device, sql: Array<[string, ...unknown[]]>)`.
It runs `d.ctx.db.pragma('foreign_keys = OFF')`, each statement,
`pragma('foreign_keys = ON')`, then `settled(d)`. With it, each test puts back
what the old Delete for good left, so it still holds after step 3.

- **"joins a document that keeps the rows of a field and a tag deleted for
  good, and leaves them out of its index".**
  - Do as join-fk's test does.
  - After `deleteForGood`, call `asBeforeTheFix` with: `INSERT OR IGNORE INTO
    property_definitions (id, type, multi, created_at, updated_at) VALUES (?,
    'free', 0, ?, ?)` for `rating`; `INSERT OR IGNORE INTO tag_colors (tag_id,
    color) VALUES (?, 'red')`; and `INSERT OR IGNORE INTO tag_extends (tag_id,
    parent_id, position) VALUES (?, ?, 0)` for `NOTE_TAG`, `TASK`.
  - Keep join-fk's expectations, the record unchanged among them.
  - Add `const warn = vi.spyOn(console, 'warn')` and expect one call whose
    text holds `left out`, `property_definitions` and `tag_colors`.
  - Fails on main (measured).
- **"joins a document whose rows still hold a value and a hidden mark of a
  field deleted for good, as a load of the files reads them".**
  - On a: `rating`, `addTagProperty(a.ctx, 'task', rating)`, a value on WRITE
    naming SHARED, an ad hoc value on PERSON naming SHARED, `addTag(a.ctx,
    PROJECT, 'task')`, `hideBlockField(a.ctx, PROJECT, rating)`, `settled`.
    Then trash, `settled`, `deleteForGood`, `settled`.
  - `asBeforeTheFix`: the definition's row as above; `UPDATE block_properties
    SET property_id = ?, source = 'tag' WHERE block_id = ? AND key =
    'rating'` for WRITE; the same with `'adhoc'` for PERSON; `INSERT OR
    IGNORE INTO block_hidden_fields (block_id, property_id, created_at)
    VALUES (?, ?, ?)` for PROJECT.
  - Join c as in the first test.
  - Expect: `joined` is `'whole'`; `foreign_key_check` is `[]`; WRITE and
    PERSON each hold one `block_properties` row with `key 'rating'`,
    `property_id NULL` and `source 'adhoc'`, whose value names SHARED;
    PROJECT hides nothing; no `property_definitions` row for `rating`.
  - Fails on main at `writeFields` (measured).

**More tests first, in `describe('the crossings (EA13b, §5)')`:**
- **"a value given on one computer as the other deletes its field for good:
  both keep it, as a field of its own (writer roles %s)".** Run it with
  `it.each` over `[true, true]`, `[true, false]` and `[false, true]`.
  - On b: `rating`, `settled`, `exchange`.
  - On a: `a.clock.now += 60_000`, `addPropertyValue(a.ctx, { id: 'held',
    blockId: PERSON, propertyId: rating }, 'A shared node', SHARED)`,
    `settled(a)`.
  - On b: trash, `settled`, `deleteForGood`, `settled`.
  - Then `exchange([a, b])` and `same`. On both: PERSON's `rating` is ad hoc
    (`property_id NULL`) with the value naming SHARED; `foreign_key_check` is
    `[]`; `documentState(d.doc.store).settings['property_definitions']?.[rating]`
    is undefined.
  - Fails on main at `Applier.drop` (measured, all three).

**E2E first.** New file `packages/desktop/e2e/delete-for-good-reopen.spec.ts`.
Copy `trash()` and `deleteTheEntryForGood()` from
`delete-for-good-held.spec.ts`. Use `launchWith`, `gotoSection`,
`workspaceText`, `ONE_PROPERTY_ONE_TAG` and `IDS`.
- **"a plain property deleted for good, then a reopen from the files with the
  shared record kept".**
  - Trash `IDS.NOTES` and poll until the files hold no `:ID: ${IDS.NOTES}`.
  - `deleteTheEntryForGood(page)`.
  - `page = await ws.reopen()`.
  - `gotoSection(page, 'Properties')`. Expect the `status` row present and
    the `notes` row count 0, located as `field-defaults.spec.ts` does:
    `.outline-item-row` filtered by `.block-editor-input` with `hasText:
    /^notes$/`.
  - Expect `ws.lastOpen()` to be `'rebuilt'`.
- **"a property a tag binds, with a row's value, deleted for good, then a
  reopen".**
  - Trash `IDS.STATUS`, delete it for good, reopen.
  - The row "Write the thing" still shows `in progress` in its fields. Check
    it as `filmShows` in `delete-for-good-held.spec.ts` checks a value: expand
    the row by its bullet, then `.property-field-values` with `hasText: /^in
    progress$/`.
  - The folder still holds the value's node: `workspaceText(ws.dir)` contains
    `:ID: aa000000-0000-4000-a000-000100000009`.
- **In `delete-for-good-held.spec.ts`, the first test:**
  - Delete the parenthetical comment that says a reopen fails.
  - After its relaunch check, add `page = await ws.reopen()`, `await
    filmShows(page, 'Doing')` and `expect(org(ws)).toContain(`:ID:
    ${DOING}`)`.

On main, each fails at `ws.reopen()`: 30 s for the sidebar, then
`startup-error.log` with the FK (measured for the first).

**Change in `services/tag-fields.ts`:** export `fieldsOfGoneDefinitions(db:
Database, ids: readonly string[]): void`.
- Return when `ids` is empty.
- Otherwise run `UPDATE block_properties SET property_id = NULL, source =
  'adhoc' WHERE property_id IN (SELECT value FROM json_each(?))` with
  `JSON.stringify(ids)`, through `statement(db, …)`.
- Doc comment: the fields that held a definition now gone, as a load of the
  files reads them. Each is a field of its own on its row, by the name it had
  (the key a rename keeps), with its values. The files write it as a heading
  with that name and no link.

**Changes in `applier.ts`:**
- **Foreign keys.** Add join-fk's `ForeignKey` interface and
  `foreignKeys()`, cached in a `Map<string, ForeignKey[]>` field on the
  applier.
- **The log line.** Add a field `private left: string[] = []`, emptied at the
  start of `write()`. At the end of `write()`, before `return`, if it isn't
  empty:

  ```ts
  console.warn(`[document] ${this.left.length} rows name a block or a field the index doesn't hold, left out of it (${this.left.slice(0, 5).join(', ')})`)
  ```
- **`writeSettings`.** Inside the row loop, after `out` is built and before
  the `NOT_KEPT` line, add join-fk's check. For each foreign key whose target
  is set and not held: a SET NULL key sets `out[column] = null`; any other
  key pushes `${table.table} ${row.key}` to `this.left` and skips the row
  (`continue each`, with the loop labelled `each`). In step 1's
  `property_definitions` branch, the same check comes before the UPDATE or
  INSERT. In that branch's delete case (the record holds no row, the index
  does), call `fieldsOfGoneDefinitions(db, [owner])` before the `DELETE`.
- **`writeFields`.**
  - Prepare `defined = statement(db, 'SELECT 1 FROM property_definitions
    WHERE id = ?', { pluck: true })`.
  - After the early `same` return, compute `gone`: the record's field keys
    that don't start with `key:` and that `defined` doesn't find.
  - When `gone` isn't empty, compute `keep`: the ids of the block's rows with
    `property_id IS NULL AND source != 'trashed'` whose `key:${key}` the
    record doesn't name.
  - Exclude `keep` from the `refs` query, the values `DELETE` and the rows
    `DELETE`: `AND bp.id NOT IN (SELECT value FROM json_each(?))`, `AND
    property_id NOT IN (SELECT value FROM json_each(?))` and `AND id NOT IN
    (SELECT value FROM json_each(?))`, with `JSON.stringify(keep)` (`'[]'`
    when empty).
  - In the write loop, skip a field in `gone` and push `field ${id} ${field}`
    to `this.left`.
  - Comment it: a field whose definition went for good reads as the index
    holds it. A load of the files made it a field of its own, and the record
    follows when the holder is next written (2026-11-30).
- **`writeHidden`.** Filter `fields` to those `defined` finds, pushing
  `hidden ${id} ${f}` for the others. Compare `had` with the filtered list.
- **`drop`.** Before its deletes: if `SELECT 1 FROM property_definitions
  WHERE id = ?` finds `id`, call `fieldsOfGoneDefinitions(db, [id])`.

**`docs/engine.md`, Devices in step.** After step 1's paragraph, add:

> What the record names that the index doesn't hold is left out of it, as
> the foreign key's cascade would leave it, and named in one log line
> (`Applier.writeSettings`, `writeFields`, `writeHidden`): a settings row
> naming a block or a field gone, a field or a hidden mark naming a
> definition gone; a key that sets null on delete is set null. A field whose
> definition is gone keeps the row a load of the files made of it, a field of
> its own by the same name. Before a definition leaves the index, the fields
> that hold it become fields of their own (`fieldsOfGoneDefinitions`), as a
> load reads them. The record is left as it is: it keeps no record of a year,
> month or day the files leave out, so a row naming a block the index lacks
> is no proof the block is gone (2026-11-30).

**Check:**
- `pnpm test:guarded electron/main/document/devices.test.ts
  electron/main/document/document.test.ts electron/main/writer-role.test.ts
  electron/main/document/role.test.ts
  electron/main/services/tag-fields.test.ts` passes.
- `pnpm typecheck` is clean.
- The three e2e tests pass on a scratch build (Verification, item 5).

**Commit:** `fix(document): a computer reading the shared record leaves out
what names a block or a field gone`. Name both backlog items in the body.

### Step 3: Delete for good settles what a load of the files would

**Files:** `packages/desktop/electron/main/org-sync/compact.ts`,
`packages/desktop/electron/main/services/trash-view.test.ts`,
`packages/desktop/electron/main/org-sync/kept-index.test.ts`,
`packages/desktop/test-support/writer-workspace.ts`,
`packages/desktop/electron/main/document/devices.test.ts`, `docs/engine.md`.

**Tests first, in `kept-index.test.ts`.** In each case, the trash and the
Delete for good are one act, one session. A trash alone ends with a rebuild
at the next open, which hides the difference.
- **"after a field a tag binds, a row holds, another hides and a view sorts
  and groups by, deleted for good".**
  - First act: `rating`, `addTagProperty(ctx, 'task', rating)`,
    `addPropertyValue(ctx, { id: 'held', blockId: WRITE, propertyId: rating
    }, 'Ana', PERSON)`, `addTag(ctx, PROJECT, 'task')`, `hideBlockField(ctx,
    PROJECT, rating)`, `setBlockView(ctx, HOME, { sort: { by: 'field',
    propertyId: rating, desc: false }, groupPropertyId: rating, hideDone:
    false, showFields: null, showPath: false })`. Add the fields `BlockView`
    needs (check `shared/src/types/view.ts`).
  - Second act: `trashBlock(ctx, rating)` then `deleteForGood(ctx, [rating])`.
  - Expect path `'kept'`, `expectSame`, and `kept.properties` to contain
    `${WRITE} rating - adhoc`.
- **"after a tag with a colour that extends another, deleted for good".**
  - `sessionOf(SOURCE.replace(h(2, 'Properties', PROPS_ID), h(3, 'idea',
    IDEA, ':COLOR: red\n:EXTENDS: task\n') + h(2, 'Properties', PROPS_ID)),
    ctx => { trashBlock(ctx, IDEA); deleteForGood(ctx, [IDEA]) })`.
  - `IDEA = 'fa000000-0000-4000-a000-000000000009'`. `PROPS_ID` is the
    Properties heading's id in that `SOURCE`,
    `'00000000-0000-0000-0000-000000000005'`.
  - Expect kept and the same.
- **"after the field a tag's checkbox maps onto, deleted for good".**
  `session(ctx => { trashBlock(ctx, STATUS); deleteForGood(ctx, [STATUS])
  })`. Expect kept and the same. `kept.settings` holds the task's `tag_tasks`
  row with `field_id`, `done_id` and `todo_id` null.
- **"after a field's Options deleted for good, the option a row names
  staying".** `session(ctx => { trashBlock(ctx, OPTIONS); deleteForGood(ctx,
  [OPTIONS]) })`, with `OPTIONS = 'fe000000-0000-4000-a000-000000000002'`.
  Expect kept and the same.

All four differ on main (measured on a copy of this harness).

**Tests first, in `trash-view.test.ts`:**
- **"Delete for good of a field and a tag leaves no row naming either".** In
  the file's workspace: a field with a binding, a value naming a node, a
  hidden mark and a view sort; a tag with a colour and Extends. Trash both,
  delete both for good, then expect `db.pragma('foreign_key_check')` to be
  `[]`. Main leaves 1 to 2 rows (measured).
- **"every foreign key to a block or a field is one Delete for good
  settles".**
  - For every table in `sqlite_master`, list `pragma_foreign_key_list` rows
    whose `table` is `blocks` or `property_definitions`, as
    `${table}.${from}`.
  - Expect the sorted list to equal `[...GONE_KEYS,
    ...KEPT_FOR_STUBS].sort()`.
  - Fails on main: the export doesn't exist.

**Tests first, in `writer-workspace.ts` `SCENARIOS`.** Import
`deleteForGood`, `setTagColor` and `setTagTask`.
- In the scenario that ends `trashBlock(ctx, DIRECTOR)` then `check('its
  group field trashed, a field shown')`, add `deleteForGood(ctx, [DIRECTOR])`
  and `check('its group field deleted for good')` before `setBlockView(ctx,
  HOME, null)`.
- Add a scenario, **"after a tag with a colour, and the field its checkbox
  maps onto, deleted for good"**:
  1. `setTagTask(ctx, TASK, { mode: 'on', fieldId: STATUS, doneId: DONE,
     todoId: TODO })`, then `check('mapped')`.
  2. `setTagColor(ctx, NOTE_TAG, 'red')`, `trashBlock(ctx, NOTE_TAG)`,
     `deleteForGood(ctx, [NOTE_TAG])`, then `check('the tag deleted for
     good')`.
  3. `trashBlock(ctx, STATUS)`, `deleteForGood(ctx, [STATUS])`, then
     `check('its checkbox field deleted for good')`.

`document.test.ts` (the record against a seed of the saved files) and
`org-writer.test.ts` run these. `document.test.ts` is expected to fail on
main. If it passes, the commit says so: the kept-index and trash-view tests
are then the failing ones.

**Tests first, in `devices.test.ts`, `describe('another device (EA13b)')`:**
- **"a field and a tag deleted for good on one computer leave no row of
  either on either".**
  - On b: `rating` bound to `task` with WRITE's value naming SHARED, and
    `setTagColor(b.ctx, NOTE_TAG, 'red')`. `settled`, `exchange`.
  - On b: trash both, `settled`, `deleteForGood` both, `settled`. Then
    `exchange`.
  - Expect `same`; `foreign_key_check` `[]` on both; neither record holds
    `property_definitions` for `rating` or `tag_colors` for `NOTE_TAG`;
    WRITE's `rating` ad hoc with its value on both.
  - Fails after step 2: b's index keeps both rows.

**Change in `compact.ts`:**
- Import `fieldsOfGoneDefinitions` from `../services/tag-fields.js`.
- Export two lists:

  ```ts
  export const GONE_KEYS = [
    'block_hidden_fields.block_id', 'block_hidden_fields.property_id',
    'block_properties.block_id', 'block_properties.property_id',
    'block_property_values.property_id',
    'block_search_queries.block_id',
    'block_tags.block_id',
    'block_template_declines.block_id', 'block_template_declines.source_id',
    'block_trails.block_id',
    'block_views.block_id', 'block_views.group_property_id', 'block_views.sort_property_id',
    'placements.block_id', 'placements.parent_id',
    'property_definitions.id',
    'tag_children.child_id', 'tag_children.tag_id',
    'tag_clippings.tag_id',
    'tag_colors.tag_id',
    'tag_extends.parent_id', 'tag_extends.tag_id',
    'tag_field_settings.property_id',
    'tag_properties.property_id',
    'tag_tasks.tag_id',
  ] as const
  ```

  The test is the arbiter. Add an entry it names, after settling that key
  below. `block_property_values.property_id` points at `block_properties`;
  the test's filter keeps only keys to `blocks` and `property_definitions`,
  so drop it from the list if the test says so.

  ```ts
  /** A value keeps the id of the block it names while the block goes: pass 5 makes it a stub again. */
  export const KEPT_FOR_STUBS = ['block_property_values.ref_block_id'] as const
  ```
- In `compactUnwritten`, inside the transaction, after the line computing
  `trashedSet` and before the `for (const sql of [...])` list:
  - `const definitions = db.prepare(`SELECT id FROM property_definitions
    WHERE id ${IN}`).pluck().all() as string[]`
  - `fieldsOfGoneDefinitions(db, definitions)`
- Extend the list:
  - change the hidden-fields line to `DELETE FROM block_hidden_fields WHERE
    block_id ${IN} OR property_id ${IN}`;
  - add, before `DELETE FROM blocks`:
    - `DELETE FROM tag_properties WHERE property_id ${IN}`
    - `DELETE FROM tag_field_settings WHERE property_id ${IN}`
    - `UPDATE block_views SET sort_property_id = NULL WHERE sort_property_id ${IN}`
    - `UPDATE block_views SET group_property_id = NULL WHERE group_property_id ${IN}`
    - `UPDATE tag_tasks SET field_id = NULL, done_id = NULL, todo_id = NULL WHERE field_id ${IN}`
    - `UPDATE tag_tasks SET done_id = NULL WHERE done_id ${IN}`
    - `UPDATE tag_tasks SET todo_id = NULL WHERE todo_id ${IN}`
    - `DELETE FROM tag_colors WHERE tag_id ${IN}`
    - `DELETE FROM tag_extends WHERE tag_id ${IN} OR parent_id ${IN}`
    - `DELETE FROM tag_tasks WHERE tag_id ${IN}`
    - `DELETE FROM tag_clippings WHERE tag_id ${IN}`
    - `DELETE FROM tag_children WHERE tag_id ${IN} OR child_id ${IN}`
    - `DELETE FROM property_definitions WHERE id ${IN}`
- After the list, `if (definitions.length > 0) settleViews(db)`.
- Extend the file's header comment: Delete for good settles what a cascade
  would (the foreign keys are off for the stubs), and a definition's holders
  read as a load reads them. Every key to a block or a field is in
  `GONE_KEYS` or `KEPT_FOR_STUBS`, held by `trash-view.test.ts`.

**`docs/engine.md`, The trash.** Add:

> Delete for good (`compactUnwritten`) leaves what a load of the files
> builds: what a field, a tag or an option gone held goes with it (its
> definition's row, its bindings, per-tag settings and hidden marks; a tag's
> colour, Extends, task, clippings and child tag), a view's sort or group on a
> field gone goes, a tag's checkbox mapped onto a field gone keeps no field,
> done or todo, and a row's value of a field gone stays as a field of its own
> by the same name. Its writes reach the record through the triggers, as any
> write's. Every foreign key to a block or a field is in `GONE_KEYS` or
> `KEPT_FOR_STUBS` (`trash-view.test.ts`): a new one joins them (2026-11-30).

**Check:** `pnpm test:guarded electron/main/org-sync/kept-index.test.ts
electron/main/services/trash-view.test.ts
electron/main/org-sync/org-writer.test.ts
electron/main/document/document.test.ts
electron/main/document/devices.test.ts electron/main/writer-role.test.ts
electron/main/statement-scans.test.ts
electron/main/services/value-parity.test.ts
electron/main/services/fields-owed.test.ts
electron/main/services/graph-kept.test.ts
electron/main/services/tag-deletion.test.ts
electron/main/services/tag-fields.test.ts` passes. `pnpm typecheck` is clean.

**Commit:** `fix(trash): Delete for good leaves what a load of the files
builds for a field, a tag or an option`.

### Step 4: his record cleaned once (main session; no commit)

**The executor writes a script and runs a dry run on copies, then reports the
script's path and the output.**

1. **The script** is `clean-document.ts`, in the executor's scratchpad. It is
   run with `node_modules/.bin/tsx <script> <appDataDir> <folder>` from
   `packages/desktop`, importing repo modules by absolute path, as the
   planning probes did.
   1. Open `openDatabase(appDataDir)`. If `foreign_key_check` isn't empty,
      print it and stop with exit 1.
   2. Read `timeZone` from `<folder>/.aleph/settings.json`, falling back to
      `hostTimeZone()`.
   3. `doc = new WorkspaceDocument(db, { dir: appDataDir, folder, zone,
      writes: () => true })`, then `doc.open()`.
   4. If `doc.pendingTake()` or `doc.backlog() > 0`, print why and exit 1
      without `close()`.
   5. Capture `before = documentState(doc.store)` (from
      `document/test-support.ts`).
   6. Walk every bucket (`doc.store.stored()`, `doc.store.load(b)`, freed
      after):
      - for each settings table with foreign keys, a row whose target the
        index doesn't hold: name `s:<table>` with its owner, or `tagName`
        with the tag's name for `tag_properties`;
      - a `trash` row whose block the index doesn't hold: name `s:trash`;
      - a record whose block the index doesn't hold, or whose field or
        hidden mark names a definition the index doesn't hold: name `block`;
      - a list entry naming a block the index doesn't hold: name `list` with
        the parent.
   7. Put the names into `(doc as unknown as { queue: Map<string,
      Set<string>> }).queue`, then `doc.settle()`, `doc.saved()`.
   8. Print the names by kind and `differences(before,
      documentState(doc.store))`.
   9. `doc.close()`, `db.close()`.
2. **The dry run.**
   - `sqlite3 "<appData>/index.db" ".backup '<scratch>/ad/index.db'"`, and
     the same for `document.db`. The app data folder is `~/Library/Application
     Support/Aleph/workspaces/9841541b0dedf272/`.
   - Copy the workspace's `.aleph/` into `<scratch>/ws/.aleph/`
     (`evalspace/.aleph/` in iCloud Drive).
   - Run the script on `<scratch>/ad` and `<scratch>/ws`.
   - Expected: about 10 dead settings rows (3 `property_definitions`, 4
     `tag_colors`, 3 `block_search_queries`), 5 records, their trash rows, and
     nothing else in `differences`.

**The main session:** with his word, quit his Aleph, run the dry run again on
fresh copies, then run the script on the real paths. Relaunch, and read the
join's log line on a copy to see `0 rows … left out`.

### Step 5: main session

- After step 3's commit, tick 01a21aa9 and 01a210b1-0c86 with `Status:` rows
  and the commits of steps 1 to 3.
- File as findings:
  - the three take faults (fixed by steps 1 and 2; ticked with those
    commits);
  - what the open drops never reaching the record (open);
  - `load-version.test.ts` failing on main (open);
  - the dead rows a crossing can leave in the record (low).
- Once step 2 is on main: `git worktree remove --force
  .claude/worktrees/join-fk` and `git branch -D join-fk`.
- Rebuild and relaunch his Aleph (`docs/testing.md`).

## 4. Verification

From `packages/desktop`:

1. `pnpm typecheck`: exit 0, about 7 s.
2. `pnpm test:guarded electron/main/document/devices.test.ts
   electron/main/document/document.test.ts electron/main/writer-role.test.ts
   electron/main/document/role.test.ts`: all pass. Today 94 tests in the
   first two, about 40 s, plus about 12 new.
3. `pnpm test:guarded electron/main/org-sync/kept-index.test.ts
   electron/main/services/trash-view.test.ts
   electron/main/org-sync/org-writer.test.ts
   electron/main/statement-scans.test.ts
   electron/main/services/value-parity.test.ts
   electron/main/services/fields-owed.test.ts
   electron/main/services/graph-kept.test.ts
   electron/main/services/tag-deletion.test.ts
   electron/main/services/tag-fields.test.ts`: all pass, about 2 to 3 min.
   `statement-scans.test.ts`'s open cases unchanged: nothing new runs at an
   open with nothing logged.
4. `pnpm test:guarded electron/main/org-sync/load-version.test.ts`: fails
   exactly as on main before step 1, asking version 34 with `digest:
   '4284698f2af1c000'`. The digest unchanged proves the load unchanged. Don't
   raise `LOAD_VERSION`. (If the Inbox finding is fixed first, it passes
   instead, with its digest unchanged by these steps.)
5. **E2E on a scratch build, never `release/`:**

   ```
   node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
   ```

   Check that `app.asar` is about 116 MB or more (120 MB on 2026-11-30).
   Then:

   ```
   env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/delete-for-good-reopen.spec.ts e2e/delete-for-good-held.spec.ts e2e/trash-view.spec.ts --workers=1
   ```

   All pass, about 3 min with the build. Afterwards, check no process from
   `$SCRATCH/release` remains. Stop one by its pid.
6. **No full suite.** This is not a stage's end. Ask the user before any full
   run.

## 5. Risks and stop conditions

Stop and report in these cases:

- A test written "fails before" passes on unchanged code, unless the step
  says that is allowed.
- A kept-index or `document.test.ts` case differs in a table this plan
  doesn't settle. Report the difference and leave it unfixed.
- `fieldsOfGoneDefinitions` meets a holder with an ad hoc field of the same
  key (unique `block_id, key`). The UPDATE throws.
- The landing's statement ceiling (`UNIT_STATEMENTS`, 1,000) fails after step
  1 or 2.
- `statement-scans.test.ts` fails.
- `load-version.test.ts` reports another digest than `'4284698f2af1c000'`.
- `trashBlock` accepts a tag's Template container alone and Delete for good
  of it leaves a difference: add a kept-index case, and stop if it fails.
- In step 4, the dry run shows any change beyond the dead rows, records,
  trash rows and lists named, or the record's `backlog()` is above 0 after
  `open()`.
- The e2e reopen test fails after step 2 with another error in
  `startup-error.log`.

Known limits, accepted:
- A field whose definition another computer made and iCloud hasn't delivered
  yet is left out on the receiving computer (three computers or more), as a
  value naming a node is today.
- A holder whose record crosses a gone field and a removed ad hoc field in
  one take keeps the ad hoc field.

## 6. Open questions

None.
