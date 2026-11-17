// The Library is a node's home (docs/plans/library-home-clones.md).
//
// D1: once a node is filed, its full heading is written in the Library and
// its other places are link lines, and a second save changes nothing. A link
// line keeps its scheme across a reload. D3: the Library entry stays out of
// reference counts, "Cloned in" and "Mentioned in". D4: a node with two or
// more places outside the Library is a clone in every one of them.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { createBlock, createLinkTarget, getPlaceCount, getReferenceCount, searchBlocks, updateBlock } from './blocks.js'
import type { Ctx } from './context.js'
import { deleteRendering } from './delete-rendering.js'
import { buildAncestorPaths, convertToClone, getBlockReferences, getChildren, isClonePlacement, pinBlock, reifyPlacementToWrapper } from './placements.js'
import { withoutPropertyDrawers } from '../org-sync/test-support.js'

const STAMP = '[2026-09-27 Sun 09:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const CALENDAR = '00000000-0000-0000-0000-000000000003'
const HOME = '00000000-0000-0000-0000-000000000008'
const ALICE = 'lh000000-0000-4000-a000-000000000001'
const CAROL = 'lh000000-0000-4000-a000-000000000002'
const BOB = 'lh000000-0000-4000-a000-000000000003'
const ERIKA = 'lh000000-0000-4000-a000-000000000004'
const DORA = 'lh000000-0000-4000-a000-000000000005'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

// Written before the Library was a home: every tagged node in full where the
// user wrote it, none of them in the Library yet. Alice is in Home with a
// child of her own, and @-mentioned in a meeting; Bob, tagged too, mentions
// her; Carol is in Home only; Erika sits under a day, after the Library in
// the file (the `elsa marchesi` shape). Dora, untagged, is in Home and
// @-mentioned in the meeting.
const SOURCE = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Alice  :person:
${drawer(ALICE)}**** her own child
*** Meeting
**** [[ref:${ALICE}][Alice]]
**** [[ref:${DORA}][Dora]]
*** Carol  :person:
${drawer(CAROL)}*** Bob knows [[id:${ALICE}][Alice]]  :person:
${drawer(BOB)}*** Dora
${drawer(DORA)}** Library
${drawer(LIBRARY)}** Calendar
${drawer(CALENDAR)}*** 2026
**** 2026-09 September
***** 2026-09-27 Sunday
****** Erika  :person:
${drawer(ERIKA)}******* what she said
`

function withCtx<T>(fn: (ctx: Ctx) => T, source = SOURCE): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-library-home-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const idOf = (ctx: Ctx, content: string) =>
  ctx.db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().get(content) as string

const placementUnder = (ctx: Ctx, blockId: string, parentId: string) =>
  ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(blockId, parentId) as string

const isReferenceUnder = (ctx: Ctx, blockId: string, parentId: string) =>
  ctx.db
    .prepare('SELECT is_reference FROM placements WHERE block_id = ? AND parent_id = ?')
    .pluck()
    .get(blockId, parentId) as number

describe('the writer', () => {
  const first = withCtx(ctx => serializeWorkspace(ctx.db))

  it("writes a filed node's full heading in the Library, and link lines elsewhere", () => {
    const library = first.slice(first.indexOf('** Library'), first.indexOf('** Calendar'))
    expect(withoutPropertyDrawers(library)).toContain('*** Alice  :person:\n**** her own child\n')
    expect(withoutPropertyDrawers(library)).toContain('*** Erika  :person:\n**** what she said\n')
    expect(withoutPropertyDrawers(first)).toContain(`** Home\n*** [[id:${ALICE}][Alice]]\n*** Meeting\n`)
    expect(withoutPropertyDrawers(first)).toContain(`***** 2026-09-27 Sunday\n****** [[id:${ERIKA}][Erika]]\n`)
  })

  it('writes the same file on the next save', () => {
    const second = withCtx(ctx => serializeWorkspace(ctx.db), first)
    expect(second).toBe(first)
  })

  it("keeps each link line's scheme, so a reload tells the node's own row from a clone", () => {
    withCtx(ctx => {
      expect(first).toContain(`**** [[ref:${ALICE}][Alice]]\n`)
      expect(isReferenceUnder(ctx, ALICE, HOME)).toBe(0)
      expect(isReferenceUnder(ctx, ALICE, idOf(ctx, 'Meeting'))).toBe(1)
      expect(getChildren(ctx, ALICE).map(c => c.block.content)).toEqual(['her own child'])
    }, first)
  })
})

describe('the Library entry in counts and lists', () => {
  it("leaves a node's reference count", () => {
    withCtx(ctx => {
      // Carol: Home, and her Library entry.
      expect(getReferenceCount(ctx, CAROL)).toBe(1)
      expect(getChildren(ctx, HOME).find(c => c.block.id === CAROL)?.referenceCount).toBe(1)
      expect(getChildren(ctx, LIBRARY).find(c => c.block.id === CAROL)?.referenceCount).toBe(1)
      // Alice: Home, the meeting, and Bob's mention.
      expect(getReferenceCount(ctx, ALICE)).toBe(3)
      expect(getChildren(ctx, HOME).find(c => c.block.id === ALICE)?.referenceCount).toBe(3)
    })
  })

  it('leaves the places an edit reaches, so one place besides it is no warning', () => {
    withCtx((ctx) => {
      // Carol: Home, and her Library entry.
      expect(getPlaceCount(ctx, CAROL)).toBe(1)
      // Alice: Home and the meeting, and her Library entry.
      expect(getPlaceCount(ctx, ALICE)).toBe(2)
    })
  })

  it('leaves a pin out of the places an edit reaches, as the clone rule does', () => {
    withCtx((ctx) => {
      // Carol, pinned: Home, her Library entry, and her pin under Favorites.
      pinBlock(ctx, CAROL)
      expect(getPlaceCount(ctx, CAROL)).toBe(1)
      expect(getChildren(ctx, HOME).find(c => c.block.id === CAROL)?.isClone).toBe(false)
    })
  })

  it('leaves "Cloned in"', () => {
    withCtx(ctx => {
      const refs = getBlockReferences(ctx, ALICE, 50, 0, 50, 0, 50, 0, null)
      const parents = refs.clonedIn.map(e => e.parent.block.id)
      expect(parents).toContain(idOf(ctx, 'Meeting'))
      expect(parents).not.toContain(LIBRARY)
    })
  })

  it('leaves "Mentioned in": a filed block that mentions the node is listed once', () => {
    withCtx(ctx => {
      const refs = getBlockReferences(ctx, ALICE, 50, 0, 50, 0, 50, 0, null)
      expect(refs.mentionedIn.map(e => [e.block.id, e.placement.parentId])).toEqual([[BOB, HOME]])
    })
  })

  it('lists a block that mentions the node from two places, each place once', () => {
    // Bob is cloned into the meeting too. Counting his places once for both
    // rows bound a statement short of values, and the whole panel failed.
    const source = SOURCE.replace(`**** [[ref:${DORA}][Dora]]\n`, `**** [[ref:${DORA}][Dora]]\n**** [[ref:${BOB}][Bob]]\n`)
    withCtx(ctx => {
      const refs = getBlockReferences(ctx, ALICE, 50, 0, 50, 0, 50, 0, null)
      expect(refs.mentionedIn.map(e => [e.block.id, e.placement.parentId])).toEqual(
        expect.arrayContaining([[BOB, HOME], [BOB, idOf(ctx, 'Meeting')]]),
      )
      expect(refs.mentionedInTotal).toBe(2)
    }, source)
  })
})

describe('the clone rule', () => {
  it('makes every place outside the Library a clone once there are two, the row where it was written included', () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, HOME))).toBe(true)
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, meeting))).toBe(true)
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, LIBRARY))).toBe(false)
      // The rows the outline lists carry the same answer.
      expect(getChildren(ctx, HOME).find(c => c.block.id === ALICE)?.isClone).toBe(true)
      expect(getChildren(ctx, meeting).find(c => c.block.id === ALICE)?.isClone).toBe(true)
      expect(getChildren(ctx, LIBRARY).find(c => c.block.id === ALICE)?.isClone).toBe(false)
    })
  })

  // A wrapper counts while it draws as a pill, with nothing under it; once a
  // child is typed under it, it is a plain row holding a link, and no place
  // (docs/plans/clones-pills-links.md, decision 2). Filing still counts it.
  it("counts a place that became a wrapper while it has no children, and not after", () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      const wrapper = reifyPlacementToWrapper(ctx, placementUnder(ctx, ALICE, meeting))
      expect(placementUnder(ctx, ALICE, meeting)).toBeUndefined()
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, HOME))).toBe(true)
      const child = createBlock(ctx, 'what she said', null, wrapper.block.id, 'a0')
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, HOME))).toBe(false)
      expect(getChildren(ctx, HOME).find(c => c.block.id === ALICE)?.isClone).toBe(false)
      // Filing counts the wrapper: she keeps her Library entry.
      expect(placementUnder(ctx, ALICE, LIBRARY)).toBeDefined()
      // Its last child gone, the wrapper counts again.
      deleteRendering(ctx, child.placement.id)
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, HOME))).toBe(true)
    })
  })

  it("keeps an untagged node in the Library when its other place became a wrapper with children", () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      const wrapper = reifyPlacementToWrapper(ctx, placementUnder(ctx, DORA, meeting))
      createBlock(ctx, 'what she said', null, wrapper.block.id, 'a0')
      expect(placementUnder(ctx, DORA, LIBRARY)).toBeDefined()
      expect(isClonePlacement(ctx, placementUnder(ctx, DORA, HOME))).toBe(false)
    })
  })

  it('leaves a node with one place outside the Library the node, there and in the Library', () => {
    withCtx(ctx => {
      expect(isClonePlacement(ctx, placementUnder(ctx, CAROL, HOME))).toBe(false)
      expect(getChildren(ctx, HOME).find(c => c.block.id === CAROL)?.isClone).toBe(false)
      expect(getChildren(ctx, LIBRARY).find(c => c.block.id === CAROL)?.isClone).toBe(false)
    })
  })

  it("keeps a definition the node under Properties, and its Fields binding a clone", () => {
    const TAGS = '00000000-0000-0000-0000-000000000004'
    const PROPERTIES = '00000000-0000-0000-0000-000000000005'
    const STATUS = 'lh000000-0000-4000-a000-000000000011'
    const FIELDS = 'lh000000-0000-4000-a000-000000000012'
    const source = `* Root
${drawer(ROOT)}** Library
${drawer(LIBRARY)}** Tags
${drawer(TAGS)}*** task
**** Fields
:PROPERTIES:
:ID: ${FIELDS}
:CREATED: ${STAMP}
:KIND: fields
:END:
***** [[ref:${STATUS}][status]]
** Properties
${drawer(PROPERTIES)}*** status
:PROPERTIES:
:ID: ${STATUS}
:CREATED: ${STAMP}
:TYPE: free
:MULTI: false
:END:
`
    withCtx(ctx => {
      expect(isClonePlacement(ctx, placementUnder(ctx, STATUS, PROPERTIES))).toBe(false)
      expect(isClonePlacement(ctx, placementUnder(ctx, STATUS, FIELDS))).toBe(true)
    }, source)
  })
})

describe('a clone made by an @-mention', () => {
  const inLibrary = (ctx: Ctx, blockId: string) => placementUnder(ctx, blockId, LIBRARY) !== undefined

  it("is a clone as a node's only place, and the node keeps its Library entry", () => {
    const text = withCtx(ctx => {
      const made = createLinkTarget(ctx, 'Zeferino')
      const row = createBlock(ctx, `[[id:${made.block.id}][Zeferino]]`, null, HOME, 'z9')
      const clone = convertToClone(ctx, row.placement.id, made.block.id)
      expect(clone.isClone).toBe(true)
      expect(isClonePlacement(ctx, clone.placement.id)).toBe(true)
      expect(inLibrary(ctx, made.block.id)).toBe(true)
      return serializeWorkspace(ctx.db)
    })
    // The same after a save and a reload.
    withCtx(ctx => {
      const id = idOf(ctx, 'Zeferino')
      expect(inLibrary(ctx, id)).toBe(true)
      expect(isClonePlacement(ctx, placementUnder(ctx, id, HOME))).toBe(true)
    }, text)
  })

  it('stays a clone when the row where the node was written goes', () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      expect(deleteRendering(ctx, placementUnder(ctx, DORA, HOME))).toMatchObject({ kind: 'detached' })
      expect(inLibrary(ctx, DORA)).toBe(true)
      expect(isClonePlacement(ctx, placementUnder(ctx, DORA, meeting))).toBe(true)
    })
  })
})

// docs/plans/library-out-of-paths.md, §5.
describe('a pin goes with the node\'s last place', () => {
  const FAVORITES = '00000000-0000-0000-0000-000000000006'
  const pinned = (ctx: Ctx, blockId: string) => placementUnder(ctx, blockId, FAVORITES) !== undefined

  it('takes the pin off a tagged node left in the Library alone, and says so for the undo', () => {
    withCtx(ctx => {
      // A mention keeps Carol, tagged, from the Trash (2026-11-14).
      createBlock(ctx, `ask [[id:${CAROL}][Carol]]`, null, HOME, 'zz')
      const pin = pinBlock(ctx, CAROL)
      const done = deleteRendering(ctx, placementUnder(ctx, CAROL, HOME))
      expect(done).toEqual({
        kind: 'detached', isReference: false, unpinned: { placementId: pin.id, position: pin.position }, staysNamed: { values: 0, mentions: 1 },
      })
      expect(pinned(ctx, CAROL)).toBe(false)
      expect(placementUnder(ctx, CAROL, LIBRARY)).toBeDefined()
    })
  })

  it('keeps the pin while another place remains', () => {
    withCtx(ctx => {
      pinBlock(ctx, ALICE)
      expect(deleteRendering(ctx, placementUnder(ctx, ALICE, HOME))).toMatchObject({ kind: 'detached', unpinned: null })
      expect(pinned(ctx, ALICE)).toBe(true)
    })
  })

  it('files an untagged link target in the Library once the pin is off', () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      createBlock(ctx, `ask [[id:${DORA}][Dora]]`, null, HOME, 'zz')
      pinBlock(ctx, DORA)
      deleteRendering(ctx, placementUnder(ctx, DORA, HOME))
      expect(pinned(ctx, DORA)).toBe(true)
      const done = deleteRendering(ctx, placementUnder(ctx, DORA, meeting))
      expect(done).toMatchObject({ kind: 'detached', unpinned: { position: expect.any(String) } })
      expect(pinned(ctx, DORA)).toBe(false)
      expect(placementUnder(ctx, DORA, LIBRARY)).toBeDefined()
    })
  })

  it('leaves the pin of a node the delete trashes to the trash, as before', () => {
    withCtx(ctx => {
      const plain = createBlock(ctx, 'a passing thought', null, HOME, 'zz').block.id
      pinBlock(ctx, plain)
      expect(deleteRendering(ctx, placementUnder(ctx, plain, HOME))).toEqual({ kind: 'trashed' })
    })
  })
})

// docs/plans/library-out-of-paths.md, §3.
describe('a path shown beside a node', () => {
  const path = (ctx: Ctx, parentId: string) => buildAncestorPaths(ctx, [parentId]).get(parentId)?.map(a => a.blockId)

  it('walks through the place outside the Library, where the user put the node', () => {
    withCtx(ctx => {
      // Alice is in Home and has her Library entry: her child reads Home › Alice.
      expect(path(ctx, ALICE)).toEqual([HOME, ALICE])
    })
  })

  it('walks through the Library when that is the only place', () => {
    withCtx(ctx => {
      const made = createLinkTarget(ctx, 'Zeferino')
      expect(path(ctx, made.block.id)).toEqual([LIBRARY, made.block.id])
    })
  })

  it("starts a search hit's path where the node lives, past its Library entry", () => {
    withCtx(ctx => {
      const hit = searchBlocks(ctx, 'Carol').find(h => h.block.id === CAROL)
      // The hit is still her canonical row, the Library entry; its path is Home.
      expect(hit?.placement.parentId).toBe(LIBRARY)
      expect(hit?.ancestors?.map(a => a.blockId)).toEqual([HOME])
    })
  })

  it('never walks through a pin', () => {
    withCtx(ctx => {
      pinBlock(ctx, CAROL)
      expect(path(ctx, CAROL)).toEqual([HOME, CAROL])
    })
  })
})

// TASKS.md, Outliner, 2026-10-18: a clipping's row typed beside became a
// block holding the link and the text, and the clipping filed in the
// Library; the row brought back to the link alone was left a clone, its
// home in the Library and a `[[ref:…]]` line where it was. Brought back, the
// row is the node's own place again, as before the typing.
describe("a node's own row typed beside, then brought back to its link alone", () => {
  const EMA = 'lh000000-0000-4000-a000-000000000021'
  const FIA = 'lh000000-0000-4000-a000-000000000022'
  const source = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Ema
${drawer(EMA)}**** her own child
*** Fia  :person:
${drawer(FIA)}*** Meeting
** Library
${drawer(LIBRARY)}`

  const typeBeside = (ctx: Ctx, nodeId: string, label: string) => {
    const wrapper = reifyPlacementToWrapper(ctx, placementUnder(ctx, nodeId, HOME))
    updateBlock(ctx, wrapper.block.id, `[[id:${nodeId}][${label}]] and more`, null)
    return wrapper
  }

  it('puts an untagged node back in its place, out of the Library', () => {
    withCtx(ctx => {
      const wrapper = typeBeside(ctx, EMA, 'Ema')
      expect(placementUnder(ctx, EMA, LIBRARY)).toBeDefined()
      updateBlock(ctx, wrapper.block.id, `[[id:${EMA}][Ema]]`, null)
      convertToClone(ctx, wrapper.placement.id, EMA)
      expect(isReferenceUnder(ctx, EMA, HOME)).toBe(0)
      expect(isClonePlacement(ctx, placementUnder(ctx, EMA, HOME))).toBe(false)
      expect(placementUnder(ctx, EMA, LIBRARY)).toBeUndefined()
      expect(getChildren(ctx, EMA).map(c => c.block.content)).toEqual(['her own child'])
    }, source)
  })

  it('leaves a tagged node its Library home, its row its own place, not a clone', () => {
    withCtx(ctx => {
      const wrapper = typeBeside(ctx, FIA, 'Fia')
      updateBlock(ctx, wrapper.block.id, `[[id:${FIA}][Fia]]`, null)
      convertToClone(ctx, wrapper.placement.id, FIA)
      expect(isReferenceUnder(ctx, FIA, HOME)).toBe(0)
      expect(isClonePlacement(ctx, placementUnder(ctx, FIA, HOME))).toBe(false)
      expect(placementUnder(ctx, FIA, LIBRARY)).toBeDefined()
    }, source)
  })

  it('keeps a mention brought to its link alone a clone (D5)', () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      const row = createBlock(ctx, `[[id:${EMA}][Ema]]`, null, meeting, 'a0')
      convertToClone(ctx, row.placement.id, EMA)
      expect(isReferenceUnder(ctx, EMA, HOME)).toBe(0)
      expect(isReferenceUnder(ctx, EMA, meeting)).toBe(1)
    }, source)
  })
})
