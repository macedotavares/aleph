// The folder of org files (EA12, docs/plans/ea12-the-folder-of-org-files.md):
// what a load builds, cut into files by the writer and joined back, loads
// into what writes the same files again, and joins into the one text the
// writer writes whole.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID, joinFolder, serialize, serializeFolder, splitText, type SerializeData } from '@aleph/org'
import { hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { firstRunOrg } from '../first-run.js'
import { loadFiles } from './load-files.js'
import { loadSerializeData } from './serialize-data.js'
import { corpusText } from './test-support.js'

const corpus = (name: string) => readFileSync(join(__dirname, 'corpus', name), 'utf8')

/** What a load of `text` gives the writer. */
function loaded(text: string, trash = ''): SerializeData {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-folder-'))
  const db = openDatabase(dir)
  try {
    loadFiles(db, text, { zone: hostTimeZone(), trash })
    return loadSerializeData(db)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The one text, with Root as the join makes it: the folder holds no line of Root's. */
function whole(data: SerializeData): string {
  const created = present(data.blocks.get(HOME_BLOCK_ID))[1]
  const blocks = new Map(data.blocks)
  blocks.set(ROOT_BLOCK_ID, ['Root', created, created])
  return serialize({ ...data, blocks })
}

/** `got` against `want`, line by line, so a failure shows where they part. */
function sameText(got: string, want: string, what: string): void {
  const a = got.split('\n')
  const b = want.split('\n')
  const at = b.findIndex((line, i) => line !== a[i])
  expect(at === -1 ? null : a.slice(Math.max(0, at - 3), at + 3), `${what}, from line ${at + 1}`).toEqual(
    at === -1 ? null : b.slice(Math.max(0, at - 3), at + 3),
  )
  expect(a.length, what).toBe(b.length)
}

describe('the folder', () => {
  const cases: Array<[string, () => { text: string; trash: string }]> = [
    ['the load version’s corpus', () => ({ text: corpusText(), trash: corpus('trash.org') })],
    ['the first run', () => ({ text: firstRunOrg(new Date(2026, 9, 28)), trash: '' })],
  ]
  // A copy of a real workspace, checked by hand: `ALEPH_FOLDER_CHECK=<file>`.
  const extra = process.env['ALEPH_FOLDER_CHECK']
  if (extra !== undefined) cases.push([extra, () => ({ text: readFileSync(extra, 'utf8'), trash: '' })])

  for (const [name, source] of cases) {
    it(`loads back into what writes it again: ${name}`, () => {
      const { text, trash } = source()
      const files = serializeFolder(loaded(text, trash))
      const joined = joinFolder(files)
      expect(joined.leftOut).toEqual([])
      const again = loaded(joined.text, trash)
      const filesAgain = serializeFolder(again)
      expect([...filesAgain.keys()].sort()).toEqual([...files.keys()].sort())
      for (const [path, written] of files) sameText(present(filesAgain.get(path)), written, path)
      sameText(joinFolder(filesAgain).text, whole(again), 'the joined text')
      // And the one text cuts into the same files.
      const cut = splitText(whole(again), hostTimeZone())
      expect([...cut.keys()].sort()).toEqual([...files.keys()].sort())
      for (const [path, written] of files) sameText(present(cut.get(path)), written, `${path}, cut from the one text`)
    })
  }
})
