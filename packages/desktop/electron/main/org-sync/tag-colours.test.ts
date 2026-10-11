// Tag colours through the loader (docs/plans/tag-colours.md): a file's
// `:COLOR:` lines load, every tag without one is assigned in placement
// order, and the assignment reaches the next save and holds from then on.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TAG_COLOR_NAMES } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { addTag, deleteTag } from '../services/blocks.js'
import { ensureTagColors, listTagColors } from '../services/tag-colors.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const LIBRARY = '00000000-0000-0000-0000-000000000002'
const TAGS = '00000000-0000-0000-0000-000000000004'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const STAMP = '[2026-09-29 Tue 23:40]'

/** The id of the n-th tag in a fixture, 1-based. */
function tagId(n: number): string {
  return `bb000000-0000-4000-a000-${String(n).padStart(12, '0')}`
}

/**
 * A workspace whose Tags hold the given tags, in that order, each with the
 * `:COLOR:` it names (or none), and one note in the Library.
 */
function workspace(tags: Array<[name: string, color?: string]>): string {
  const tagBlocks = tags
    .map(([name, color], i) =>
      `*** ${name}\n:PROPERTIES:\n:ID: ${tagId(i + 1)}\n:CREATED: ${STAMP}\n` +
      (color !== undefined ? `:COLOR: ${color}\n` : '') +
      ':END:\n',
    )
    .join('')
  return (
    `* Root\n:PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000001\n:CREATED: ${STAMP}\n:END:\n` +
    `** Library\n:PROPERTIES:\n:ID: ${LIBRARY}\n:CREATED: ${STAMP}\n:END:\n` +
    `*** A note\n:PROPERTIES:\n:ID: ${NOTE}\n:CREATED: ${STAMP}\n:END:\n` +
    `** Tags\n:PROPERTIES:\n:ID: ${TAGS}\n:CREATED: ${STAMP}\n:END:\n` +
    tagBlocks
  )
}

function withCtx<T>(text: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tagcolours-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, text)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The live tags' colours, in placement order. */
function colours(ctx: Ctx): string[] {
  return listTagColors(ctx).map(c => c.color)
}

const TWELVE: Array<[string]> = TAG_COLOR_NAMES.map((_, i) => [`tag${String(i + 1).padStart(2, '0')}`])

describe('the loader', () => {
  it("keeps a file's colours", () => {
    const list = withCtx(workspace([['pessoa', 'teal'], ['lugar', 'pink']]), listTagColors)
    expect(list).toEqual([
      { tagId: tagId(1), tag: 'pessoa', color: 'teal' },
      { tagId: tagId(2), tag: 'lugar', color: 'pink' },
    ])
  })

  it('gives twelve tags twelve distinct colours, in placement order', () => {
    expect(withCtx(workspace(TWELVE), colours)).toEqual([...TAG_COLOR_NAMES])
  })

  it('skips the colours already taken and continues after the last seen', () => {
    // `b` holds teal. `a` takes the first free name; after teal the walk
    // goes on from magenta, so `c` and `d` take magenta and red.
    expect(withCtx(workspace([['a'], ['b', 'teal'], ['c'], ['d']]), colours)).toEqual([
      'neutral',
      'teal',
      'magenta',
      'red',
    ])
  })

  it('repeats the least-used hue once the twelve are taken', () => {
    const list = withCtx(workspace([...TWELVE, ['tag13'], ['tag14']]), colours)
    expect(list.slice(0, 12)).toEqual([...TAG_COLOR_NAMES])
    // After aqua the walk wraps to the neutral, then purple.
    expect(list.slice(12)).toEqual(['neutral', 'purple'])
  })

  it('reads a name outside the twelve as unset', () => {
    const [list, text] = withCtx(workspace([['a', 'salmon'], ['b', 'Teal']]), ctx => [colours(ctx), serializeWorkspace(ctx.db)])
    expect(list).toEqual(['neutral', 'purple'])
    expect(text).not.toContain('salmon')
    expect(text).not.toContain(':COLOR: Teal')
  })

  it("reads the first palette's retired names as their Carbon replacement", () => {
    const [list, text] = withCtx(workspace([['a', 'rose'], ['b', 'violet']]), ctx => [colours(ctx), serializeWorkspace(ctx.db)])
    expect(list).toEqual(['pink', 'purple'])
    // The next save writes the current names; the retired ones are gone.
    expect(text).toContain(':COLOR: pink\n')
    expect(text).toContain(':COLOR: purple\n')
    expect(text).not.toContain('rose')
    expect(text).not.toContain('violet')
  })

  it('writes the assigned names on the first save, and a reload assigns nothing', () => {
    const [first, assignedAgain, second] = withCtx(workspace([['a'], ['b', 'teal'], ['c']]), (ctx) => {
      const text = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, text)
      return [text, ensureTagColors(ctx.db), serializeWorkspace(ctx.db)] as const
    })
    expect(first).toContain(`*** a\n:PROPERTIES:\n:ID: ${tagId(1)}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:COLOR: neutral\n:END:\n`)
    expect(first).toContain(':COLOR: teal\n')
    expect(first).toContain(':COLOR: magenta\n')
    expect(assignedAgain).toBe(0)
    expect(second).toBe(first)
  })

  it('leaves a trashed tag out of the count', () => {
    withCtx(workspace(TWELVE), (ctx) => {
      deleteTag(ctx, 'tag05')
      expect(colours(ctx)).not.toContain('magenta')
      // The next tag takes the colour nothing live holds, whatever the cursor.
      addTag(ctx, NOTE, 'tag13')
      expect(colours(ctx).at(-1)).toBe('magenta')
      // The trashed tag keeps its row, for undo.
      expect(ctx.db.prepare('SELECT color FROM tag_colors WHERE tag_id = ?').pluck().get(tagId(5))).toBe('magenta')
      expect(serializeWorkspace(ctx.db)).not.toContain('tag05')
    })
  })
})
