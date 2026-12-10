// The reload by heading (EA11, docs/plans/ea11-a-reload-that-takes-what-changed.md): over random edits made outside
// Aleph, it leaves the index holding what a full load of the new text builds.
//
// Each case loads the corpus (`corpus/`), takes the files a save writes as the text the index holds, edits that text as
// Emacs or a script would, then reloads one index by heading and loads a fresh one, and compares the two. A heading the
// edit gave no id gets a fresh one in each, so the comparison reads such an id by where it sits and what it says.
//
// The fresh load takes the note of what the reloaded index lists as behind (EA15b part 2d, `behindNote`, read after the
// reload): a reload builds what a load of the new text with the note builds. A node renamed outside Aleph is listed by
// the reload, and its holders' lines, which still hold the old name, read as following it in both.
//
// In steps (EA15b part 4, step 7, docs/plans/ea15-the-budgets.md): a reload of many headings runs its writes a slice a
// tick (`planReload`, `reloadByFilesLong`). Each walk drives one reload in ten through its plan's steps one at a time, in
// a transaction held open across them, and holds it to the same comparison.
//
// Both sides are built by the load's own passes: the reload runs them over both texts and writes what reads otherwise
// (docs/engine.md, Launch, reload and the kept index), so a change to a pass, made alike on both sides, passes every walk
// here (test audit MC5). What the load builds is held by load-version.test.ts's digest of every table, kept-index.test.ts
// (the services against a load), clone-repairs.test.ts, and the files that write an expected text (serialize-canonical,
// bare-link-lines, row-ids-and-times, emacs-roundtrip). With `convertSoleLinkWrappers` switched off (Table 2.1, row 9 of
// docs/test-audit.md), every walk here passed, and two cases of clone-repairs and kept-index's case for a row that is one link failed (ME5).
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { loadBroadcast } from './load-files.js'
import { planReload, reloadByHeading } from './reload-plan.js'
import type { Reloaded, WorkspaceTexts } from './reload-types.js'
import { renderFolder } from './sync.js'
import { joinFolder } from '@aleph/org'
import { present } from '@aleph/shared'
import { graphDiff, graphOf } from './test-support.js'
import { renderTrash } from './trash-render.js'
import { updateBlock } from '../services/block-edits.js'
import { syncTagTemplate } from '../services/tag-blocks.js'
import { behindNote } from '../services/labels-behind.js'
import { listRowsApart } from '../../../test-support/list-rows.js'
import { writtenValues } from '../../../test-support/org-text.js'
import {
  NOW,
  UUID,
  corpus,
  headings,
  HOME,
  PROPERTIES,
  LIBRARY,
  EDITS,
  edit,
  graphText,
  DONE,
  DONE_RENAMED,
  load,
  saved,
  stepped,
  stepThrough,
  oneEditAtSixSeeds,
  placeTrailRowFirst,
  atHeading,
  copiedUnder,
  headingLine,
} from '../../../test-support/reload-harness.js'

// The corpus's September, a month of 2026 with a day of its own.
const SEPTEMBER = '5273ac7f-5e14-41ed-9ac9-2e085a0f8f7e'
// The corpus's Named with @, a Library page in no other place, and the row in home.org that is one link to it.
const NAMED_ONCE = '01a1f600-0000-7a00-a000-000000000011'
const LINK_TO_IT = '01a1f600-0000-7a00-a000-000000000012'

const withNote = { runs: 0, noted: 0 }

/**
 * Load the corpus, take the files a save writes as the text the index holds,
 * make `change` to them, reload by heading and load afresh, with the note of
 * what the reloaded index lists as behind: what differs, or why the reload
 * refused.
 *
 * With `renamed`, Done, which four values name, is first renamed in Aleph
 * with its catch-up held back (EA15b part 2d): the index lists it, and the
 * text Aleph wrote holds its new name everywhere but on its holders' lines,
 * as the files do between the rename's save and the catch-up's steps. The
 * edits are then made to files that are behind, and the reload and the load
 * both read them with a note that names a node.
 */
function compare(change: (before: WorkspaceTexts) => WorkspaceTexts, renamed = false, inSteps = false): string {
  const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
  try {
    const first = load(corpus, join(root, 'first'))
    let before = saved(first)
    first.close()
    // The index holds what a load of the saved text builds (P1).
    const kept = load(before, join(root, 'kept'))
    try {
      if (renamed) {
        updateBlock({ db: kept, requestOrgSync: () => {} }, DONE, DONE_RENAMED, null, { at: NOW })
        const now = saved(kept)
        // The holders' lines as the files still hold them: each a line of a
        // Properties outline (docs/plans/fields-as-rows.md), the option's own
        // heading under its definition.
        const text = now.text.replaceAll(`[[id:${DONE}][${DONE_RENAMED}]]`, `[[id:${DONE}][Done]]`)
        if (text === now.text || !text.includes(`* ${DONE_RENAMED}\n`)) return 'the rename left no holder behind'
        before = { text, trash: now.trash }
        if (!behindNote(kept).has(DONE)) return 'the rename is not listed'
        // The index mid-catch-up is what a load of those files with the note builds.
        const loaded = load(before, join(root, 'behind'), behindNote(kept))
        try {
          const known = new Set([...before.text.matchAll(UUID), ...before.trash.matchAll(UUID)].map((m) => m[0]))
          const diff = graphDiff(graphText(kept, known), graphText(loaded, known))
          if (diff !== '') return `before the reload, the index and a load of its files with the note:\n${diff}`
        } finally {
          loaded.close()
        }
      }
      const after = change(before)
      const opts = {
        syncTagTemplate: (dd: Database, tag: string, at: number) => {
          syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, at)
        },
        now: NOW,
      }
      let reloaded: Reloaded
      if (inSteps) {
        const plan = planReload(kept, before, after, opts)
        reloaded = 'steps' in plan ? stepThrough(kept, plan) : plan
      } else reloaded = reloadByHeading(kept, before, after, opts)
      if (!reloaded.ok) return `refused: ${reloaded.reason}`
      const counts = listRowsApart(kept, 'the kept list counts after the reload')
      if (counts !== '') return counts
      if (renamed) withNote.runs++
      if (renamed && behindNote(kept).size > 0) withNote.noted++
      const fresh = load(after, join(root, 'fresh'), behindNote(kept))
      try {
        const known = new Set([...after.text.matchAll(UUID), ...after.trash.matchAll(UUID)].map((m) => m[0]))
        const k = graphText(kept, known)
        const f = graphText(fresh, known)
        const diff = graphDiff(k, f)
        if (!diff.includes('file: ')) return diff
        // The first lines the two files differ at.
        const kl = k.file.split('\n')
        const fl = f.file.split('\n')
        const at = kl.findIndex((l, i) => l !== fl[i])
        return `${diff}\n  reloaded: ${kl.slice(Math.max(0, at - 3), at + 4).join('\n            ')}\n  loaded:   ${fl.slice(Math.max(0, at - 3), at + 4).join('\n            ')}`
      } finally {
        fresh.close()
      }
    } finally {
      kept.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe('a reload by heading builds what a full load of the new text builds', () => {
  it('from the text Aleph wrote to the corpus as typed, with the shapes Emacs leaves', () => {
    expect(compare(() => corpus)).toBe('')
  })

  for (const name of Object.keys(EDITS)) {
    it(`after one edit: ${name}`, () => {
      const ran = oneEditAtSixSeeds(name, compare)
      // An edit that found nothing to change proves nothing.
      expect(ran.applied).toBeGreaterThan(0)
      expect(ran.failures).toBe('')
    }, 60_000)
  }

  // The toast counts the headings the text changed, as the line scan of
  // LR1 did: a heading with no id is its parent's change.
  it('counts what the text changed as the toast says it', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
    try {
      const first = load(corpus, join(root, 'first'))
      const before = saved(first)
      first.close()
      const count = (change: (text: string) => string, dir: string) => {
        const db = load(before, join(root, dir))
        try {
          const r = reloadByHeading(db, before, { text: change(before.text), trash: before.trash }, { now: NOW })
          return r.ok ? r.outside : -1
        } finally {
          db.close()
        }
      }
      const home = before.text.indexOf(`:ID: ${HOME}\n`)
      const after = before.text.indexOf(':END:\n', home) + ':END:\n'.length
      const insert = (lines: string) => (t: string) => `${t.slice(0, after)}${lines}${t.slice(after)}`
      expect(count(insert('*** Typed in Emacs\n'), 'no-id')).toBe(1)
      expect(count(insert(`*** Typed with an id\n:PROPERTIES:\n:ID: 55555555-0000-4000-a000-000000000001\n:END:\n`), 'id')).toBe(2)
      expect(count((t) => t.replace('*** A new row\n', '*** A new row, edited\n'), 'retitle')).toBe(1)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // Your answer, 2026-11-13: the toast's "Show what changed" opens the row
  // that holds what changed, an item for a new Status line, a day for a new
  // row in it, with how many of its rows changed.
  it('names the rows that hold what the text changed, with how many of their rows did', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
    try {
      const first = load(corpus, join(root, 'first'))
      const before = saved(first)
      first.close()
      const placesOf = (change: (text: string) => string, dir: string) => {
        const db = load(before, join(root, dir))
        try {
          const r = reloadByHeading(db, before, { text: change(before.text), trash: before.trash }, { now: NOW })
          return r.ok ? r.places.map((p) => `${p.id === HOME ? 'Home' : p.id} ${p.rows}`).sort() : ['refused']
        } finally {
          db.close()
        }
      }
      const home = before.text.indexOf(`:ID: ${HOME}\n`)
      const after = before.text.indexOf(':END:\n', home) + ':END:\n'.length
      const insert = (lines: string) => (t: string) => `${t.slice(0, after)}${lines}${t.slice(after)}`
      // Two rows typed under Home: Home holds them.
      expect(placesOf(insert('*** Typed in Emacs\n*** And another\n'), 'two')).toEqual(['Home 2'])
      // A row and a row under it, both new: the one that was there before holds both.
      expect(placesOf(insert('*** A new item\n**** Status: done\n'), 'nested')).toEqual(['Home 2'])
      // A row's text changed: the row above it holds the change.
      const retitled = placesOf((t) => t.replace('*** A new row\n', '*** A new row, edited\n'), 'retitle')
      expect(retitled).toHaveLength(1)
      expect(present(retitled[0]).endsWith(' 1')).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // F7 (EA15b part 2d): a value typed in a field and picked on two rows has
  // no heading of its own, and since part 2a its label is stored empty on
  // every row. A row holding it, edited outside Aleph, is read anew: the
  // reload dropped the value's node and made it again from the first stored
  // label, the empty one, and the next save wrote `[[id:…][]]` into the
  // other row.
  it('a value written under its first holder keeps its name when a row holding it is read anew', () => {
    const V = '77777777-0000-4000-a000-000000000001'
    const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-01-05 Mon 10:00]\n${extra}:END:\n`
    const rowsOf = ['77777777-0000-4000-a000-000000000002', '77777777-0000-4000-a000-000000000003']
    const source =
      `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
      `** Home\n${drawer(HOME)}` +
      `*** Row A\n${drawer(present(rowsOf[0]), `:prio: [[id:${V}][alta]]\n`)}` +
      `*** Row B\n${drawer(present(rowsOf[1]), `:prio: [[id:${V}][alta]]\n`)}` +
      `** Properties\n${drawer(PROPERTIES)}` +
      `*** prio\n${drawer('77777777-0000-4000-a000-000000000004', ':TYPE: free\n')}`
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
    try {
      const first = load({ text: source, trash: '' }, join(root, 'first'))
      const rendered = renderFolder(first)
      const before: WorkspaceTexts = { text: joinFolder(rendered.files).text, trash: renderTrash(first, rendered.written).text }
      first.close()
      // The value's node has no place: Row A, its first holder by id, writes it
      // in full in its Properties outline; Row B its line
      // (docs/plans/fields-as-rows.md, decision 8).
      expect(writtenValues(before.text, present(rowsOf[0]))).toEqual([
        { property: 'prio', definition: '77777777-0000-4000-a000-000000000004', title: 'alta', id: V },
      ])
      expect(writtenValues(before.text, present(rowsOf[1]))).toEqual([
        { property: 'prio', definition: '77777777-0000-4000-a000-000000000004', title: `[[id:${V}][alta]]`, id: null },
      ])
      for (const [i, title] of ['Row A', 'Row B'].entries()) {
        const after: WorkspaceTexts = { text: before.text.replace(`* ${title}\n`, `* ${title}, edited in Emacs\n`), trash: before.trash }
        expect(after.text).not.toBe(before.text)
        const kept = load(before, join(root, `kept-${i}`))
        const fresh = load(after, join(root, `fresh-${i}`))
        try {
          const reloaded = reloadByHeading(kept, before, after, { syncTagTemplate: loadBroadcast, now: NOW })
          expect(reloaded.ok).toBe(true)
          expect(kept.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(V)).toBe('alta')
          expect(kept.prepare('SELECT value FROM block_property_values WHERE ref_block_id = ?').pluck().all(V)).toEqual(['', ''])
          expect(graphDiff(graphOf(kept), graphOf(fresh))).toBe('')
        } finally {
          kept.close()
          fresh.close()
        }
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // A node two rows' values name, and the rows: `second` is the label the
  // second row's line writes (EA15b part 2d).
  const PHASE = '88888888-0000-4000-a000-000000000001'
  const HOLDERS = ['88888888-0000-4000-a000-000000000002', '88888888-0000-4000-a000-000000000003']
  const phaseSource = (second: string) => {
    const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-01-05 Mon 10:00]\n${extra}:END:\n`
    return (
      `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
      `** Home\n${drawer(HOME)}` +
      `*** Phase 1\n${drawer(PHASE)}` +
      `*** Row A\n${drawer(present(HOLDERS[0]), `:fase: [[id:${PHASE}][Phase 1]]\n`)}` +
      `*** Row B\n${drawer(present(HOLDERS[1]), `:fase: [[id:${PHASE}][${second}]]\n`)}` +
      `** Properties\n${drawer(PROPERTIES)}` +
      `*** fase\n${drawer('88888888-0000-4000-a000-000000000004', ':TYPE: free\n')}`
    )
  }
  /** The files a save of `source` writes, as the text an index holds. */
  const savedFrom = (source: string, dir: string): WorkspaceTexts => {
    const first = load({ text: source, trash: '' }, dir)
    try {
      const rendered = renderFolder(first)
      return { text: joinFolder(rendered.files).text, trash: renderTrash(first, rendered.written).text }
    } finally {
      first.close()
    }
  }
  const labelOf = (db: Database, holder: string) =>
    db
      .prepare('SELECT v.value FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND v.ref_block_id = ?')
      .pluck()
      .get(holder, PHASE)

  // F6 (EA15b part 2d): a heading read anew is deleted and inserted, so the
  // trigger that lists a renamed node never fired for a rename made in
  // Emacs. The index showed the new name on every value, the holders' files
  // kept the old one for good, and a rebuild read them as labels of your own.
  it('a rename made outside is listed, and its values follow', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
    try {
      const before = savedFrom(phaseSource('Phase 1'), join(root, 'first'))
      const after: WorkspaceTexts = { text: before.text.replace('* Phase 1\n', '* Phase 1 — Local\n'), trash: before.trash }
      expect(after.text).not.toBe(before.text)
      expect(after.text).toContain(`* [[id:${PHASE}][Phase 1]]`)
      const kept = load(before, join(root, 'kept'))
      try {
        const reloaded = reloadByHeading(kept, before, after, { syncTagTemplate: loadBroadcast, now: NOW })
        expect(reloaded.ok).toBe(true)
        expect(kept.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(PHASE)).toBe('Phase 1 — Local')
        expect(kept.prepare('SELECT id FROM labels_behind').pluck().all()).toEqual([PHASE])
        expect(kept.prepare('SELECT name FROM labels_behind_names WHERE id = ?').pluck().all(PHASE)).toEqual(['Phase 1'])
        expect(HOLDERS.map((h) => labelOf(kept, h))).toEqual(['', ''])
        // What a load of the new text with the note builds.
        const fresh = load(after, join(root, 'fresh'), behindNote(kept))
        try {
          expect(graphDiff(graphOf(kept), graphOf(fresh))).toBe('')
          expect(HOLDERS.map((h) => labelOf(fresh, h))).toEqual(['', ''])
          expect(fresh.prepare('SELECT id FROM labels_behind').pluck().all()).toEqual([PHASE])
          expect(fresh.prepare('SELECT name FROM labels_behind_names WHERE id = ?').pluck().all(PHASE)).toEqual(['Phase 1'])
        } finally {
          fresh.close()
        }
        // What the note is for: without it, a load reads the name the
        // holders' lines still hold as a label of your own.
        const bare = load(after, join(root, 'bare'))
        try {
          expect(HOLDERS.map((h) => labelOf(bare, h))).toEqual(['Phase 1', 'Phase 1'])
          expect(bare.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get()).toBe(0)
        } finally {
          bare.close()
        }
      } finally {
        kept.close()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // Case A (EA15b part 2d): while a renamed node's holders catch up, their
  // files hold its old name, which Aleph wrote. A holder edited outside
  // Aleph then is read anew, and its line's old name was stored as a label
  // of its own. It follows the node; a label of your own stays yours.
  it('a holder read anew while its node is behind keeps following it (case A)', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
    try {
      const before = savedFrom(phaseSource('Fase um'), join(root, 'first'))
      expect(before.text).toContain(`* [[id:${PHASE}][Fase um]]`)
      const after: WorkspaceTexts = { text: before.text.replace('* Row A\n', '* Row A, edited in Emacs\n'), trash: before.trash }
      expect(after.text).not.toBe(before.text)
      expect(after.text).toContain(`* [[id:${PHASE}][Phase 1]]`)
      const kept = load(before, join(root, 'kept'))
      try {
        // The rename, in Aleph: the trigger lists the node, with the name from before.
        updateBlock({ db: kept, requestOrgSync: () => {} }, PHASE, 'Phase 1 — Local', null)
        expect(kept.prepare('SELECT id FROM labels_behind').pluck().all()).toEqual([PHASE])
        expect(kept.prepare('SELECT name FROM labels_behind_names WHERE id = ?').pluck().all(PHASE)).toEqual(['Phase 1'])
        const reloaded = reloadByHeading(kept, before, after, { syncTagTemplate: loadBroadcast, now: NOW })
        expect(reloaded.ok).toBe(true)
        expect(kept.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(HOLDERS[0])).toBe('Row A, edited in Emacs')
        expect(labelOf(kept, present(HOLDERS[0]))).toBe('')
        expect(labelOf(kept, present(HOLDERS[1]))).toBe('Fase um')
        expect(kept.prepare('SELECT id FROM labels_behind').pluck().all()).toEqual([PHASE])
      } finally {
        kept.close()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // `RELOAD_SEEDS=400 RELOAD_EDITS=6` runs a longer walk by hand, and
  // `RELOAD_FROM=62 RELOAD_SEEDS=62` one seed of it.
  // Seed 267 of 2026-10-29 (a8355de3): a trail's row placed again, a bare
  // link line, first under its own trail; its other row and the trail's
  // order came out otherwise after the reload than after a load.
  it('a trail’s row placed again under its own trail, first', () => {
    expect(compare(placeTrailRowFirst)).toBe('')
  })

  // The deeper walk's seed of 2026-11-11 (`RELOAD_SEEDS=400
  // RELOAD_EDITS=6`), held at its edits. Since the corpus gained a block's
  // `:TEMPLATE_DELETED:` (2026-11-19, docs/plans/template-rows-you-delete.md)
  // its edits retitle the year, and reach an older difference: November, a
  // month the files leave out that the trash's entry from 5 November needs,
  // went first among the months by its id in a load's graft, which the
  // load's sort set right only while the year read as one. The graft now
  // places it by its siblings' dates (`withCalendarPlaces`, 2026-11-19).
  it('the deeper walk’s seed 46, at its edits', () => {
    expect(compare((before) => edit(before, 46, 1 + (46 % 6)).texts)).toBe('')
  })

  // Found by the one-edit walk at 40 seeds once FX4 step 3 grew the corpus (2026-12-10). A month retitled outside into
  // no date leaves its year's list as it was, and a load's sort puts it after the dated months (`sortCalendar`): the
  // reload sorts the list holding a heading read anew as it sorts a list it wrote.
  it('a month retitled into no date goes after its year’s dated months', () => {
    expect(compare(atHeading(SEPTEMBER, (lines, h) => void (lines[h.at] = headingLine(h, `${h.title} edited`, h.tags))))).toBe('')
  })

  // Found by the one-edit walk at 40 seeds once FX4 step 3 grew the corpus (2026-12-10). The row in home.org that is
  // one link to a page in no other place, copied with its ids under that page: the copy, a row of its own (its id is
  // home.org's), links the page from another row, a second place of it, so the row in home.org becomes a placement of
  // the page (`otherPlaces`). The reload reads that row anew among the rows linking a node a row read anew links.
  it('a row that is one link, copied with its ids under the page it links', () => {
    expect(compare(copiedUnder(LINK_TO_IT, NAMED_ONCE))).toBe('')
  })

  it('after random edits, a few at a time', async () => {
    const seeds = Number(process.env['RELOAD_SEEDS'] ?? 60)
    const most = Number(process.env['RELOAD_EDITS'] ?? 4)
    const first = Number(process.env['RELOAD_FROM'] ?? 1)
    const failures: string[] = []
    const ran = { ...stepped }
    for (let seed = first; seed <= seeds; seed++) {
      let done: string[] = []
      // One in ten through its plan's steps, one at a time (EA15b part 4, step 7).
      const diff = compare(
        (before) => {
          const edited = edit(before, seed, 1 + (seed % most))
          done = edited.done
          return edited.texts
        },
        false,
        seed % 10 === 0,
      )
      if (diff !== '') failures.push(`seed ${seed} (${done.join('; ')}):\n${diff}`)
      if (seed % 5 === 0) await new Promise((r) => setImmediate(r)) // A turn for the runner (docs/testing.md, Memory).
    }
    expect(`${failures.length} of ${seeds - first + 1} differ\n${failures.slice(0, 3).join('\n\n')}`).toBe(`0 of ${seeds - first + 1} differ\n`)
    // The walk met the steps: a reload in ten ran through them, a few steps each at least.
    if (first === 1 && seeds >= 60) {
      expect(stepped.reloads - ran.reloads).toBeGreaterThanOrEqual(4)
      expect(stepped.steps - ran.steps).toBeGreaterThan(4 * (stepped.reloads - ran.reloads))
    }
  }, 600_000)

  // The same walk over files that are behind (EA15b part 2d): Done renamed
  // in Aleph, its holders' lines still holding the old name, then the
  // edits. A holder read anew keeps following, a rename of Done made outside
  // on top is listed again, and each is held to a load of the files with
  // the note. A reload the edits refuse proves nothing and is counted out.
  it('after random edits to files a rename typed in Aleph left behind', async () => {
    const seeds = Number(process.env['RELOAD_SEEDS'] ?? 60)
    const most = Number(process.env['RELOAD_EDITS'] ?? 4)
    const first = Number(process.env['RELOAD_FROM'] ?? 1)
    const failures: string[] = []
    withNote.runs = 0
    withNote.noted = 0
    expect(compare((before) => before, true)).toBe('')
    for (let seed = first; seed <= seeds; seed++) {
      let done: string[] = []
      const diff = compare(
        (before) => {
          const edited = edit(before, seed, 1 + (seed % most))
          done = edited.done
          return edited.texts
        },
        true,
        seed % 10 === 0,
      )
      if (diff !== '') failures.push(`seed ${seed} (${done.join('; ')}):\n${diff}`)
      if (seed % 5 === 0) await new Promise((r) => setImmediate(r)) // A turn for the runner (docs/testing.md, Memory).
    }
    expect(`${failures.length} of ${seeds - first + 1} differ\n${failures.slice(0, 3).join('\n\n')}`).toBe(`0 of ${seeds - first + 1} differ\n`)
    // The walk met the note: most of its reloads read one that names a node.
    expect(withNote.noted).toBeGreaterThan((seeds - first + 1) / 2)
  }, 600_000)
})

// ---------------------------------------------------------------------------
// A chunk a step (EA15b part 4b): a slice is as long as its longest step
// ---------------------------------------------------------------------------

describe('a long list and a long pass of a reload run a chunk a step (EA15b part 4b)', () => {
  const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-28 Wed 09:52]\n:END:`
  const rowId = (n: number) => `99990000-0000-4000-a000-${String(n).padStart(12, '0')}`
  const countUnder = (db: Database, parent: string) => db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck().get(parent) as number

  /** `texts` with rows of `numbers` under Home, after its own, each with its drawer. */
  const withRows = (texts: WorkspaceTexts, numbers: readonly number[], tag = ''): WorkspaceTexts => {
    const lines = texts.text.split('\n')
    const home = headings(lines).find((h) => h.id === HOME)
    if (home === undefined) throw new Error('the corpus holds no Home')
    const stars = '*'.repeat(home.level + 1)
    lines.splice(home.end, 0, ...numbers.flatMap((n) => [`${stars} counted row ${n}${tag}`, ...drawer(rowId(n)).split('\n')]))
    return { text: lines.join('\n'), trash: texts.trash }
  }

  /**
   * The index of `before`, and the plan of its reload to `after` driven a
   * step at a time, by hand, in a transaction rolled back at the end, with
   * the foreign keys off: what `read` answers before the first step, at each
   * yield and at the end.
   */
  const atEachStep = (texts: (saved: WorkspaceTexts) => { before: WorkspaceTexts; after: WorkspaceTexts }, read: (db: Database) => number): number[] => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-steps-'))
    try {
      const first = load(corpus, join(root, 'first'))
      const { before, after } = texts(saved(first))
      first.close()
      const kept = load(before, join(root, 'kept'))
      try {
        const plan = planReload(kept, before, after, {
          syncTagTemplate: (dd: Database, tag: string, at: number) => {
            syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, at)
          },
          now: NOW,
        })
        if (!('steps' in plan)) throw new Error('the reload planned no steps')
        const seen = [read(kept)]
        kept.pragma('foreign_keys = OFF')
        try {
          kept.exec('BEGIN')
          try {
            for (let step = plan.steps.next(); step.done !== true; step = plan.steps.next()) seen.push(read(kept))
            seen.push(read(kept))
          } finally {
            kept.exec('ROLLBACK')
          }
        } finally {
          kept.pragma('foreign_keys = ON')
        }
        return seen
      } finally {
        kept.close()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }

  const all = Array.from({ length: 130 }, (_, i) => i + 1)

  it('120 rows gone from one list leave it 50 places a step at most', () => {
    const seen = atEachStep(
      (texts) => ({ before: withRows(texts, all), after: withRows(texts, [...all.slice(0, 5), ...all.slice(125)]) }),
      (db) => countUnder(db, HOME),
    )
    expect(present(seen[0]) - present(seen[seen.length - 1])).toBe(120)
    const falls = seen.slice(1).map((count, i) => present(seen[i]) - count)
    expect(Math.max(...falls)).toBeLessThanOrEqual(50)
  }, 60_000)

  it('250 tagged rows come to Home are filed in the Library 100 a step at most', () => {
    const seen = atEachStep(
      (texts) => ({
        before: texts,
        after: withRows(
          texts,
          Array.from({ length: 250 }, (_, i) => i + 1),
          '  :project:',
        ),
      }),
      (db) => countUnder(db, LIBRARY),
    )
    expect(present(seen[seen.length - 1]) - present(seen[0])).toBeGreaterThanOrEqual(250)
    const rises = seen.slice(1).map((count, i) => count - present(seen[i]))
    expect(Math.max(...rises)).toBeLessThanOrEqual(100)
  }, 60_000)
})
