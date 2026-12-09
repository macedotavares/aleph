// The Library is a node's home (docs/plans/library-home-clones.md).
//
// D1: once a node is filed, its full heading is written in the Library and
// its other places are link lines, and a second save changes nothing. A link
// line keeps its scheme across a reload. D3: the Library entry stays out of
// reference counts, "Cloned in" and "Mentioned in". D4, as
// docs/plans/exact-clones.md has it (revised 2026-11-19): a node with two or
// more places outside the Library, a field that holds it among them, is a
// clone in every one of its rows, and its only place is the node, whatever
// made it.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { getPlaceCount, getReferenceCount } from './block-reads.js'
import { addTag } from './tag-edits.js'
import { createBlock, updateBlock } from './block-edits.js'
import { removePropertyValue } from './block-properties.js'
import { readTaggedWindow } from './tagged-window.js'
import { searchBlocks } from './block-search.js'
import { createLinkTarget } from './mention-links.js'
import type { Ctx } from './context.js'
import { deleteRendering } from './delete-rendering.js'
import { convertToClone, reifyPlacementToWrapper } from './clones.js'
import { createPlacement } from './placement-edits.js'
import { pinBlock } from './favorites.js'
import { getBlockReferences } from './references.js'
import { getChildren } from './child-rows.js'
import { isClonePlacement, linkRowCloneOf } from './complete-rows.js'
import { buildAncestorPaths } from './ancestor-paths.js'
import { withoutPropertyDrawers } from '../org-sync/test-support.js'
import { present } from '@aleph/shared'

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
const hasPlacementUnder = (ctx: Ctx, blockId: string, parentId: string) =>
  ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(blockId, parentId) !== undefined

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

  // A link alone on a row is a place of its node while nothing is under it;
  // once a row is nested under it, it is a row of its own that mentions the
  // node: round, no place (your answer of 2026-11-19, restoring
  // clones-pills-links.md's decision 2). Filing still counts it.
  it('counts a link alone on a row while nothing is under it, and not after', () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      const wrapper = reifyPlacementToWrapper(ctx, placementUnder(ctx, ALICE, meeting))
      expect(placementUnder(ctx, ALICE, meeting)).toBeUndefined()
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, HOME))).toBe(true)
      expect(linkRowCloneOf(ctx, wrapper.block.id, ALICE)).toBe(ALICE)
      const child = createBlock(ctx, 'what she said', null, wrapper.block.id, 'a0')
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, HOME))).toBe(false)
      expect(getChildren(ctx, HOME).find(c => c.block.id === ALICE)?.isClone).toBe(false)
      expect(getChildren(ctx, meeting).find(c => c.block.id === wrapper.block.id)?.isClone).toBe(false)
      expect(placementUnder(ctx, ALICE, LIBRARY)).toBeDefined()
      // Its last row gone, it counts again.
      deleteRendering(ctx, child.placement.id)
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, HOME))).toBe(true)
    })
  })

  it('counts no link alone on a row that has a tag of its own', () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      const wrapper = reifyPlacementToWrapper(ctx, placementUnder(ctx, ALICE, meeting))
      addTag(ctx, wrapper.block.id, 'followup')
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, HOME))).toBe(false)
    })
  })

  it("keeps an untagged node in the Library when its other place became a link with rows under it", () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      const wrapper = reifyPlacementToWrapper(ctx, placementUnder(ctx, DORA, meeting))
      createBlock(ctx, 'what she said', null, wrapper.block.id, 'a0')
      expect(placementUnder(ctx, DORA, LIBRARY)).toBeDefined()
      expect(isClonePlacement(ctx, placementUnder(ctx, DORA, HOME))).toBe(false)
      // A second link alone, being typed elsewhere, would make it two.
      expect(linkRowCloneOf(ctx, 'lh000000-0000-4000-a000-0000000000ff', DORA)).toBe(DORA)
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

// A listing shows a node as its rows show it (your answer of 2026-11-19): a
// node listed through its Library entry takes the diamond while its rows are
// clones; the Library's own page keeps its entries round.
describe('a listing', () => {
  it("follows the node: Alice, in two places, draws as a clone in a tag's page; Carol, in one, doesn't", () => {
    withCtx(ctx => {
      const rows = readTaggedWindow(ctx, 'person', 0, 200).rows
      const alice = present(rows.find(r => r.block.id === ALICE))
      expect(alice.placement.parentId).toBe(LIBRARY)
      expect(alice.isClone).toBe(true)
      expect(rows.find(r => r.block.id === CAROL)?.isClone).toBe(false)
      expect(getChildren(ctx, LIBRARY).find(c => c.block.id === ALICE)?.isClone).toBe(false)
    })
  })
})

// A row made with @ alone on a row is the node while it is its only place,
// and a clone once the node has another; it is no home, so an untagged node
// whose only place it is keeps its Library entry, which the row's
// `[[ref:…]]` line carries across a reload (your answers of 2026-11-19,
// docs/plans/exact-clones.md, revised).
describe('a row made with @', () => {
  const inLibrary = (ctx: Ctx, blockId: string) => hasPlacementUnder(ctx, blockId, LIBRARY)

  // A link to a node in no other place is a link, and stays one (your words
  // of 2026-11-19: "i want it to *be* a link!", exact-clones.md, decision 9).
  it('is a link while its node is in no other place, and an untagged node keeps its Library entry', () => {
    const text = withCtx(ctx => {
      const made = createLinkTarget(ctx, 'Zeferino')
      const row = createBlock(ctx, `[[id:${made.block.id}][Zeferino]]`, null, HOME, 'z9')
      expect(() => convertToClone(ctx, row.placement.id, made.block.id)).toThrow('stays a link')
      expect(linkRowCloneOf(ctx, row.block.id, made.block.id)).toBeNull()
      const shown = getChildren(ctx, HOME).find(c => c.placement.id === row.placement.id)
      expect(shown?.block.id).toBe(row.block.id)
      expect(shown?.isClone).toBe(false)
      expect(inLibrary(ctx, made.block.id)).toBe(true)
      // Rows nested under it are its own: a row that mentions the node.
      createBlock(ctx, 'his own row', null, row.block.id, 'a0')
      return { text: serializeWorkspace(ctx.db), id: made.block.id }
    })
    expect(text.text).not.toContain(`[[ref:${text.id}`)
    // The same after a save and a reload: the load leaves it a link.
    withCtx(ctx => {
      const id = idOf(ctx, 'Zeferino')
      expect(inLibrary(ctx, id)).toBe(true)
      expect(placementUnder(ctx, id, HOME)).toBeUndefined()
      const link = present(getChildren(ctx, HOME).find(c => c.block.content === `[[id:${id}][Zeferino]]`))
      expect(getChildren(ctx, link.block.id).map(c => c.block.content)).toEqual(['his own row'])
      expect(getChildren(ctx, id)).toEqual([])
    }, text.text)
  })

  it('stays a link at a load while its node is in no other place', () => {
    const text = withCtx(ctx => {
      const made = createLinkTarget(ctx, 'Zeferino')
      createBlock(ctx, `[[id:${made.block.id}][Zeferino]]`, null, HOME, 'z9')
      return serializeWorkspace(ctx.db)
    })
    withCtx(ctx => {
      const id = idOf(ctx, 'Zeferino')
      expect(placementUnder(ctx, id, HOME)).toBeUndefined()
      expect(getChildren(ctx, HOME).some(c => c.block.content === `[[id:${id}][Zeferino]]`)).toBe(true)
      expect(inLibrary(ctx, id)).toBe(true)
    }, text)
  })

  it('is a clone once its node has another place, and a link to it draws as one', () => {
    withCtx(ctx => {
      const made = createLinkTarget(ctx, 'Zeferino')
      const first = createBlock(ctx, `[[id:${made.block.id}][Zeferino]]`, null, HOME, 'z9')
      expect(() => convertToClone(ctx, first.placement.id, made.block.id)).toThrow('stays a link')
      const meeting = idOf(ctx, 'Meeting')
      // The first link is a place of the node: the second is a clone.
      const second = convertToClone(ctx, createBlock(ctx, `[[id:${made.block.id}][Zeferino]]`, null, meeting, 'z9').placement.id, made.block.id)
      expect(isClonePlacement(ctx, second.placement.id)).toBe(true)
      expect(linkRowCloneOf(ctx, first.block.id, made.block.id)).toBe(made.block.id)
      // And the first becomes one as it's left.
      const firstClone = convertToClone(ctx, first.placement.id, made.block.id)
      expect(isClonePlacement(ctx, firstClone.placement.id)).toBe(true)
      expect(inLibrary(ctx, made.block.id)).toBe(true)
    })
  })

  it('is the node, round, once the row where the node was written goes, and keeps it in the Library', () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      expect(deleteRendering(ctx, placementUnder(ctx, DORA, HOME))).toMatchObject({ kind: 'detached' })
      expect(inLibrary(ctx, DORA)).toBe(true)
      expect(isReferenceUnder(ctx, DORA, meeting)).toBe(1)
      expect(isClonePlacement(ctx, placementUnder(ctx, DORA, meeting))).toBe(false)
    })
  })

  it('is a tagged node once the row where the node was written goes, which keeps its Library home', () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      deleteRendering(ctx, placementUnder(ctx, ALICE, HOME))
      expect(inLibrary(ctx, ALICE)).toBe(true)
      expect(isClonePlacement(ctx, placementUnder(ctx, ALICE, meeting))).toBe(false)
      expect(getChildren(ctx, meeting).find(c => c.block.id === ALICE)?.isClone).toBe(false)
    })
  })

  it('leaves a typed row its node\'s home: down to it, the node leaves the Library', () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      expect(inLibrary(ctx, DORA)).toBe(true)
      deleteRendering(ctx, placementUnder(ctx, DORA, meeting))
      expect(inLibrary(ctx, DORA)).toBe(false)
      expect(isClonePlacement(ctx, placementUnder(ctx, DORA, HOME))).toBe(false)
    })
  })
})

// A field that holds a node is one of its places, as a row is (your answers
// of 2026-11-19): for its rows' bullet and behaviour, and beside each value.
// It files nothing.
describe('a field that holds a node', () => {
  const PROPERTIES = '00000000-0000-0000-0000-000000000005'
  const AUTHOR = 'lh000000-0000-4000-a000-000000000021'
  const BOOK = 'lh000000-0000-4000-a000-000000000022'
  const ANTOINE = 'lh000000-0000-4000-a000-000000000023'
  const READER = 'lh000000-0000-4000-a000-000000000024'
  const WRITER = 'lh000000-0000-4000-a000-000000000025'
  // A book whose autor, Antoine, is named nowhere else; Carol, one row in
  // Home, read it (\`leitor\`); Writer, untagged, one row in Home, is the
  // book's other autor.
  const source = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Carol  :person:
${drawer(CAROL)}*** Writer
${drawer(WRITER)}** Library
${drawer(LIBRARY)}*** O Principezinho  :livro:
:PROPERTIES:
:ID: ${BOOK}
:CREATED: ${STAMP}
:autor: [[id:${ANTOINE}][Antoine de Saint-Exupéry]]
:autor+: [[id:${WRITER}][Writer]]
:leitor: [[id:${CAROL}][Carol]]
:END:
*** Antoine de Saint-Exupéry
${drawer(ANTOINE)}** Properties
${drawer(PROPERTIES)}*** autor
:PROPERTIES:
:ID: ${AUTHOR}
:CREATED: ${STAMP}
:TYPE: free
:MULTI: t
:VALUES: nodes
:END:
*** leitor
:PROPERTIES:
:ID: ${READER}
:CREATED: ${STAMP}
:TYPE: free
:MULTI: false
:VALUES: nodes
:END:
`

  it('makes a node with one row a clone on that row, and its value a clone beside it', () => {
    withCtx(ctx => {
      expect(getPlaceCount(ctx, CAROL)).toBe(2)
      expect(isClonePlacement(ctx, placementUnder(ctx, CAROL, HOME))).toBe(true)
      expect(getChildren(ctx, HOME).find(c => c.block.id === CAROL)?.isClone).toBe(true)
      expect(getChildren(ctx, HOME).find(c => c.block.id === CAROL)?.facts?.places).toBe(2)
    }, source)
  })

  it("leaves a node named in one field and nowhere else round beside it, its Library entry left out", () => {
    withCtx(ctx => {
      expect(placementUnder(ctx, ANTOINE, LIBRARY)).toBeDefined()
      expect(getPlaceCount(ctx, ANTOINE)).toBe(1)
    }, source)
  })

  // Your answer of 2026-11-19: a field holding a row that exists elsewhere
  // is a clone, and goes in the Library; a value typed in its field for the
  // first time files nothing.
  it('files an untagged node with one row and a field, and lets it go with the field', () => {
    withCtx(ctx => {
      expect(placementUnder(ctx, WRITER, LIBRARY)).toBeDefined()
      expect(isClonePlacement(ctx, placementUnder(ctx, WRITER, HOME))).toBe(true)
      const value = ctx.db.prepare(
        'SELECT v.id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND v.ref_block_id = ?',
      ).pluck().get(BOOK, WRITER) as string
      removePropertyValue(ctx, value)
      expect(placementUnder(ctx, WRITER, LIBRARY)).toBeUndefined()
      expect(isClonePlacement(ctx, placementUnder(ctx, WRITER, HOME))).toBe(false)
    }, source)
  })

  it('files nothing for a value typed in its field, which no row holds', () => {
    const withTyped = source.replace(':leitor: [[id:', ':editora: Gallimard\n:leitor: [[id:')
    withCtx(ctx => {
      const typed = ctx.db.prepare(
        "SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND bp.key = 'editora'",
      ).pluck().get(BOOK) as string
      expect(typed).toBeTruthy()
      expect(placementUnder(ctx, typed, LIBRARY)).toBeUndefined()
      expect(getPlaceCount(ctx, typed)).toBe(1)
    }, withTyped)
  })

  it('turns its row round again once the field lets it go, and counts no field on a holder in the Trash', () => {
    withCtx(ctx => {
      const value = ctx.db.prepare(
        'SELECT v.id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND v.ref_block_id = ?',
      ).pluck().get(BOOK, CAROL) as string
      ctx.db.prepare('DELETE FROM block_property_values WHERE id = ?').run(value)
      expect(getPlaceCount(ctx, CAROL)).toBe(1)
      expect(isClonePlacement(ctx, placementUnder(ctx, CAROL, HOME))).toBe(false)
      ctx.db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run(BOOK)
      expect(getPlaceCount(ctx, WRITER)).toBe(1)
      expect(isClonePlacement(ctx, placementUnder(ctx, WRITER, HOME))).toBe(false)
    }, source)
  })

  it("keeps an option's own row under its Options plain, however many fields hold it", () => {
    const STATE = 'lh000000-0000-4000-a000-000000000031'
    const OPTIONS = 'lh000000-0000-4000-a000-000000000032'
    const DONE = 'lh000000-0000-4000-a000-000000000033'
    const withOption = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** one
:PROPERTIES:
:ID: lh000000-0000-4000-a000-000000000034
:CREATED: ${STAMP}
:estado: [[id:${DONE}][terminado]]
:END:
*** two
:PROPERTIES:
:ID: lh000000-0000-4000-a000-000000000035
:CREATED: ${STAMP}
:estado: [[id:${DONE}][terminado]]
:END:
** Library
${drawer(LIBRARY)}** Properties
${drawer(PROPERTIES)}*** estado
:PROPERTIES:
:ID: ${STATE}
:CREATED: ${STAMP}
:TYPE: options
:MULTI: false
:END:
**** Options
:PROPERTIES:
:ID: ${OPTIONS}
:CREATED: ${STAMP}
:KIND: options
:END:
***** terminado
${drawer(DONE)}`
    withCtx(ctx => {
      expect(getPlaceCount(ctx, DONE)).toBe(3)
      expect(isClonePlacement(ctx, placementUnder(ctx, DONE, OPTIONS))).toBe(false)
      expect(placementUnder(ctx, DONE, LIBRARY)).toBeUndefined()
    }, withOption)
  })
})

// docs/plans/library-out-of-paths.md, §5.
describe('a pin goes with the node\'s last place', () => {
  const FAVORITES = '00000000-0000-0000-0000-000000000006'
  const pinned = (ctx: Ctx, blockId: string) => hasPlacementUnder(ctx, blockId, FAVORITES)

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

  // Brought back to the link alone, the row is a link to a node in no other
  // place: it stays one (exact-clones.md, decision 9), and the node keeps the
  // Library entry the row's text gave it.
  it('leaves an untagged node in the Library, the row a link to it', () => {
    withCtx(ctx => {
      const wrapper = typeBeside(ctx, EMA, 'Ema')
      expect(placementUnder(ctx, EMA, LIBRARY)).toBeDefined()
      updateBlock(ctx, wrapper.block.id, `[[id:${EMA}][Ema]]`, null)
      expect(() => convertToClone(ctx, wrapper.placement.id, EMA)).toThrow('stays a link')
      expect(placementUnder(ctx, EMA, HOME)).toBeUndefined()
      expect(placementUnder(ctx, EMA, LIBRARY)).toBeDefined()
      expect(getChildren(ctx, EMA).map(c => c.block.content)).toEqual(['her own child'])
    }, source)
  })

  it('puts an untagged node back in its place once it is in another place too', () => {
    withCtx(ctx => {
      const wrapper = typeBeside(ctx, EMA, 'Ema')
      const meeting = idOf(ctx, 'Meeting')
      createPlacement(ctx, EMA, meeting, 'a0', { isReference: true })
      updateBlock(ctx, wrapper.block.id, `[[id:${EMA}][Ema]]`, null)
      convertToClone(ctx, wrapper.placement.id, EMA)
      expect(isReferenceUnder(ctx, EMA, HOME)).toBe(0)
      expect(isClonePlacement(ctx, placementUnder(ctx, EMA, HOME))).toBe(true)
      expect(getChildren(ctx, EMA).map(c => c.block.content)).toEqual(['her own child'])
    }, source)
  })

  it('leaves a tagged node its Library home, the row a link to it', () => {
    withCtx(ctx => {
      const wrapper = typeBeside(ctx, FIA, 'Fia')
      updateBlock(ctx, wrapper.block.id, `[[id:${FIA}][Fia]]`, null)
      expect(() => convertToClone(ctx, wrapper.placement.id, FIA)).toThrow('stays a link')
      expect(placementUnder(ctx, FIA, HOME)).toBeUndefined()
      expect(placementUnder(ctx, FIA, LIBRARY)).toBeDefined()
    }, source)
  })

  it('keeps a mention of a node that stands elsewhere too a reference', () => {
    withCtx(ctx => {
      const meeting = idOf(ctx, 'Meeting')
      const row = createBlock(ctx, `[[id:${EMA}][Ema]]`, null, meeting, 'a0')
      convertToClone(ctx, row.placement.id, EMA)
      expect(isReferenceUnder(ctx, EMA, HOME)).toBe(0)
      expect(isReferenceUnder(ctx, EMA, meeting)).toBe(1)
    }, source)
  })
})
