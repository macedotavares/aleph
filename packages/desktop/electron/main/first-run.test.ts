// The first workspace's tips (docs/plans/first-run-tips.md): the template
// renders whole, loads under Home and today, and survives Aleph's own write;
// and the tips put back into a workspace from Settings (#72).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { DAYS_BLOCK_ID, HOME_BLOCK_ID, present, ZWSP, findCodeSpans } from '@aleph/shared'
import { openDatabase } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { renderFolder } from './org-sync/sync.js'
import { readFolderText, saveFolder } from './org-sync/test-support.js'
import { firstRunOrg, tipsOrg } from './first-run.js'
import { pasteRows } from './services/paste-rows.js'

const TODAY = new Date(2026, 9, 12, 9, 30)
const DAY = '1f000000-0000-4000-a000-0000000000d1'

// A day of another year is named with its year, so the clock stays at TODAY.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(TODAY)
})
afterEach(() => {
  vi.useRealTimers()
})

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-first-run-'))
  try {
    return fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Load `text` into a fresh index in `dir`, write it back as a folder, and return what a load of it reads. */
function loadAndWrite(dir: string, name: string, text: string): { db: Database; written: string } {
  const db = openDatabase(dir, `${name}.sqlite`)
  loadWorkspace(db, text)
  const folder = join(dir, name)
  mkdirSync(folder)
  saveFolder(db, folder, join(dir, `${name}-index`), renderFolder(db))
  return { db, written: readFolderText(folder) }
}

function children(db: Database, parentId: string): Array<{ id: string; content: string }> {
  return db
    .prepare(
      'SELECT b.id, b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position',
    )
    .all(parentId) as Array<{ id: string; content: string }>
}

function child(db: Database, parentId: string, content: string): string {
  const found = children(db, parentId).find(c => c.content === content)
  expect(found, `"${content}" under ${parentId}`).toBeDefined()
  return present(found).id
}

describe('firstRunOrg', () => {
  it('fills every placeholder, one fresh id per name', () => {
    let n = 0
    const text = firstRunOrg(TODAY, () => `ff000000-0000-4000-a000-${String(++n).padStart(12, '0')}`)
    expect(text).not.toMatch(/\{\{/)
    expect(text).toMatch(/^\* Root\n/)
    // Each name got one id however often it is used.
    const ids = [...text.matchAll(/:ID: (ff[0-9a-f-]+)/g)].map(m => m[1])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('marks keys and labels as inline code that Aleph and Emacs read as code', () => {
    const headings = firstRunOrg(TODAY).split('\n').filter(line => /^\*+ /.test(line))
    const marked = headings.filter(line => line.includes('~'))
    expect(marked.length).toBeGreaterThan(15)
    for (const line of marked) {
      // Every tilde opens or closes a span, so none is left as text.
      const spans = findCodeSpans(line).filter(s => s.mark === '~')
      expect(spans.length * 2, line).toBe(Array.from(line).filter(c => c === '~').length)
    }
  })

  it('names the Notebook and the Calendar with the keys the sidebar gives them', () => {
    const text = firstRunOrg(TODAY)
    expect(text).toContain('The tips are in the Notebook: press ~⌘2~ / ~Ctrl+2~, or click Notebook in the sidebar.')
    expect(text).toContain('Every day has a page in the Calendar (~⌘1~ / ~Ctrl+1~)')
    expect(text).toContain('~⌘⇧1~ / ~Ctrl+⇧1~ opens today’s')
  })

  it.each([
    [false, 5],
    [true, 6],
  ])('names the sections after the Map by the keys they have where Network shows or not: %s', (network, library) => {
    const key = (n: number) => `(~⌘${String(n)}~ / ~Ctrl+${String(n)}~)`
    for (const text of [firstRunOrg(TODAY, undefined, {}, network), tipsOrg('Tips', DAY, TODAY, undefined, network)]) {
      expect(text).toContain(`The Library ${key(library)} files`)
      expect(text).toContain(`Tags ${key(library + 1)} holds`)
      expect(text).toContain(`and Properties ${key(library + 2)} your`)
      expect(text).toContain(`wait in the Trash ${key(library + 3)}`)
      expect(text).not.toContain('{{')
    }
  })

  it('writes every key for the Mac and then for Windows and Linux, ⇧ the same on both', () => {
    // The files reach every computer the workspace is on, whatever its
    // system (docs/voice-and-words.md, Keys; your word of 2026-12-01).
    const other = (mac: string): string => {
      const mods = present(/^[⌃⌥⇧⌘]*/u.exec(mac))[0]
      const named = [...new Set(Array.from(mods).filter(m => m !== '⇧').map(m => (m === '⌥' ? 'Alt' : 'Ctrl')))]
        .sort((a, b) => (a === 'Ctrl' ? -1 : b === 'Ctrl' ? 1 : 0))
      return `${named.join('+')}+${mods.includes('⇧') ? '⇧' : ''}${mac.slice(mods.length)}`
    }
    const text = firstRunOrg(TODAY)
    const macKeys = [...text.matchAll(/~([⌃⌥⇧⌘][^~\s]*)~( \/ ~([^~]+)~)?/gu)].filter(m => /[⌃⌥⌘]/u.test(present(m[1])))
    expect(macKeys.length).toBeGreaterThan(15)
    for (const m of macKeys) expect(m[3], m[0]).toBe(other(present(m[1])))
    // A key named outside a code span, in a note, has its pair too.
    for (const line of text.split('\n').filter(l => !l.includes('~') && /[⌃⌥⌘]/u.test(l))) {
      expect(line).toMatch(/(Ctrl|Alt)\+/u)
    }
    expect(text).toContain('~⌃⌥Space~ / ~Ctrl+Alt+Space~')
  })

  it('loads the tips under Home and a day under Calendar, with every link resolved', () => {
    withDir(dir => {
      const text = firstRunOrg(TODAY)
      const { db } = loadAndWrite(dir, 'tips', text)
      try {
        // Flat under Home: the main outline opens a row with children folded.
        expect(children(db, HOME_BLOCK_ID).length).toBeGreaterThan(15)
        expect(text).toContain('[Monday, 12 October]]')

        // The tips' demonstrations load as the features they show.
        const tagged = (tag: string) =>
          db.prepare('SELECT b.content FROM block_tags t JOIN blocks b ON b.id = t.block_id WHERE t.tag = ?').all(tag)
        expect(tagged('idea')).toHaveLength(1)
        expect(tagged('book')).toHaveLength(1)
        const search = db.prepare("SELECT content FROM blocks WHERE kind = 'search'").all()
        expect(search).toEqual([{ content: 'Nodes tagged idea' }])

        const year = child(db, DAYS_BLOCK_ID, '2026')
        const month = child(db, year, '2026-10 October')
        const day = child(db, month, '2026-10-12 Monday')
        expect(children(db, day).length).toBeGreaterThan(0)

        const known = db.prepare('SELECT 1 FROM blocks WHERE id = ?')
        for (const [, id] of text.matchAll(/\[\[(?:id|ref):([0-9a-f-]+)\]/g)) {
          expect(known.get(id), `link target ${String(id)}`).toBeDefined()
        }
      } finally {
        db.close()
      }
    })
  })

  it('is written back the same after a second load', () => {
    withDir(dir => {
      const first = loadAndWrite(dir, 'first', firstRunOrg(TODAY))
      first.db.close()
      // The code spans needed no escape: the writer read them as written.
      expect(first.written).not.toContain(ZWSP)
      expect(first.written).toContain('press ~⌘.~ / ~Ctrl+.~, to open')
      const second = loadAndWrite(dir, 'second', first.written)
      second.db.close()
      expect(second.written).toBe(first.written)
    })
  })
})

describe('tipsOrg, the tips put back (#72)', () => {
  let n = 0
  const fresh = () => `1f000000-0000-4000-a000-${String(++n).padStart(12, '0')}`

  it("is the Notebook's tips under one row, a level down, with today's link at the given day and no Calendar", () => {
    const text = tipsOrg('Tips', DAY, TODAY, fresh)
    const lines = text.split('\n')
    expect(lines[0]).toBe('* Tips')
    expect(text).not.toMatch(/\{\{/u)
    expect(text).not.toMatch(/^\*{1,2} (Root|Notebook|Calendar)\b/mu)
    expect(text).not.toContain('00000000-0000-0000-0000-000000000008')
    // Every tip one level under the title, as the template has them under the Notebook.
    const whole = firstRunOrg(TODAY, fresh)
    const notebook = whole.slice(whole.indexOf('** Notebook'), whole.indexOf('** Calendar'))
    const tips = notebook.match(/^\*\*\* /gmu)?.length ?? 0
    expect(tips).toBeGreaterThan(15)
    expect(text.match(/^\*\* /gmu)).toHaveLength(tips)
    expect(text).toContain(`[[id:${DAY}][Monday, 12 October]]`)
    // Dune's own id, and the link to it, agree.
    const dune = /^\*\* Dune {2}:book:\n:PROPERTIES:\n:ID: (\S+)\n/mu.exec(text)?.[1]
    expect(dune).toBeDefined()
    expect(text).toContain(`[[id:${String(dune)}][Dune]]`)
  })

  it('pastes into a workspace that has its own tags and today, every demonstration whole, the link at its day', () => {
    withDir(dir => {
      const { db } = loadAndWrite(dir, 'mine', firstRunOrg(TODAY))
      try {
        const year = child(db, DAYS_BLOCK_ID, '2026')
        const day = child(db, child(db, year, '2026-10 October'), '2026-10-12 Monday')
        const ctx = { db, requestOrgSync: () => {}, workspace: 'test' }
        const before = children(db, HOME_BLOCK_ID).length
        const pasted = pasteRows(ctx, { target: { kind: 'end', parentId: HOME_BLOCK_ID }, payload: null, text: tipsOrg('Tips', day, TODAY) })
        const home = children(db, HOME_BLOCK_ID)
        expect(home).toHaveLength(before + 1)
        const tipsRow = child(db, HOME_BLOCK_ID, 'Tips')
        expect(pasted.receipt.created.map(c => c.blockId)).toEqual([tipsRow])
        expect(children(db, tipsRow).length).toBe(before)
        // The tags are the workspace's own, by name: two of each now.
        const tagged = (tag: string) => db.prepare('SELECT 1 FROM block_tags WHERE tag = ?').all(tag)
        expect(tagged('idea')).toHaveLength(2)
        expect(tagged('book')).toHaveLength(2)
        expect(db.prepare("SELECT content FROM blocks WHERE kind = 'search'").all()).toEqual([
          { content: 'Nodes tagged idea' },
          { content: 'Nodes tagged idea' },
        ])
        // The link to today names the day the workspace has, and no other day was made.
        const linking = db.prepare('SELECT content FROM blocks WHERE content LIKE ?').all(`%[[id:${day}]%`)
        expect(linking).toHaveLength(2)
        expect(children(db, child(db, year, '2026-10 October'))).toHaveLength(1)
      } finally {
        db.close()
      }
    })
  })
})
