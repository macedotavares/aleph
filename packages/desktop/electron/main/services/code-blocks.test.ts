// Code blocks (C3, docs/plans/code-and-type.md): a code block's content is
// its code, as typed. Nothing in it is a link, so no scanner reads links out
// of it and nothing that rewrites links touches it; it goes by its first line
// where one line names it; and a template copy of one is one.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { addTag, createBlock, getBlock, getOrCreateDate, updateBlock } from './blocks.js'
import { resolveCanonicalTarget } from './canonical.js'
import { setCodeHeader } from './code-blocks.js'
import { readGraph } from '../../../test-support/graph-read.js'
import { countBlockMentions, getBlockReferences, getChildren, getUnlinkedMentions } from './placements.js'
import { setBlockKind } from './search.js'

const STAMP = '[2026-10-06 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const HOME = '00000000-0000-0000-0000-000000000008'
const ANA = 'c3000000-0000-4000-a000-000000000001'
const NOTE = 'c3000000-0000-4000-a000-000000000002'
const CODE = 'c3000000-0000-4000-a000-000000000003'
const SOLE = 'c3000000-0000-4000-a000-000000000004'
const TAG = 'c3000000-0000-4000-a000-000000000005'
const TEMPLATE_CODE = 'c3000000-0000-4000-a000-000000000006'

const CODE_TEXT = `# greet Ana\necho "[[id:${ANA}][Ana]]"`

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer(HOME)}` +
  `*** Ana\n${drawer(ANA)}` +
  `*** Lunch with [[id:${ANA}][Ana]]\n${drawer(NOTE)}` +
  `*** \n${drawer(CODE, ':KIND: code\n')}#+begin_src sh\n${CODE_TEXT}\n#+end_src\n` +
  `*** \n${drawer(SOLE, ':KIND: code\n')}#+begin_src\n[[id:${ANA}][Ana]]\n#+end_src\n` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
  `*** snippet\n${drawer(TAG)}` +
  `**** Template\n${drawer('c3000000-0000-4000-a000-000000000007', ':KIND: template\n')}` +
  `***** \n${drawer(TEMPLATE_CODE, ':KIND: code\n')}#+begin_src python\nprint(1)\n#+end_src\n`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-code-blocks-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('a code block in the index (C3)', () => {
  // backlog 01a1e692-b414: a day given a kind wrote a heading the files can't
  // place, and the trash file named the rows around it otherwise than a
  // full render.
  it('is no calendar year, month or day: they keep no kind', () => {
    withCtx((ctx) => {
      const { dayId, monthId, yearId } = getOrCreateDate(ctx, 2026, 10, 4)
      for (const id of [dayId, monthId, yearId]) {
        expect(() => setBlockKind(ctx, id, 'code')).toThrow(/keeps no kind/)
        expect(() => setBlockKind(ctx, id, 'search')).toThrow(/keeps no kind/)
        expect(getBlock(ctx, id).kind ?? null).toBeNull()
      }
    })
  })

  it('loads with its code, its kind and its header, and lists so', () => {
    withCtx((ctx) => {
      expect(getBlock(ctx, CODE)).toMatchObject({ kind: 'code', content: CODE_TEXT, codeHeader: 'sh' })
      expect(getBlock(ctx, SOLE).codeHeader).toBeUndefined()
      const row = getChildren(ctx, HOME).find(c => c.block.id === CODE)
      expect(row?.block).toMatchObject({ kind: 'code', codeHeader: 'sh' })
    })
  })

  it('is no mention, no stand-in and no wrapper of what its code names', () => {
    withCtx((ctx) => {
      expect(countBlockMentions(ctx, ANA)).toBe(1)
      const refs = getBlockReferences(ctx, ANA, 50, 0, 50, 0, 50, 0, null)
      expect(refs.mentionedIn.map(e => e.block.id)).toEqual([NOTE])
      expect(resolveCanonicalTarget(ctx.db, SOLE)).toBe(SOLE)
      // "Ana" in the code is no unlinked mention either.
      expect(getUnlinkedMentions(ctx, ANA, 50, 0).entries.map(e => e.block.id)).not.toContain(CODE)
    })
  })

  it('keeps its code as typed when saved', () => {
    withCtx((ctx) => {
      const code = `  [[id:${SOLE}][x]]  \n\n`
      updateBlock(ctx, CODE, code, null)
      expect(getBlock(ctx, CODE).content).toBe(code)
    })
  })

  it('keeps its code when a node it names is renamed', () => {
    withCtx((ctx) => {
      updateBlock(ctx, ANA, 'Ana Lima', null)
      expect(getBlock(ctx, NOTE).content).toBe(`Lunch with [[id:${ANA}][Ana Lima]]`)
      expect(getBlock(ctx, CODE).content).toBe(CODE_TEXT)
    })
  })

  it('draws no edge in the graph, and goes by its first line there', () => {
    withCtx((ctx) => {
      // A tag puts it in the graph, so its label shows.
      addTag(ctx, CODE, 'shell')
      const graph = readGraph(ctx)
      expect(graph.edges.filter(e => e.source === CODE || e.source === SOLE).map(e => e.kind)).toEqual(['supertag'])
      expect(graph.nodes.find(n => n.id === CODE)?.label).toBe('# greet Ana')
    })
  })

  it('goes by its first line in a clone placement written to the file', () => {
    withCtx((ctx) => {
      const other = createBlock(ctx, 'Elsewhere', null, HOME, 'zz').block.id
      ctx.db
        .prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, 0)')
        .run('c3000000-0000-4000-a000-0000000000ff', CODE, other, 'a0')
      const text = serializeWorkspace(ctx.db)
      expect(text).toContain(`**** [[id:${CODE}][# greet Ana]]\n`)
      expect(text).toContain(`:KIND: code\n:END:\n#+begin_src sh\n${CODE_TEXT}\n#+end_src\n`)
    })
  })
})

describe('a code block\'s kind and header', () => {
  it('sets a header, refused on a block that is not code', () => {
    withCtx((ctx) => {
      setCodeHeader(ctx, CODE, 'bash :results output')
      expect(getBlock(ctx, CODE).codeHeader).toBe('bash :results output')
      setCodeHeader(ctx, CODE, null)
      expect(getBlock(ctx, CODE).codeHeader).toBeUndefined()
      expect(() => setCodeHeader(ctx, NOTE, 'sh')).toThrow(/code block/)
    })
  })

  it('drops the header with the kind, and refuses code on a tag', () => {
    withCtx((ctx) => {
      setBlockKind(ctx, CODE, null)
      expect(getBlock(ctx, CODE)).toMatchObject({ kind: null })
      expect(getBlock(ctx, CODE).codeHeader).toBeUndefined()
      expect(() => setBlockKind(ctx, TAG, 'code')).toThrow(/tag/)
    })
  })

  it('makes a template copy a code block, which follows its source while unedited', () => {
    withCtx((ctx) => {
      const target = createBlock(ctx, 'A script', null, HOME, 'zz').block.id
      addTag(ctx, target, 'snippet')
      const copy = getChildren(ctx, target).find(c => c.block.content === 'print(1)')
      expect(copy?.block).toMatchObject({ kind: 'code', codeHeader: 'python' })
      const copyId = copy!.block.id

      setCodeHeader(ctx, TEMPLATE_CODE, 'python :session')
      expect(getBlock(ctx, copyId).codeHeader).toBe('python :session')
      updateBlock(ctx, TEMPLATE_CODE, 'print(1)\nprint(2)', null)
      expect(getBlock(ctx, copyId).content).toBe('print(1)\nprint(2)')

      // Out of code, the copy follows too: its code never sits in a plain row.
      setBlockKind(ctx, TEMPLATE_CODE, null)
      expect(getBlock(ctx, copyId).kind).toBeNull()
    })
  })

  it('never writes a line break into a plain row\'s heading', () => {
    withCtx((ctx) => {
      ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('one\ntwo', NOTE)
      expect(serializeWorkspace(ctx.db)).toContain('*** one two\n')
    })
  })
})
