// The walk of an edit made outside Aleph on an older version (backlog #1855,
// docs/plans/outside-edit-merge.md, step 1): both sides edit the corpus, the
// merge takes the corpus as its base, and the merged text loads and saves.
// Every row Aleph added since the base stays, in the merge and in the files
// a save writes. Beside each seed's random edits, Aleph adds a row under a
// heading of Home's that the editor deletes, so every seed meets a heading
// that comes back whole with the row (#2080): the random edits alone meet it
// at one seed in three hundred.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mergeOrg } from '@aleph/org'
import { present } from '@aleph/shared'
import type { WorkspaceTexts } from './org-sync/reload-types.js'
import { HOME, atHeading, corpus, edit, headings, idsOf, load, removed, rng, saved } from '../../test-support/reload-harness.js'

const SEEDS = 24

/** The headings with an id under Home that both texts hold, Home's own anchors left out. */
function sharedUnderHome(one: string, other: string): string[] {
  const inOther = new Set(idsOf(other))
  const hs = headings(one.split('\n'))
  const home = hs.find((h) => h.id === HOME)
  if (home === undefined) return []
  return hs.filter((h) => h.at > home.at && h.at < home.end && h.id !== null && !h.id.startsWith('00000000-') && inOther.has(h.id)).map((h) => present(h.id))
}

/** `texts` with a row typed in Aleph, of id `id`, as the last child of the heading of `under`. */
const rowAddedUnder = (texts: WorkspaceTexts, under: string, id: string): WorkspaceTexts =>
  atHeading(under, (lines, h) => {
    lines.splice(h.end, 0, `${'*'.repeat(h.level + 1)} A row typed in Aleph`, ':PROPERTIES:', `:ID: ${id}`, ':END:')
  })(texts)

describe('an edit made outside Aleph on an older version, merged against the corpus', () => {
  it.each(Array.from({ length: SEEDS }, (_, i) => i + 1))('keeps every row Aleph added since, at seed %i', (seed) => {
    const ours0 = edit(corpus, seed, 4).texts
    const theirs0 = edit(corpus, 500 + seed, 4).texts
    const choices = sharedUnderHome(ours0.text, theirs0.text)
    const under = present(choices[Math.floor(rng(1000 + seed)() * choices.length)])
    const row = `ab000000-0000-4000-a000-${String(seed).padStart(12, '0')}`
    const ours = rowAddedUnder(ours0, under, row)
    const theirs = removed(under)(theirs0)
    let n = 0
    const merged = mergeOrg(corpus.text, ours.text, theirs.text, {
      newId: () => `cc000000-0000-4000-a000-${String(++n).padStart(12, '0')}`,
      conflictNote: 'Kept from the file, changed in Aleph too',
    })
    const before = new Set(idsOf(corpus.text))
    const added = idsOf(ours.text).filter((id) => !before.has(id))
    expect(added).toContain(row)
    const dir = mkdtempSync(join(tmpdir(), 'aleph-outside-walk-'))
    try {
      const db = load({ text: merged.text, trash: ours.trash }, dir)
      const out = saved(db)
      db.close()
      const inMerge = new Set(idsOf(merged.text))
      const inSave = new Set(idsOf(out.text))
      expect({ seed, under, lostInMerge: added.filter((id) => !inMerge.has(id)), lostInSave: added.filter((id) => !inSave.has(id)) }).toEqual({
        seed,
        under,
        lostInMerge: [],
        lostInSave: [],
      })
      // The heading comes back with it.
      expect(inSave.has(under)).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
