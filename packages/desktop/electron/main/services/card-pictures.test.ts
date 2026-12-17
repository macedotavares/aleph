// A card's picture (docs/plans/page-icons-and-covers.md, part 4): under
// Cards, each card shows its node's cover, or the first image in the field
// its view names, kept in the drawer as `:CARD_PICTURE:`; none under the
// other layouts, for None, or from a field in the trash. Worked out for the
// whole list at once: its statements stay flat from 50 cards to 500.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { getChildren } from './child-rows.js'
import { updatePropertyDefinition } from './property-definitions.js'
import { getBlockView, placeInView, setBlockView } from './views.js'
import { viewPictureFieldIds } from './view-fields.js'
import { trashBlock, restoreBlock } from './trash.js'
import { NO_VIEW, present, type BlockView, type CardPicture } from '@aleph/shared'

const STAMP = '[2026-12-17 Thu 09:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const PROPS = '00000000-0000-0000-0000-000000000005'
const TEAM = 'cd000000-0000-4000-a000-000000000001'
const ANA = 'cd000000-0000-4000-a000-000000000002'
const BO = 'cd000000-0000-4000-a000-000000000003'
const CY = 'cd000000-0000-4000-a000-000000000004'
const PIC = 'cd000000-0000-4000-a000-000000000005'
const PHOTO = 'cd000000-0000-4000-a000-000000000006'
const NOTES = 'cd000000-0000-4000-a000-000000000007'
const BO_FILE = 'cd000000-0000-4000-a000-000000000008'

const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

// Ana has a cover and a photo written as a link; Bo no cover, a PDF before
// his photo, a file node; Cy a cover and no photo; an image node's cover,
// written by hand, draws nowhere.
const SOURCE =
  h(1, 'Root', ROOT) +
  h(2, 'Home', HOME) +
  h(3, 'Team', TEAM, ':LAYOUT: cards\n') +
  h(4, 'Ana', ANA, ':COVER: [[file:assets/ana-cover.jpg]]\n:photo: [[file:assets/ana.jpg][ana.jpg]]\n:notes: plain words\n') +
  h(4, 'Bo', BO, `:photo: [[file:assets/bo.pdf][bo.pdf]]\n:photo+: [[id:${BO_FILE}][bo.png]]\n`) +
  h(4, 'Cy', CY, ':COVER: [[file:assets/cy-cover.png]]\n') +
  h(4, '[[file:assets/scan.png][scan.png]]', PIC, ':COVER: [[file:assets/never.jpg]]\n') +
  h(3, '[[file:assets/bo.png][bo.png]]', BO_FILE) +
  h(2, 'Properties', PROPS) +
  h(3, 'photo', PHOTO, ':TYPE: free\n:MULTI: true\n') +
  h(3, 'notes', NOTES, ':TYPE: free\n:MULTI: false\n')

function withWorkspace(fn: (ctx: Ctx, db: Database) => void, source = SOURCE): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-card-pictures-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, source)
    fn({ db, requestOrgSync: () => {} }, db)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const drawerOf = (text: string, id: string) => {
  const at = text.indexOf(`:ID: ${id}`)
  return text.slice(at, text.indexOf(':END:', at))
}

/** Each card's picture by its text, none left out. */
const picturesOf = (ctx: Ctx) => new Map(getChildren(ctx, TEAM).map((r) => [r.block.content, r.view?.picture ?? null]))

const cards = (cardPicture?: CardPicture): BlockView => ({ ...NO_VIEW, layout: 'cards', ...(cardPicture ? { cardPicture } : {}) })
const fromField = (propertyId: string, fit = false): CardPicture => ({ source: 'field', propertyId, fit })

describe("a card's picture", () => {
  it("is each node's cover by default, none on a node that takes no look", () => {
    withWorkspace((ctx) => {
      expect(picturesOf(ctx)).toEqual(
        new Map([
          ['Ana', 'assets/ana-cover.jpg'],
          ['Bo', null],
          ['Cy', 'assets/cy-cover.png'],
          ['[[file:assets/scan.png][scan.png]]', null],
        ]),
      )
    })
  })

  it("is the first image in the field the view names, a file node's or a link's", () => {
    withWorkspace((ctx) => {
      setBlockView(ctx, TEAM, cards(fromField(PHOTO)))
      const pictures = picturesOf(ctx)
      expect(pictures.get('Ana')).toBe('assets/ana.jpg')
      // The PDF comes first and is no picture; the file node after it is.
      expect(pictures.get('Bo')).toBe('assets/bo.png')
      expect(pictures.get('Cy')).toBeNull()
      // A field holding no image gives none.
      setBlockView(ctx, TEAM, cards(fromField(NOTES)))
      expect([...picturesOf(ctx).values()].every((p) => p === null)).toBe(true)
    })
  })

  it('is none for None, under the other layouts, and from a field in the trash', () => {
    withWorkspace((ctx) => {
      setBlockView(ctx, TEAM, cards({ source: 'none', propertyId: null, fit: false }))
      expect([...picturesOf(ctx).values()].every((p) => p === null)).toBe(true)
      setBlockView(ctx, TEAM, { ...NO_VIEW, layout: 'document' })
      expect([...picturesOf(ctx).values()].every((p) => p === null)).toBe(true)
      setBlockView(ctx, TEAM, cards(fromField(PHOTO)))
      trashBlock(ctx, PHOTO)
      expect([...picturesOf(ctx).values()].every((p) => p === null)).toBe(true)
      restoreBlock(ctx, PHOTO)
      expect(picturesOf(ctx).get('Ana')).toBe('assets/ana.jpg')
    })
  })

  it('is kept as :CARD_PICTURE: after :LAYOUT:, its field by its drawer key, which a rename and the trash move', () => {
    withWorkspace((ctx, db) => {
      setBlockView(ctx, TEAM, cards(fromField(PHOTO, true)))
      expect(drawerOf(serializeWorkspace(db), TEAM)).toContain(':LAYOUT: cards\n:CARD_PICTURE: field photo fit\n')
      withWorkspace((_ctx, again) => {
        expect(getBlockView(again, TEAM)?.cardPicture).toEqual(fromField(PHOTO, true))
      }, serializeWorkspace(db))
      updatePropertyDefinition(ctx, PHOTO, { name: 'portrait' })
      expect(drawerOf(serializeWorkspace(db), TEAM)).toContain(':CARD_PICTURE: field portrait fit\n')
      trashBlock(ctx, PHOTO)
      expect(drawerOf(serializeWorkspace(db), TEAM)).toContain(`:CARD_PICTURE: field prop@${PHOTO} fit\n`)
      // The cover, fitted, names no field; the cover cropped writes nothing.
      setBlockView(ctx, TEAM, cards({ source: 'cover', propertyId: null, fit: true }))
      expect(drawerOf(serializeWorkspace(db), TEAM)).toContain(':CARD_PICTURE: cover fit\n')
      setBlockView(ctx, TEAM, cards({ source: 'cover', propertyId: null, fit: false }))
      expect(drawerOf(serializeWorkspace(db), TEAM)).not.toContain(':CARD_PICTURE:')
      expect(getBlockView(db, TEAM)?.cardPicture).toBeUndefined()
    })
  })

  it('is kept under another layout, for a return to Cards, and is a view of its own', () => {
    withWorkspace((ctx, db) => {
      setBlockView(ctx, TEAM, { ...NO_VIEW, cardPicture: { source: 'none', propertyId: null, fit: false } })
      expect(getBlockView(db, TEAM)?.cardPicture?.source).toBe('none')
      expect(drawerOf(serializeWorkspace(db), TEAM)).toContain(':CARD_PICTURE: none\n')
    })
  })

  it('reads a field it cannot name, and a word it does not know, as the cover', () => {
    for (const line of ['field nobody', 'photo']) {
      withWorkspace(
        (_ctx, db) => {
          expect(getBlockView(db, TEAM)?.layout).toBe('cards')
          expect(getBlockView(db, TEAM)?.cardPicture).toBeUndefined()
          expect(drawerOf(serializeWorkspace(db), TEAM)).not.toContain('CARD_PICTURE')
        },
        SOURCE.replace(':LAYOUT: cards\n', `:LAYOUT: cards\n:CARD_PICTURE: ${line}\n`),
      )
    }
  })

  it('refuses a field that is not one', () => {
    withWorkspace((ctx) => {
      expect(() => {
        setBlockView(ctx, TEAM, cards(fromField(ANA)))
      }).toThrow(/no such field/)
      expect(() => {
        setBlockView(ctx, TEAM, cards({ source: 'field', propertyId: null, fit: false }))
      }).toThrow(/no such field/)
    })
  })

  it("offers in View… the fields holding an image on any of the list's rows", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-card-pictures-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      expect(await viewPictureFieldIds({ db, requestOrgSync: () => {} }, TEAM)).toEqual([PHOTO])
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("a list's card pictures at size", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** A list of `n` cards, each with a cover and a photo. */
  const sized = (n: number) =>
    h(1, 'Root', ROOT) +
    h(2, 'Home', HOME) +
    h(3, 'Team', TEAM, ':LAYOUT: cards\n') +
    Array.from({ length: n }, (_, i) => {
      const id = `ce000000-0000-4000-a000-${String(i).padStart(12, '0')}`
      return h(4, `Person ${i}`, id, `:COVER: [[file:assets/c${i}.jpg]]\n:photo: [[file:assets/p${i}.jpg][p${i}.jpg]]\n`)
    }).join('') +
    h(2, 'Properties', PROPS) +
    h(3, 'photo', PHOTO, ':TYPE: free\n:MULTI: true\n')

  /** The statements one placing of the list runs, and the pictures it gives. */
  function placed(n: number, cardPicture?: CardPicture): { runs: number; pictures: number } {
    let out = { runs: 0, pictures: 0 }
    withWorkspace((ctx, db) => {
      setBlockView(ctx, TEAM, cards(cardPicture))
      const view = present(getBlockView(db, TEAM))
      const rows = getChildren(ctx, TEAM)
      const proto = Object.getPrototypeOf(db.prepare('SELECT 1')) as Record<'all' | 'get' | 'run' | 'iterate', (...a: unknown[]) => unknown>
      const spies = (['all', 'get', 'run', 'iterate'] as const).map((m) => vi.spyOn(proto, m))
      const shown = placeInView(ctx, view, rows)
      out = { runs: spies.reduce((sum, s) => sum + s.mock.calls.length, 0), pictures: shown.filter((r) => r.view?.picture !== undefined).length }
      for (const s of spies) s.mockRestore()
    }, sized(n))
    return out
  }

  it('runs as many statements for 500 cards as for 50, from the covers and from a field', () => {
    for (const picture of [undefined, fromField(PHOTO)]) {
      const small = placed(50, picture)
      const large = placed(500, picture)
      expect([small.pictures, large.pictures]).toEqual([50, 500])
      expect(small.runs).toBeGreaterThan(0)
      expect(large.runs).toBe(small.runs)
    }
  })
})
