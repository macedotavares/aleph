# A field whose definition is in the trash keeps its definition through a save and a load

Backlog #1366, planned 2026-12-05.

The plan changes no file. Every number below was measured on `main` at 47ffc770 on 2026-12-05. The probes were throwaway vitest files in `/private/tmp/claude-501/s/440919233738/scratchpad/probe1366/`, and the working tree is still clean.

## What happens today (probed)

The fault has two halves, one in the writer and one in the load.

- **Writer.** In `packages/desktop/electron/main/org-sync/serialize-data.ts`, `setDrawer` (around line 904) handles a field row whose definition is in the trash by writing the heading as `propertyDrawerKey(id, r.key, g.slugIndex)`. That slug index holds only live definitions.
- **Load.** In `packages/desktop/electron/main/services/drawer-fields.ts`, `readFieldLookups` reads only live definitions. `drawerFieldRow` then calls `resolveDrawerKey`, which finds nothing for that key. The row gets `property_id` null and keeps the key text as its name.

What a save and a load gave in the probe:

| Field in the trash | Heading written | After a load |
|---|---|---|
| "⭐" (a name with no slug) | `***** prop@01a2…` | a field of its own named `prop@01a2…`, shown on the row |
| "Mood" | `***** mood` | a field of its own named `mood` |
| "Mood", with a new live "Mood" made after it | `***** mood` | the trashed field's value lands in the **new** "Mood" field, and stays there after the first one is restored |

The third row is a data fault that goes beyond the issue's title.

In the session, `getBlockProperties` already hides a field whose definition is in the trash, and Restore brings it back. A relaunch breaks that: `namesTrashedSchema` (in `org-sync/compact.ts`) forces a rebuild, and the field comes back with a mangled name. The user's workspace holds 0 `prop@` headings today; I counted and read nothing else there.

## 1. Goal and non-goals

**Goal.** A field whose definition is in the trash stays that definition's field in three places: the session, the files and every load. While the definition is in the trash the field shows on no row, before and after a relaunch. Restore brings it back with its values. A live field of the same name never takes its values.

**Non-goals:**
- tags in the trash;
- hidden marks, views, bindings and Required keys that name a definition in the trash (EA4's rule stays for these);
- the refusal "Another field on this block is called …";
- two live fields with one name after a Restore.

The last two are follow-ups (section 6).

## 2. Decisions already made

1. **A field row stays bound to its definition in the trash, in the files and at load.** This is the from-scratch design: one state everywhere. The session already holds the field this way and hides it, so the load now builds the same thing and a relaunch changes nothing the user sees. It reverses EA4's "a field keyed by a trashed definition reads as ad hoc" for field rows only.
2. **The writer writes the heading of a field in the trash as the same link a live field gets, `[[id:<definition>][<r.key>]]`.** The link keeps the id. The row's key is the definition's name, because a rename moves every holder's key at once and a definition in the trash can't be renamed. So no save needs a new read.
3. **A key binds a definition in the trash by its id alone (`prop@<id>`, which a link or `:PROPERTY:` gives).** A slug, a hidden mark, a view, a binding and a Required key still resolve against live definitions only. An id names one definition. A slug can be shared by a live field of the same name, which is the fault in the table's third row.
4. **The heading's label never names a field (the issue's hint is dropped).** With decision 3, the label would matter only when no file holds the definition. In that case a name taken from the label would be written back as a plain title at the next save, which loses the id for a trash file that arrives later by sync. It could also collide on `UNIQUE(block_id, key)`: the load's `INSERT OR IGNORE` would then drop the second field's values. So an unresolved link keeps the key `prop@<id>`, as today.
5. **Keep `rebindKeysTo` (in `services/adhoc-properties.ts`) and update its comment.** Files written before this change name such fields by slug, and so can a key typed in Emacs. Restore must still take those rows back.
6. **Remove the `block_properties` clause from `namesTrashedSchema`.** A load now builds such a row, so it no longer forces a rebuild.
7. **Remove the `shown` block in `touchedFiles` (`org-sync/org-writer.ts`, around lines 1375–1386), in a commit of its own.** Moving a definition into or out of the trash now changes no holder's heading. A definition deleted for good reaches its holders through the row updates `fieldsOfGoneDefinitions` makes, which the writer's triggers already record.
8. **The paste follows the load.** `trashedFieldName` in `paste-rows.ts` goes, and a pasted `prop@<id>` for a definition in the trash binds it. By #1346's rule the paste reads keys through the load's reader. The helper only existed to match the old load.
9. **`LOAD_VERSION` goes from 33 to 34, and the corpus gains a field in the trash with one holder.** What a load builds from a given file changes, and the guard needs that shape in its corpus. The user's index rebuilds once behind the window. With 0 `prop@` headings, that rebuild rewrites none of his files.
10. **The reload compares the names of definitions in the trash too.** Another computer emptying the trash, or trashing a field, changes how an id key reads.
11. **No migration and no change to shared types.** The schema doesn't change, and `FieldLookups` lives only in the main process.
12. **Before dispatch, the briefing session saves this plan as `docs/plans/trashed-fields-keep-their-definition.md` and links it in the issue (`**Plan:**`).** If the session hasn't done so, the executor adds the file to step 1's commit.

## 3. Ordered steps

Run every command in `/Users/migueltavares/Documents/claude/aleph/packages/desktop` unless the step says otherwise. Paths below are relative to `packages/desktop/electron/main` unless written in full.

### Step 1 (one commit): write the tests first and watch them fail

**1a. A new shared scenario** in `/Users/migueltavares/Documents/claude/aleph/packages/desktop/test-support/scenarios.ts`.
- Add `addTagProperty` to the import from `'../electron/main/services/blocks.js'`.
- Add `import { setBlockView } from '../electron/main/services/views.js'`.
- Append this case as the last entry of `GAP_SCENARIOS`, after the case named "…the Graph’s places cleared (audit W26)":

```ts
  [
    'after fields holding values go to the Trash, a field is made again under one’s name, and that one comes back (backlog #1366)',
    (ctx, check) => {
      // A name with no slug, which the files once named `prop@<id>`; a name #task binds, which a list sorts by.
      const star = createPropertyDefinition(ctx, '⭐', 'free', false).id
      const venue = createPropertyDefinition(ctx, 'Venue', 'free', false).id
      addTagProperty(ctx, 'task', venue)
      addPropertyValue(ctx, { id: fieldRowId(STEP, star), blockId: STEP, propertyId: star }, 'five', null)
      addPropertyValue(ctx, { id: fieldRowId(WRITE, venue), blockId: WRITE, propertyId: venue }, 'Cinema Nova', null)
      addPropertyValue(ctx, { id: fieldRowId(PROJECT, venue), blockId: PROJECT, propertyId: venue }, 'Teatro Sul', null)
      setBlockView(ctx, HOME, { sort: { by: 'field', propertyId: venue, desc: false }, groupPropertyId: null, hideDone: false, showFields: [star], showPath: false })
      check('two fields holding values, a list sorted by one and showing the other')
      deletePropertyDefinition(ctx, star)
      trashBlock(ctx, venue)
      check('both fields in the Trash')
      const again = createPropertyDefinition(ctx, 'Venue', 'free', false).id
      addPropertyValue(ctx, { id: fieldRowId(PERSON, again), blockId: PERSON, propertyId: again }, 'Sala Norte', null)
      check('a field made again under the name of one in the Trash')
      trashBlock(ctx, again)
      restoreBlocks(ctx, [venue])
      check('the new one in the Trash, the first one back')
    },
  ],
```

**1b. A round-trip test.** Append a describe to `org-sync/properties-outline.test.ts`. Add these imports: `renderTrash` from `./trash-render.js`; `addPropertyValue` and `createPropertyDefinition` (beside `getBlockProperties`) from `../services/blocks.js`; `restoreBlock` and `trashBlock` from `../services/trash.js`; `fieldRowId` from `../services/tag-fields.js`.

```ts
describe('a field whose definition is in the trash (backlog #1366)', () => {
  // The writer named such a field by its drawer key and a load read it as a field of its own: `prop@<id>` for a
  // name with no slug, the slug for another, and a live field of the same slug took its values.
  const STAMP = '[2026-11-24 Tue 09:00]'
  const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
  const FIRST = '01a00000-0000-7000-8000-0000000000f1'
  const SECOND = '01a00000-0000-7000-8000-0000000000f2'
  const SOURCE =
    `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
    `*** A first row\n${drawer(FIRST)}*** A second row\n${drawer(SECOND)}** Library\n${drawer('00000000-0000-0000-0000-000000000002')}`
  const fieldsOf = (db: Database, row: string) =>
    db.prepare('SELECT key, property_id, source FROM block_properties WHERE block_id = ? ORDER BY key').raw().all(row)
  const shown = (db: Database, row: string) => getBlockProperties({ db, requestOrgSync: () => {} }, row).map((p) => [p.key, p.propertyId])

  it('loads from the saved files as the session holds it: its definition’s, on no row until it comes back', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-trashed-field-'))
    const zone = hostTimeZone()
    try {
      const db = openDatabase(join(root, 'session'))
      try {
        loadFiles(db, SOURCE, { zone, now: NOW })
        const ctx = { db, requestOrgSync: () => {} }
        const star = createPropertyDefinition(ctx, '⭐', 'free', false).id
        const venue = createPropertyDefinition(ctx, 'Venue', 'free', false).id
        addPropertyValue(ctx, { id: fieldRowId(FIRST, star), blockId: FIRST, propertyId: star }, 'five', null)
        addPropertyValue(ctx, { id: fieldRowId(FIRST, venue), blockId: FIRST, propertyId: venue }, 'Cinema Nova', null)
        trashBlock(ctx, star)
        trashBlock(ctx, venue)
        const again = createPropertyDefinition(ctx, 'Venue', 'free', false).id
        addPropertyValue(ctx, { id: fieldRowId(SECOND, again), blockId: SECOND, propertyId: again }, 'Teatro Sul', null)
        const { text, written } = renderWorkspace(db)
        const trash = renderTrash(db, written).text
        expect(text).toContain(`[[id:${star}][⭐]]`)
        expect(text).toContain(`[[id:${venue}][Venue]]`)
        const loaded = openDatabase(join(root, 'loaded'))
        try {
          loadFiles(loaded, text, { zone, trash, now: NOW })
          for (const row of [FIRST, SECOND]) expect(fieldsOf(loaded, row)).toEqual(fieldsOf(db, row))
          expect(fieldsOf(loaded, FIRST)).toEqual([['Venue', venue, 'adhoc'], ['⭐', star, 'adhoc']])
          expect(shown(loaded, FIRST)).toEqual([])
          expect(shown(loaded, SECOND)).toEqual([['Venue', again]])
          restoreBlock({ db: loaded, requestOrgSync: () => {} }, star)
          expect(shown(loaded, FIRST)).toEqual([['⭐', star]])
        } finally {
          loaded.close()
        }
      } finally {
        db.close()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
```

**Check (fails first).** Run `pnpm test:guarded electron/main/org-sync/properties-outline.test.ts electron/main/org-sync/kept-index.test.ts electron/main/org-sync/saved-files-load.test.ts` (about 1.5 min). Expect:
- the round trip to fail at `toContain('[[id:…][⭐]]')`. I ran a copy of this test from the scratchpad on main: the heading was `prop@…`, and without the text checks the load gave `prop@…`/null and the other Venue's id;
- the kept-index case "after the writer’s case after fields holding values go to the Trash…" to fail with path `rebuilt` where `kept` is expected;
- saved-files-load to fail at the check "a field made again under the name of one in the Trash".

### Step 1, continued: the fix

**1c.** In `services/drawer-fields.ts`:
- `FieldLookups` gains `/** The definitions in the trash, their names by id: a field's key names one by its id alone (`fieldOfKey`, backlog #1366). */ trashedDefNames: Map<string, string>`.
- `fieldLookups` takes `trashedDefNames` as a fourth parameter and returns it in the object.
- `readFieldLookups` reads it with one single-literal statement (the SQL lint rule refuses concatenation): `'SELECT pd.id AS id, b.content AS content FROM property_definitions pd CROSS JOIN blocks b ON b.id = pd.id WHERE pd.id IN (SELECT block_id FROM trash)'`, mapped to `[id, content]`. Its doc comment becomes: "A definition in the trash names a field by its id alone (`fieldOfKey`): its holders' headings link it and the trash file holds it (backlog #1366). A slug, a hidden mark, a view and a tag's binding resolve against the live definitions only (EA4)."
- Add:

```ts
/** The definition a field's key names: a live one by any of its keys, one in the trash by its id alone (backlog #1366). */
export function fieldOfKey(lookups: FieldLookups, key: string): string | null {
  const live = resolveDrawerKey(key, lookups.propDefIds, lookups.propSlugToIds)
  if (live !== null || !key.startsWith('prop@')) return live
  const id = key.slice('prop@'.length)
  return lookups.trashedDefNames.has(id) ? id : null
}
```

- In `drawerFieldRow`, use `const propertyId = fieldOfKey(lookups, key)` and `const name = propertyId === null ? key : (lookups.propDefNames.get(propertyId) ?? lookups.trashedDefNames.get(propertyId) ?? key)`.

**1d.** In `org-sync/serialize-data.ts`, `setDrawer` (lines 899–911):
- Delete `const name = …`.
- Replace the two `properties.push` lines with `if (r.propertyId !== null) properties.push({ property: r.propertyId, name: g.propDefNames.get(r.propertyId) ?? r.key, values })` and `else properties.push({ property: null, name: r.key, values })`.
- New comment: "A field naming a definition writes its link (`[[id:<definition>][name]]`, docs/plans/leaner-files.md): a live one's name from the definition, one in the trash by the row's own key, which is its name (a rename moves every holder's key at once). The trash file holds that definition, and a load binds the field to it again (backlog #1366). A null property_id is an ad-hoc key, written back verbatim as its title: no slug, no check."

**1e.** In `org-sync/compact.ts`, `namesTrashedSchema`:
- Delete the `block_properties` line, so the statement starts at `SELECT EXISTS (SELECT 1 FROM tag_properties …`.
- Doc comment: "Whether a row names a definition or a tag in the trash: a binding, a tag extending one or taking it for its children, a task setting mapped onto one. The writer leaves each out of both files, so a load reads it as gone, and the open rebuilds once (EA4). A field bound to a definition in the trash is a load's own: its heading links the definition and the trash file holds it (backlog #1366)."
- In the header comment (around lines 26–30), "one whose rows still name a definition or a tag in the trash" becomes "one whose bindings, Extends, child tags or task settings still name a definition or a tag in the trash".

**1f.** Comments only:
- `document/document.ts`, `namesTrashed`: drop "a field bound to one, " from its list.
- `open-workspace.ts`, around line 461: "A row naming a definition or a tag in the trash is one no load keeps" becomes "A binding, an Extends, a child tag or a task setting naming a definition or a tag in the trash is one no load keeps (`namesTrashedSchema`)".
- `services/adhoc-properties.ts`, `rebindKeysTo`: the second sentence becomes "a key typed outside Aleph, or written by its slug before backlog #1366, that a load read as ad hoc while it was in the trash."

**1g.** In `org-sync/reload.ts`:
- Import `fieldOfKey` beside `readFieldLookups`.
- Replace `sameFields` and `keysReadDifferently` with:

```ts
/** Whether two readings of the definitions name every key alike: the live ones, and those in the trash a field's id key names (backlog #1366). */
function sameFields(x: FieldLookups, y: FieldLookups): boolean {
  return sameNames(x.propDefNames, y.propDefNames) && sameNames(x.trashedDefNames, y.trashedDefNames)
}

/** Whether two maps of names by id hold the same pairs. */
function sameNames(x: ReadonlyMap<string, string>, y: ReadonlyMap<string, string>): boolean {
  if (x.size !== y.size) return false
  for (const [id, name] of x) if (y.get(id) !== name) return false
  return true
}

/** Whether a heading's drawer keys (its values, hidden fields and view) name other fields under `y`. */
function keysReadDifferently(h: OrgBlock, x: FieldLookups, y: FieldLookups): boolean {
  const named = (l: FieldLookups, id: string | null) => (id === null ? null : `${id} ${l.propDefNames.get(id) ?? l.trashedDefNames.get(id) ?? ''}`)
  // A value's key names a live definition, or one in the trash by its id (`fieldOfKey`); a hidden mark names a live one alone.
  if (h.properties.some(([k]) => named(x, fieldOfKey(x, k)) !== named(y, fieldOfKey(y, k)))) return true
  const live = (l: FieldLookups, key: string) => named(l, resolveDrawerKey(key, l.propDefIds, l.propSlugToIds))
  if (h.hiddenKeys.some(k => live(x, k) !== live(y, k))) return true
  if (h.viewSort === null && h.viewGroup === null && h.viewShow === null) return false
  const view = (l: FieldLookups) => JSON.stringify(readDrawerView(h, key => resolveDrawerKey(key, l.propDefIds, l.propSlugToIds)))
  return view(x) !== view(y)
}
```

**1h.** In `services/paste-rows.ts`:
- In `writeFields`, delete the comment line and `const named = …`, and call `drawerFieldRow(lookups, blockId, key, canonicalTags, values)`.
- Delete `trashedFieldName` and its doc comment.
- `Run.lookups` comment: "Drawer keys and the tag bindings, read once per paste through the loader's own reader: a definition in the trash names a field by its id alone, as a load reads it."

**1i.** In `services/paste-rows.test.ts`, "a pasted drawer":
- The expectation `['Mood', null]` becomes `['Mood', mood]`.
- Add to its comment: "Since backlog #1366 a key naming a definition in the trash by its id binds it, as a load does."

**1j. Corpus and load version.**
- Append to `org-sync/corpus/trash.org` (the file ends with a newline):

```
* Venue
:PROPERTIES:
:ID: fb000000-0000-4000-a000-0000000000a1
:CREATED: [2026-10-20 Tue 10:00]
:MULTI: false
:TRASHED: [2026-10-20 Tue 10:00]
:TRASHED_FROM: [[id:00000000-0000-0000-0000-000000000005][Properties]]
:END:
```

- In `org-sync/corpus/workspace/library/2026-10.org`, insert two lines between the `:END:` of `**** Cut [draft]` (line 96) and `*** mood` (line 97): `*** [[id:fb000000-0000-4000-a000-0000000000a1][Venue]]` and `**** Cinema Nova`. The id is used nowhere else.
- Set `LOAD_VERSION = 34` in `org-sync/load-version.ts`.
- Run `pnpm test:guarded electron/main/org-sync/load-version.test.ts`. It fails and prints `record { version: 34, digest: '…' }`. Set `RECORDED` to exactly that.
- Add a note after Version 33's: "Version 34 binds a field whose definition is in the trash to it, by the id its property heading links (backlog #1366), where 33 read it as a field of its own named by its key; the first screening's "Venue"."

**1k. Reload guards.** In `org-sync/reload-drawer-keys.test.ts`:
- Turn the body of `reloadedAfter` into `reloadedAfterTexts(change: (texts: WorkspaceTexts) => WorkspaceTexts, probe?: (kept: Database) => void)`, with `const after = change(before)`.
- `reloadedAfter(change, probe)` becomes `reloadedAfterTexts((texts) => ({ text: change(texts.text), trash: texts.trash }), probe)`.
- Add:

```ts
// A field's definition moved into or out of the trash outside Aleph (backlog #1366): a holder's property heading links
// it either way, and the field stays its definition's while the trash file holds it.
const VENUE = 'fb000000-0000-4000-a000-0000000000a1'

/** `texts` with the definition heading holding `id` moved from the org file into the trash file, as a trash on another computer writes it. */
function intoTrash(texts: WorkspaceTexts, id: string): WorkspaceTexts {
  const lines = texts.text.split('\n')
  const at = lines.indexOf(`:ID: ${id}`)
  let start = at
  while (!/^\*+ /u.test(lines[start]!)) start--
  let end = lines.indexOf(':END:', at) + 1
  while (end < lines.length && !/^\*+ /u.test(lines[end]!)) end++
  const heading = lines.slice(start, end)
  heading.splice(heading.indexOf(':END:'), 0, ':TRASHED: [2026-10-29 Thu 09:00]', ':TRASHED_FROM: [[id:00000000-0000-0000-0000-000000000005][Properties]]')
  heading[0] = heading[0]!.replace(/^\*+/u, '*')
  lines.splice(start, end - start)
  return { text: lines.join('\n'), trash: `${texts.trash.replace(/\n*$/u, '\n')}${heading.join('\n')}\n` }
}

describe('a field’s definition moved into or out of the trash outside Aleph, reloaded by heading, builds what a full load builds (backlog #1366)', () => {
  it('a definition put in the trash file, as a trash on another computer leaves it', () => {
    const { apart, changed } = reloadedAfterTexts((texts) => intoTrash(texts, RATING))
    expect(apart).toBe('')
    expect(changed, 'the edit changes what a load builds').not.toBe('')
  })
  it('a definition taken out of the trash file by hand, its holder still linking it', () => {
    const { apart, changed } = reloadedAfterTexts((texts) => ({
      text: texts.text,
      trash: texts.trash.split(/(?=^\* )/mu).filter((entry) => !entry.includes(`:ID: ${VENUE}\n`)).join(''),
    }))
    expect(apart).toBe('')
    expect(changed, 'the edit changes what a load builds').not.toBe('')
  })
})
```

Both cases passed on main in the scratchpad, with RATING standing in for VENUE. They guard decision 10.

**1l. E2E spec**, new file `/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/trashed-field-relaunch.spec.ts`. It follows `delete-for-good-reopen.spec.ts` and `index-outlives-launch.spec.ts`:

```ts
// A field in the Trash across a relaunch (backlog #1366): the kept index stands, and the field stays off the row that
// holds its value until Restore brings it back with the value. Until then the relaunch rebuilt the index and the row
// showed the field again, keyed by its slug.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, IDS, launchWith, ONE_PROPERTY_ONE_TAG, workspaceText } from './workspace.js'

/** The row the fixture gives a `status` value. */
const WRITE = 'aa000000-0000-4000-a000-000100000001'

async function trash(page: Page, blockId: string): Promise<void> {
  await page.evaluate(
    (target) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<void> } }).aleph.invoke('trash_block', { blockId: target }),
    blockId,
  )
}

/** The row's own page, where its fields show. */
async function openWrite(page: Page): Promise<void> {
  await gotoSection(page, 'Library')
  const row = page.locator(`.outline-item-row[data-row-block-id="${WRITE}"]`).first()
  await expect(row).toBeVisible()
  await row.locator('.outline-item-bullet').first().click()
  await expect(page.locator('.block-editor-input', { hasText: /^Write the thing$/ }).first()).toBeVisible()
}

const inProgress = (page: Page) => page.locator('.property-field-values', { hasText: /^in progress$/ })

test('a field in the Trash stays off its row across a relaunch, and Restore brings it back with its value', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    await trash(ws.page, IDS.STATUS)
    await expect.poll(() => workspaceText(ws.dir)).not.toContain(`:ID: ${IDS.STATUS}`)
    const page = await ws.relaunch()
    await openWrite(page)
    expect(ws.lastOpen()).toBe('kept')
    await expect(inProgress(page)).toHaveCount(0)
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    await entry.getByRole('button', { name: 'Restore' }).click()
    await expect(page.locator('.trash-empty')).toBeVisible()
    await openWrite(page)
    await expect(inProgress(page)).toHaveCount(1)
  } finally {
    await ws.close()
  }
})
```

Use `trash_block` here. The Properties page's delete (`deletePropertyDefinition`) leaves the tag binding in the index, which still triggers one rebuild by design.

**1m. Docs.**
- `/Users/migueltavares/Documents/claude/aleph/docs/engine.md`, "The trash": add a paragraph after the "Delete for good" paragraph (the one ending "(2026-11-30)."):

  "A field whose definition is in the trash stays that definition's field: in the session, in the files and after a load (backlog #1366, 2026-12-05). Its holders' property headings link the definition, labelled with the field's name, as a live one's do (`setDrawer`, the row's own key giving the name); the trash file holds the definition, and a load binds the heading's key to it (`fieldOfKey`, `services/drawer-fields.ts`). A key names a definition in the trash by its id alone; a slug, a hidden mark, a view and a tag's binding name live definitions only. The field shows on no row while its definition is in the trash (`getBlockProperties`) and comes back with its values on Restore, before a relaunch and after one. Until then the writer named such a field by its drawer key and a load read it as a field of its own: `prop@<id>` for a name with no slug, the slug for another, and a live field of the same slug took its values. A heading whose link names a definition neither file holds (the trash file missing at a rebuild, a definition taken out by hand) stays a field of its own keyed `prop@<id>`, which keeps the id for a trash file that arrives later. `test-support/scenarios.ts`'s case for #1366, `properties-outline.test.ts`'s field in the trash and `reload-drawer-keys.test.ts`'s two moves hold it."
- Same file, around line 512: replace the sentence "A definition into or out of the trash changes its holders' headings at once (`touchedFiles`): one the file leaves out is named by its key alone." with "A definition into or out of the trash leaves its holders' headings as they were: a heading links a definition in the trash as it links a live one (backlog #1366)."
- Same file, around lines 891–895: replace the paste sentences from "A pasted drawer's keys resolve…" to "…named after that definition." with "A pasted drawer's keys resolve through the load's own reader (`readFieldLookups`, `services/drawer-fields.ts`, backlog #1346), as a load reads them: a live definition by any of its keys, one in the trash by its id alone (`fieldOfKey`, #1366)."
- `/Users/migueltavares/Documents/claude/aleph/docs/spec.md`, lines 2531–2536: replace the bullet with "- A field whose definition is in the trash stays its definition's: it shows on no row, after a relaunch too, and comes back with its values when the definition is restored. A definition or a tag in the trash that a tag's binding, Extends, child tag or task setting names is a reference no load keeps: the load leaves it out, and an open whose index still holds such a reference rebuilds, once. Restoring a field brings back its declaration and its bindings."

**Check for step 1.** Run all of section 4's commands A–F. Commit with:

`fix(fields): a field whose definition is in the trash stays its definition's across a save and a load (backlog #1366)`

The body says: what the probe showed (the three rows of the table above); that this reverses EA4's ad-hoc reading for field rows only; that `LOAD_VERSION` is now 34; that the paste's `trashedFieldName` is gone; and which tests hold it. End with the attribution line. Use no `ratchet:` prefix and no `--no-verify`.

### Step 2 (one commit): a trashed field renders none of its holders

**2a.** In `org-sync/org-writer.ts`, `touchedFiles`:
- Delete the `const shown = moved.filter(…)` block and its loop (around lines 1375–1386).
- In the comment above (around lines 1351–1356), replace "One into or out of the trash changes its holders' headings at once: a definition the file leaves out is named by its key alone." with "One into or out of the trash leaves its holders' headings as they were (backlog #1366); one gone for good reaches them through its rows (`fieldsOfGoneDefinitions`)."

**2b.** In `docs/engine.md`, append to step 1's sentence around line 512: ", and the save renders none of them".

**Check.** Run command C. The new scenario's org-writer case holds every save to a full render, and kept-index's "deleted for good" case holds a gone definition's holders. Commit with:

`refactor(save): a field into or out of the trash renders none of its holders (backlog #1366)`

The last line before the attribution is `Closes macedotavares/aleph-backlog#1366`.

## 4. Verification

These follow `docs/testing.md`. Run desktop unit tests only through the guard, never as the full suite. Times are the baselines measured on main.

| | Command | Baseline on main | After the change |
|---|---|---|---|
| A | `pnpm test:guarded electron/main/org-sync/properties-outline.test.ts electron/main/services/paste-rows.test.ts electron/main/org-sync/reload-drawer-keys.test.ts electron/main/org-sync/load-version.test.ts electron/main/org-sync/trash-render.test.ts electron/main/org-sync/adhoc-properties.test.ts` | 6 files, 71 tests, ~7 s | 74 tests, all passing |
| B | in `packages/org`: `pnpm exec vitest run src/properties-outline.test.ts` | 16 tests, under 1 s | unchanged, passing |
| C | `pnpm test:guarded electron/main/org-sync/kept-index.test.ts electron/main/org-sync/org-writer.test.ts electron/main/org-sync/saved-files-load.test.ts electron/main/change-sets.test.ts electron/main/save-job.test.ts electron/main/labels-catch-up.test.ts` | 337 tests, 2 min 10 s | 342 (one more in each of the five files that walk `SCENARIOS`), all passing |
| D | `pnpm test:guarded electron/main/document/devices-cases.test.ts electron/main/document/document.test.ts electron/main/document/devices-after-a-take.test.ts electron/main/org-sync/reload.test.ts electron/main/open-workspace.test.ts` | 314 tests, 2 min | 317, all passing |
| E | `pnpm test:guarded electron/main/semantic/indexer.test.ts electron/main/services/search-kept.test.ts electron/main/services/fields-owed.test.ts` | 116 tests, 37 s | one more in each file that walks `SCENARIOS`, all passing |
| F | at the repo root: `pnpm typecheck` | clean, 15 s | clean |

**G. E2E**, after step 1. Build into the executor's own scratchpad, never into `release/`:

```
node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
```

Then run:

```
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/trashed-field-relaunch.spec.ts --workers=1
```

The build takes about 1 min and the spec about 1 min, and it should pass. Stop the test app by its pid only.

Not part of this item: the full unit suite (once a stage, after asking), the full e2e suite, the budgets. The commit hook runs the gates on each commit (about 30 s). The briefing session rebuilds and relaunches the user's Aleph; the executor never does.

## 5. Risks and stop conditions

**Risks to the save path:**
- **Headings change.** The heading of a field in the trash changes from a slug or `prop@<id>` to a link, written when its file is next rendered.
  - Old files that say `prop@<id>` now bind at load and fix themselves.
  - Old slug titles stay loose fields until Restore, which `rebindKeysTo` handles.
  - An old slug title beside a live field of that slug, written before this change, still binds the live one at load. Those files can't be told apart, so this stays as it is.
- **The kept index now stands** after a session that trashed a field holding values. Before, that rebuild hid any other difference from a load. The new scenario's kept-index case, which includes a view sorting by the trashed field, is the guard.
- **`LOAD_VERSION` 34** rebuilds every index once behind the window. The user's folder holds 0 `prop@` headings, so that rebuild rewrites none of his files.
- **Step 2** stops re-rendering holders when a field moves into or out of the trash. If some case still needed it, the org-writer walk over the new scenario fails.
- **Visible corner.** A field in the trash keeps its name on the rows that held it, so a new field of the same name still can't be set on those rows ("Another field on this block is called …", from `UNIQUE(block_id, key)`). The session already refused this. Until now a relaunch let it through, and the cost was the old value joining the new field or sitting as a loose `venue` field. Now the refusal also holds after a relaunch.

**Stop and report if:**
- After the fix, any existing test fails other than the two expected changes (the load-version digest and the paste expectation in 1i).
- The kept-index case for the new scenario still reports `rebuilt`, or `expectSame` shows a difference. Report the diff, and don't add the case to `APART`.
- A `devices-*` or `document` test fails on the new scenario.
- Either reload-drawer-keys case reports `apart` or `refused`.
- The e2e's positive control (the value back after Restore) fails.
- Lint, knip, jscpd, depcruise or the ratchet refuses a commit in a way that would need a suppression, a baseline or a config edit. Fix it in the code or stop; never use `ratchet:` or `--no-verify`.
- `typecheck` reports an error in a file this plan doesn't name.

## 6. Open questions

None block this item. Two things for the session.

**Tell the user** about the corner in section 5: a new field with the name of one in the trash can't be set on a row that held the old one. That is now true after a relaunch as well.

**File as follow-ups** (both seen in probes on main):
1. A field in the Trash keeps its name on the rows that held it, so a new field of that name can't take a value on them. The cause is `UNIQUE(block_id, key)` in `ensureFieldRow`.
2. Restoring a field whose name was taken again leaves two live fields with one name. The probe got `["Venue","Venue"]`: `restoreBlock` doesn't check that the name is free, while `createPropertyDefinition` does.

## Files

Under `/Users/migueltavares/Documents/claude/aleph/packages/desktop/`:
- Code: `electron/main/services/drawer-fields.ts`, `electron/main/org-sync/serialize-data.ts`, `electron/main/org-sync/compact.ts`, `electron/main/org-sync/reload.ts`, `electron/main/services/paste-rows.ts`, `electron/main/org-sync/org-writer.ts`, `electron/main/org-sync/load-version.ts`
- Comments only: `electron/main/document/document.ts`, `electron/main/open-workspace.ts`, `electron/main/services/adhoc-properties.ts`
- Tests: `test-support/scenarios.ts`, `electron/main/org-sync/properties-outline.test.ts`, `electron/main/services/paste-rows.test.ts`, `electron/main/org-sync/reload-drawer-keys.test.ts`, `electron/main/org-sync/load-version.test.ts`, `e2e/trashed-field-relaunch.spec.ts` (new)
- Corpus: `electron/main/org-sync/corpus/trash.org`, `electron/main/org-sync/corpus/workspace/library/2026-10.org`

Docs: `/Users/migueltavares/Documents/claude/aleph/docs/engine.md` and `/Users/migueltavares/Documents/claude/aleph/docs/spec.md`.

Probe scripts: `/private/tmp/claude-501/s/440919233738/scratchpad/probe1366/`.
