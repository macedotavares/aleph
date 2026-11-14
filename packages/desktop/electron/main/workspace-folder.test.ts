// What Aleph last wrote to each file (`LastWritten`), and which of those
// copies are the writer's render (EA15b, docs/plans/ea15-the-budgets.md,
// part 1): the text a save by heading starts a file from.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LastWritten, stageTextsSync } from './workspace-folder.js'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-last-written-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

/** What a save does with its copies (EA15b, part 1c): each staged beside the index, then placed. */
function placeRendered(copies: LastWritten, changes: Map<string, string | null>): void {
  const texts = new Map([...changes].flatMap(([path, text]) => (text === null ? [] : [[path, Buffer.from(text)] as const])))
  const staged = stageTextsSync(join(dir, 'org-write'), 'save', texts)
  copies.placeRendered(new Map([...changes].map(([path, text]) => [path, text === null ? null : staged.copies.get(path)!])))
}

describe("a copy marked as the writer's render", () => {
  it('is one a save wrote, until any other write of it', () => {
    const copies = new LastWritten(join(dir, 'written'))
    placeRendered(copies, new Map([['home.org', 'A'], ['library/2026-10.org', 'B']]))
    expect(copies.rendered('home.org')).toBe('A')
    expect(copies.rendered('library/2026-10.org')).toBe('B')

    // A file as found outside Aleph, or another computer's.
    copies.write(new Map([['home.org', 'found']]))
    expect(copies.rendered('home.org')).toBeNull()
    expect(copies.read('home.org')).toBe('found')
    expect(copies.rendered('library/2026-10.org')).toBe('B')

    // Unmarked before a save writes the folder, marked again after.
    copies.unmark(['library/2026-10.org'])
    expect(copies.rendered('library/2026-10.org')).toBeNull()
    placeRendered(copies, new Map([['library/2026-10.org', 'C']]))
    expect(copies.rendered('library/2026-10.org')).toBe('C')

    // A file removed leaves no copy and no mark.
    placeRendered(copies, new Map([['library/2026-10.org', null]]))
    expect(copies.rendered('library/2026-10.org')).toBeNull()
    expect(copies.has('library/2026-10.org')).toBe(false)
  })

  it('stays marked for the next session, and no copy taken from the folder is', () => {
    const root = join(dir, 'written')
    placeRendered(new LastWritten(root), new Map([['home.org', 'A'], ['tags.org', 'T']]))
    const next = new LastWritten(root)
    expect(next.rendered('home.org')).toBe('A')

    writeFileSync(join(dir, 'tags.org'), 'as found')
    next.copyFrom(dir, 'tags.org')
    expect(next.rendered('tags.org')).toBeNull()
    expect(next.read('tags.org')).toBe('as found')

    // Replaced whole, as an open writes them: none is marked.
    next.replaceAll(new Map([['home.org', 'D']]))
    expect(next.rendered('home.org')).toBeNull()
    expect(new LastWritten(root).rendered('home.org')).toBeNull()
  })
})
