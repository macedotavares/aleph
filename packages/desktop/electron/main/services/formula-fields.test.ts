// The properties a formula reads, kept as the writes come (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.8 to 2.13, `formula-fields.ts`,
// `formula-field-columns.ts`, `formula-tag-lists.ts`). Over an invented
// workspace of invoices, a walk types values, adds and removes them, tags and
// untags nodes, changes a tag's lineage, moves rows under a node and among
// siblings, edits the property's formula, toggles Set by, trashes and restores
// definitions, makes and unmakes formula values, makes and breaks cycles, and
// shares a value between two holders; after each write every kept formula
// (sums over a tag's nodes and a search node's results among them) and every
// cell a window reads equals a keeper built from scratch reading the same
// keys. It runs again with the lists past the keeper's lengths, read late as
// on the search thread, and with ids sharing hashes. Then the single cases: a
// computed Total, its cycle, a property's formula row having no value, a
// formula value reading its holder, a Set by variable, the change set's keys,
// a write naming nothing read running no statement, a read that keeps
// nothing, a tag's list placed by one statement, the bytes a column keeps a
// row, and a row's text, which no list and no stored column keeps: counted
// by its kind, and read from its block for a formula that compares it. Last,
// the snapshot's read of a property across the nodes that have it: from its
// tags' columns, held from one read to the next.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { FORMULA_KIND, formulaCellKey, type KeptFormula } from '@aleph/shared'
import { seeded } from '../../../test-support/writer-workspace.js'
import {
  id,
  ROOT,
  HOME,
  PRICE,
  QTY,
  TOTAL,
  TOTAL_FORMULA,
  NOTE,
  INVOICE,
  BILL,
  LIST,
  INV1,
  INV2,
  LOOSE,
  NOTE1,
  ONE,
  SUM,
  PRICES,
  WHEN,
  TAGSUM,
  RESSUM,
  COUNTED,
  link,
  formula,
  P,
  Q,
  INVOICES,
} from '../../../test-support/invoice-workspace.js'
import type { RowHash } from './formula-columns.js'
import { readFieldRows } from './formula-field-columns.js'
import { readTagColumns } from './formula-tag-lists.js'
import { readListColumns } from './formula-world.js'
import { movePlacement } from './placement-edits.js'
import { searchResultIds } from './search.js'
import { SearchKeeper } from './search-kept.js'
import { getSearchQuery } from './search-queries.js'
import { setTagExtends } from './tag-extends.js'
import { counted, countedAsync } from '../../../test-support/counted.js'
import { letGo } from '../../../test-support/let-go.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { addPropertyValue } from './block-properties.js'
import { createBlock, setBlockNote, updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { createFieldFormula } from './field-formula.js'
import { FormulaKeeper, type FormulaChanges } from './formula-kept.js'
import { readFormulas } from './formula-world.js'
import { updatePropertyDefinition } from './property-definitions.js'
import { setBlockKind } from './search.js'
import { addTag, removeTag } from './tag-edits.js'
import { fieldRowId } from './tag-fields.js'
import { restoreBlock, trashBlock } from './trash.js'
import { TrashHeldWatch } from './trash-held.js'
import { removeValue } from './value-removal.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-fields-'))
  db = openDatabase(dir)
  loadWorkspace(db, INVOICES)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** A read done now that answers once the writes made right after have gone, as the search thread's may. */
async function late<T>(read: T): Promise<T> {
  await new Promise((resolve) => setImmediate(resolve))
  return read
}

/**
 * The index with a keeper beside it and the kept searches before it, each
 * change set given to both as the session's drain gives them. `late`: the
 * keeper's lengths lowered, so its lists and columns take the long paths, and
 * read on a thread that answers late. `hash`: how the keeper hashes ids.
 */
function session(options: { late?: boolean; hash?: RowHash } = {}) {
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  const changes = new ChangeSets(db)
  changes.install()
  const searches = new SearchKeeper()
  const hash = options.hash
  const keeper = new FormulaKeeper({
    searchRows: async (c, node) => (getSearchQuery(c, node) === null ? null : await searchResultIds(c, node)),
    ...(options.late === true
      ? {
          limits: { whole: 2, moved: 3, thread: 3 },
          wholeRows: (parent, mark) => late({ columns: readListColumns(db, parent, mark, hash) }),
          tagRows: (tag, mark) => late(readTagColumns(db, tag, mark, hash)),
          fieldRows: (req) => late(readFieldRows(db, req, hash)),
        }
      : {}),
    ...(hash === undefined ? {} : { hash }),
  })
  const ctx: Ctx = {
    db,
    requestOrgSync: () => {
      trashHeld.settle()
    },
    searches,
    formulas: keeper,
  }
  const step = (): string[] => {
    const body = changes.drain()
    if (body === null) return []
    const named = searches.take(ctx, body)
    const taken: FormulaChanges = { ...body, results: [...named.now, ...named.later] }
    return keeper.take(ctx, taken)
  }
  return { ctx, keeper, step, changes }
}

/** A hash as weak as can be: every id in one of three. */
const weakHash: RowHash = (at) => at.charCodeAt(at.length - 1) % 3

async function freshKeeper(): Promise<FormulaKeeper> {
  const fresh = new FormulaKeeper({ searchRows: async (c, node) => (getSearchQuery(c, node) === null ? null : await searchResultIds(c, node)) })
  fresh.open({ db, requestOrgSync: () => {}, searches: new SearchKeeper() })
  await fresh.settled()
  return fresh
}

const formulaIds = () => readFormulas(db).map(([f]) => f)
const live = (sql: string, ...args: string[]) =>
  db
    .prepare(sql)
    .pluck()
    .all(...args) as string[]
/** Every node that holds a value or carries a tag: the holders a window shows. */
const holders = () =>
  live(
    'SELECT DISTINCT id FROM (SELECT block_id AS id FROM block_properties UNION SELECT block_id FROM block_tags) ' +
      'WHERE id NOT IN (SELECT block_id FROM trash) ORDER BY id',
  )
/** The keys a window reads: each holder's Price, Total and Note. */
const windowKeys = () => holders().flatMap((h) => [TOTAL, PRICE, NOTE].map((def) => formulaCellKey(h, def)))
/** The value blocks of a property, live. */
const valueBlocks = (def: string) =>
  live(
    'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
      'WHERE bp.property_id = ? AND v.ref_block_id NOT IN (SELECT block_id FROM trash) ORDER BY v.rowid',
    def,
  )
const valueIds = () => live('SELECT id FROM block_property_values ORDER BY rowid')
const address = (holder: string, def: string) => ({ id: fieldRowId(holder, def), blockId: holder, propertyId: def })

/** Each formula's value and each key's, as `keeper` holds them once what reading the keys sent out has landed. */
async function everything(ctx: Ctx, keeper: FormulaKeeper, keys: readonly string[]): Promise<Record<string, KeptFormula | undefined>> {
  keeper.valuesOf(ctx, keys)
  await keeper.settled()
  return { ...Object.fromEntries(formulaIds().map((f) => [f, keeper.fact(f)])), ...keeper.valuesOf(ctx, keys) }
}

/** A row's placement under `parent`, for a move. */
const placementOf = (block: string, parent: string) =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(block, parent) as string | undefined
/** The rows under a node, live. */
const rowsUnder = (parent: string) =>
  live('SELECT block_id FROM placements WHERE parent_id = ? AND block_id NOT IN (SELECT block_id FROM trash) ORDER BY position', parent)

const num = (value: number) => ({ value: { kind: 'number', value } })

describe('the properties a formula reads', () => {
  const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 200)
  const runs = [
    { seed: 0xf4a1, slow: false, weak: false },
    { seed: 0xf4a2, slow: false, weak: false },
    { seed: 0xf4a3, slow: true, weak: false },
    { seed: 0xf4a4, slow: true, weak: true },
  ]
  for (const { seed, slow, weak } of runs) {
    const how = `${slow ? ', lists past the keeper’s lengths, read late' : ''}${weak ? ', ids sharing three hashes' : ''}`
    it(`equal a keeper built from scratch reading the same keys, after every write of a ${String(STEPS)}-step walk (seed ${seed.toString(16)}${how})`, async () => {
      const { ctx, keeper, step } = session({ late: slow, ...(weak ? { hash: weakHash } : {}) })
      const random = seeded(seed)
      const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)] as T
      const at = { n: 0 }
      // Price read as a list too: a value added makes it several (backlog #31).
      const columns = [
        `=${P}*${Q}`,
        `=${P}+1`,
        `=[@${link(TOTAL, 'Total')}]+1`,
        '=SUM(CHILDREN)',
        `=[@${link(NOTE, 'Note')}]*3`,
        `=${P}*${Q}+COUNT(ABOVE)`,
        `=SUM(${P})*10+${P}`,
      ]
      const notes = [`=${P}*2`, `=[@${link(NOTE, 'Note')}]+1`, `=[@${link(TOTAL, 'Total')}]-${P}`, '=SUM(CHILDREN)', `=COUNTA(${P})`]
      const ops: Array<() => void> = [
        // Values typed, Price's and Qty's most of all.
        () => updateBlock(ctx, pick([...valueBlocks(PRICE), ...valueBlocks(QTY)]), String(Math.floor(random() * 40)), null),
        () => updateBlock(ctx, pick(valueBlocks(NOTE)), pick(['5', 'words', '']), null),
        // A value added and removed.
        () => addPropertyValue(ctx, address(pick(holders()), pick([PRICE, QTY, NOTE])), String(at.n % 9), null),
        () => removeValue(ctx, pick(valueIds()), false),
        // A tag added and removed; a node made under the list, and rows under a holder.
        () => addTag(ctx, pick([...holders(), LIST, LOOSE]), pick(['invoice', 'bill'])),
        () => removeTag(ctx, pick(holders()), pick(['invoice', 'bill'])),
        () => {
          const made = createBlock(ctx, `Invoice ${String(at.n)}`, null, LIST, `z${String(at.n).padStart(4, '0')}`).block.id
          addTag(ctx, made, 'invoice')
        },
        () => createBlock(ctx, String(at.n % 7), null, pick(holders()), `r${String(at.n).padStart(4, '0')}`),
        // The property's formula edited; Set by toggled.
        () => updateBlock(ctx, TOTAL_FORMULA, formula(pick(columns)), null),
        () => updatePropertyDefinition(ctx, TOTAL, { setBy: pick([null, 'formula', 'formula']) }),
        // A definition trashed, and brought back.
        () => {
          trashBlock(ctx, pick([TOTAL, PRICE]))
        },
        () => restoreBlock(ctx, pick(live('SELECT block_id FROM trash WHERE root_id IS NULL ORDER BY rowid'))),
        // A formula value made, written (a cycle through its own property among them) and unmade.
        () => {
          const vb = pick(valueBlocks(NOTE))
          setBlockKind(ctx, vb, FORMULA_KIND)
          updateBlock(ctx, vb, formula(pick(notes)), null)
        },
        () => {
          const vb = pick(valueBlocks(NOTE).filter((b) => formulaIds().includes(b)))
          setBlockKind(ctx, vb, null)
        },
        // A value shared by two holders.
        () => addPropertyValue(ctx, address(pick(holders()), NOTE), '', pick(valueBlocks(NOTE))),
        // A tag's lineage changed: #bill extends #invoice, or no longer.
        () => setTagExtends(ctx, BILL, pick([['invoice'], []])),
        // A row moved under another node (CHILDREN), and a node moved among its siblings (ABOVE).
        () => {
          const holder = pick(holders())
          const row = pick(live('SELECT block_id FROM placements WHERE parent_id IN (SELECT value FROM json_each(?))', JSON.stringify(holders())))
          const from = live('SELECT parent_id FROM placements WHERE block_id = ?', row)[0]
          const placement = from === undefined ? undefined : placementOf(row, from)
          if (placement !== undefined && row !== holder) movePlacement(ctx, placement, holder, `m${String(at.n).padStart(4, '0')}`)
        },
        () => {
          const row = pick(rowsUnder(LIST))
          const placement = placementOf(row, LIST)
          if (placement !== undefined) movePlacement(ctx, placement, LIST, pick(['a', 'zz', `n${String(at.n % 7)}`]))
        },
      ]
      keeper.open(ctx)
      await keeper.settled()
      let changed = 0
      let computed = 0
      for (at.n = 0; at.n < STEPS; at.n++) {
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing, or rolls back what it began.
        }
        if (step().length > 0) changed++
        await keeper.settled()
        const keys = windowKeys()
        const now = await everything(ctx, keeper, keys)
        const fresh = await freshKeeper()
        expect(now, `step ${String(at.n)}`).toEqual(await everything({ db, requestOrgSync: () => {}, searches: new SearchKeeper() }, fresh, keys))
        if (keys.some((k) => k.endsWith(TOTAL) && keeper.fact(k) !== undefined)) computed++
        if (at.n % 10 === 9) await letGo()
      }
      // The walk changed values often and kept computed cells most of the way.
      expect(changed).toBeGreaterThan(STEPS / 10)
      expect(computed).toBeGreaterThan(STEPS / 4)
    }, 240_000)
  }
})

describe('a property set by a formula', () => {
  it('works out its value for each node that has it, and follows a value typed, in the change set that typed it', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.fact(ONE)).toEqual(num(36))
    // Invoice 2 has no Qty: it counts as 0.
    expect(keeper.fact(SUM)).toEqual(num(36))
    expect(keeper.fact(PRICES)).toEqual(num(29))
    updateBlock(ctx, id(31), '4', null)
    const named = step()
    expect(named).toEqual(expect.arrayContaining([ONE, SUM, formulaCellKey(INV1, TOTAL)]))
    expect(keeper.fact(ONE)).toEqual(num(48))
    expect(keeper.fact(formulaCellKey(INV1, TOTAL))).toEqual(num(48))
  })

  it('reads empty on a node without the property, and `#REF!` when the definition is in the Trash, and its value again once restored', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.valuesOf(ctx, [formulaCellKey(LIST, TOTAL)])).toEqual({ [formulaCellKey(LIST, TOTAL)]: { value: { kind: 'empty' } } })
    trashBlock(ctx, TOTAL)
    step()
    expect(keeper.fact(ONE)).toEqual({ value: { kind: 'error', code: '#REF!', why: 'field-gone' } })
    restoreBlock(ctx, TOTAL)
    step()
    expect(keeper.fact(ONE)).toEqual(num(36))
  })

  it('shows `#REF!` for its own value read in its formula, and its value once the cycle is broken', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    updateBlock(ctx, TOTAL_FORMULA, formula(`=[@${link(TOTAL, 'Total')}]+1`), null)
    step()
    expect(keeper.fact(ONE)).toEqual({ value: { kind: 'error', code: '#REF!', why: 'cycle' } })
    updateBlock(ctx, TOTAL_FORMULA, formula(`=${P}+1`), null)
    step()
    expect(keeper.fact(ONE)).toEqual(num(13))
  })

  it('reads each holder’s parent in its own formula, and hears a holder moved (#1576)', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    updateBlock(ctx, TOTAL_FORMULA, formula(`=PARENT[@${link(PRICE, 'Price')}]+1`), null)
    step()
    const key = formulaCellKey(INV1, TOTAL)
    // Invoices holds no Price: its value reads as 0.
    expect(await everything(ctx, keeper, [key])).toMatchObject({ [key]: num(1) })
    movePlacement(ctx, placementOf(INV1, LIST) ?? '', LOOSE, 'b')
    expect(step()).toContain(key)
    // Loose's Price is 7.
    expect(await everything(ctx, keeper, [key])).toMatchObject({ [key]: num(8) })
    const fresh = await freshKeeper()
    expect(fresh.valuesOf(ctx, [key])).toEqual(keeper.valuesOf(ctx, [key]))
  })

  it('gives its formula row no value of its own, and the row its own value once Set by is You again', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.fact(TOTAL_FORMULA)).toEqual({ value: { kind: 'error', code: '#VALUE!', why: 'per-node' } })
    updatePropertyDefinition(ctx, TOTAL, { setBy: null })
    step()
    // An ordinary formula row now: THIS is the row itself, which has no Price.
    expect(keeper.fact(TOTAL_FORMULA)).toEqual(num(0))
    // Invoice 1 holds no Total of its own.
    expect(keeper.fact(ONE)).toEqual(num(0))
  })

  it('names a cell a window read once it has a value again: Set by back to Formula, a formula row made anew, its node tagged again, its property restored (backlog #1556)', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    const key = formulaCellKey(INV2, TOTAL)
    // Invoice 2 has a Price of 10 and no Qty, and no formula reads its Total: the window alone does.
    // The window reads the key once, and from then on only what a change set names.
    expect(keeper.valuesOf(ctx, [key])[key]).toEqual(num(0))
    const landed = () => keeper.valuesOf(ctx, [key])[key]

    updatePropertyDefinition(ctx, TOTAL, { setBy: null })
    expect(step()).toContain(key)
    landed()
    updatePropertyDefinition(ctx, TOTAL, { setBy: 'formula' })
    expect(step()).toContain(key)
    expect(landed()).toEqual(num(0))

    // The property's formula row gone, and another made by Set by · Formula.
    trashBlock(ctx, TOTAL_FORMULA)
    expect(step()).toContain(key)
    expect(landed()).toEqual({ value: { kind: 'empty' } })
    const made = createFieldFormula(ctx, TOTAL)
    step()
    updateBlock(ctx, made?.block.id ?? '', formula(`=${P}+1`), null)
    expect(step()).toContain(key)
    expect(landed()).toEqual(num(11))

    removeTag(ctx, INV2, 'invoice')
    expect(step()).toContain(key)
    landed()
    addTag(ctx, INV2, 'invoice')
    expect(step()).toContain(key)
    expect(landed()).toEqual(num(11))

    trashBlock(ctx, TOTAL)
    expect(step()).toContain(key)
    landed()
    restoreBlock(ctx, TOTAL)
    expect(step()).toContain(key)
    expect(landed()).toEqual(num(11))
    // A key read while its node has no such property is named once it has.
    const other = formulaCellKey(LOOSE, TOTAL)
    expect(keeper.valuesOf(ctx, [other])[other]).toEqual({ value: { kind: 'empty' } })
    addTag(ctx, LOOSE, 'invoice')
    expect(step()).toContain(other)
  })

  it('is let go when its node stops having the property', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    const key = formulaCellKey(INV2, TOTAL)
    keeper.valuesOf(ctx, [key])
    expect(keeper.fact(key)).toEqual(num(0))
    removeTag(ctx, INV2, 'invoice')
    expect(step()).toContain(key)
    expect(keeper.fact(key)).toBeUndefined()
  })
})

describe('a property with several values (backlog #31)', () => {
  it('is every value where a list is taken and its first where one value is, in a cell and across a list, and follows a value added and removed', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    updateBlock(ctx, TOTAL_FORMULA, formula(`=SUM(${P})*10+${P}`), null)
    step()
    // One value: SUM reads it alone.
    expect(keeper.fact(ONE)).toEqual(num(132))
    const second = addPropertyValue(ctx, address(INV1, PRICE), '5', null)
    step()
    await keeper.settled()
    // Invoice 1: (12 + 5) * 10 + 12; Invoice 2: 10 * 10 + 10. The sums read the column across the list and the tag's carriers.
    expect(keeper.fact(ONE)).toEqual(num(182))
    expect(keeper.valuesOf(ctx, [formulaCellKey(INV1, TOTAL)])).toEqual({ [formulaCellKey(INV1, TOTAL)]: num(182) })
    expect(keeper.fact(SUM)).toEqual(num(292))
    expect(keeper.fact(TAGSUM)).toEqual(num(292))
    // A value of the several typed anew reaches every reader.
    updateBlock(ctx, second.refBlockId ?? '', '8', null)
    step()
    await keeper.settled()
    expect(keeper.fact(ONE)).toEqual(num(212))
    expect(keeper.fact(TAGSUM)).toEqual(num(322))
    removeValue(ctx, second.id, false)
    step()
    await keeper.settled()
    expect(keeper.fact(ONE)).toEqual(num(132))
    expect(keeper.fact(TAGSUM)).toEqual(num(242))
    const fresh = await freshKeeper()
    expect(fresh.fact(TAGSUM)).toEqual(num(242))
  })
})

describe('a formula value', () => {
  it('reads its holder’s properties as THIS, and its holder’s key goes out with its value', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.fact(NOTE1)).toEqual(num(24))
    updateBlock(ctx, id(30), '5', null)
    expect(step()).toEqual(expect.arrayContaining([NOTE1, formulaCellKey(INV1, NOTE)]))
    expect(keeper.fact(NOTE1)).toEqual(num(10))
  })

  it('reading its own property is a cycle', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    updateBlock(ctx, NOTE1, formula(`=[@${link(NOTE, 'Note')}]+1`), null)
    step()
    expect(keeper.fact(NOTE1)).toEqual({ value: { kind: 'error', code: '#REF!', why: 'cycle' } })
  })
})

describe('the keeper’s reads of properties', () => {
  it('give a Set by variable’s date', async () => {
    const { ctx, keeper } = session()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.fact(WHEN)).toMatchObject({ value: { kind: 'date' } })
  })

  for (const slow of [false, true]) {
    it(`read a property across the nodes a list function gives, by the rows of the list with the formula’s own left out (FX6 step 2${slow ? ', lists past the keeper’s lengths, read late' : ''})`, async () => {
      const { ctx, keeper, step } = session({ late: slow })
      const third = createBlock(ctx, 'Invoice 3', null, LIST, 'zz').block.id
      addTag(ctx, third, 'invoice')
      addPropertyValue(ctx, address(third, PRICE), '11', null)
      addPropertyValue(ctx, address(third, QTY), '2', null)
      // Each formula sits among the rows it reads, before the last of them.
      const list = link(LIST, 'Invoices')
      const price = link(PRICE, 'Price')
      const total = link(TOTAL, 'Total')
      const row = (typed: string, at: string) => {
        const made = createBlock(ctx, '', null, LIST, at).block.id
        setBlockKind(ctx, made, FORMULA_KIND)
        updateBlock(ctx, made, formula(typed), null)
        return made
      }
      const sorted = row(`=TEXTJOIN("|"; FALSE; SORTBY(${list}; ${list}[${price}])[${total}])`, 'zy')
      // A link where one value is taken is its node's own value, so the test's list comes through a call.
      const filtered = row(`=LET(r; UNIQUE(${list}); SUM(FILTER(r; r[${price}] > 10)[${price}]))`, 'zx')
      const both = row(`=TEXTJOIN("|"; FALSE; SORT(FILTER(${list}; UNIQUE(${list})[${price}] > 10); 1; -1)[${price}])`, 'zw')
      expect(rowsUnder(LIST).slice(-4)).toEqual([both, filtered, sorted, third])
      step()
      keeper.open(ctx)
      await keeper.settled()
      const read = async () => {
        await keeper.settled()
        return [sorted, filtered, both].map((f) => keeper.fact(f))
      }
      // By hand. Each list holds the three invoices and the two other formula rows, which hold no Price and no Total.
      // By Price: the two formula rows, then invoices 2 (10), 3 (11) and 1 (12), their Totals 0, 22 and 36.
      // Past 10: invoices 1 and 3, 12 + 11; by title, last first, 3 then 1.
      expect(await read()).toEqual([{ value: { kind: 'text', value: '||0|22|36' } }, num(23), { value: { kind: 'text', value: '11|12' } }])
      updateBlock(ctx, id(32), '20', null)
      expect(step()).toEqual(expect.arrayContaining([sorted, filtered, both]))
      // Invoice 2's Price is 20 now: last by Price, and past 10.
      expect(await read()).toEqual([{ value: { kind: 'text', value: '||22|36|0' } }, num(43), { value: { kind: 'text', value: '11|20|12' } }])
      const fresh = await freshKeeper()
      expect(await read()).toEqual([sorted, filtered, both].map((f) => fresh.fact(f)))
    })
  }

  it('read a linked property across the lists the graph and the tree give: who links to a node, the rows beside, what is under, the nodes above (FX6, D7)', async () => {
    const { ctx, keeper, step } = session()
    const price = link(PRICE, 'Price')
    const node = (text: string, parent: string, at: string, costs?: string) => {
      const made = createBlock(ctx, text, null, parent, at).block.id
      if (costs !== undefined) addPropertyValue(ctx, address(made, PRICE), costs, null)
      return made
    }
    const row = (typed: string, at: string, parent: string) => {
      const made = node('', parent, at)
      setBlockKind(ctx, made, FORMULA_KIND)
      updateBlock(ctx, made, formula(typed), null)
      return made
    }
    // A shed that costs 100, two jobs elsewhere that link to it, a window under it and its glass under that.
    const shed = node('Shed', HOME, 'zq', '100')
    const mention = link(shed, 'Shed')
    node(`Felt for the ${mention}`, HOME, 'zr', '5')
    node(`A door for the ${mention}`, HOME, 'zs', '8')
    const pane = node('Window', shed, 'a', '3')
    node('Glass', pane, 'a', '4')
    // Each formula is a row of the shed, so PARENT is the shed; no formula reads another's value.
    const linking = row(`=SUM(REFS(PARENT)[${price}])`, 'b', shed)
    const beside = row(`=SUM(SIBLINGS[${price}])`, 'c', shed)
    const under = row(`=SUM(DESCENDANTS(PARENT)[${price}])`, 'd', shed)
    const above = row(`=SUM(ANCESTORS[${price}])`, 'e', shed)
    const sorted = row(`=TEXTJOIN("|"; FALSE; SORT(LINKS(${link(pane, 'Window')})[${price}]; 1; -1))`, 'f', shed)
    step()
    keeper.open(ctx)
    await keeper.settled()
    const all = [linking, beside, under, above, sorted]
    const read = async () => {
      await keeper.settled()
      return all.map((f) => keeper.fact(f))
    }
    // By hand: the two jobs, 5 + 8; the window beside; the window and its glass; the shed above; the window links to nothing yet.
    expect(await read()).toEqual([num(13), num(3), num(7), num(100), { value: { kind: 'text', value: '' } }])
    // A third job links to the shed, a frame joins the window, and the window's text links to the shed and to a formula row.
    node(`Paint for the ${mention}`, HOME, 'zt', '10')
    node('Frame', pane, 'b', '6')
    updateBlock(ctx, pane, `Window of the ${mention}, with ${link(linking, 'what the jobs cost')}`, null)
    expect(step()).toEqual(expect.arrayContaining([linking, under, sorted]))
    // Who links to the shed: the three jobs and now the window, 5 + 8 + 10 + 3. Under it: 3 + 4 + 6.
    // What the window links to: the shed (100) and a formula row, which has no Price.
    expect(await read()).toEqual([num(26), num(3), num(13), num(100), { value: { kind: 'text', value: '100|' } }])
    const fresh = await freshKeeper()
    expect(await read()).toEqual(all.map((f) => fresh.fact(f)))
  })

  it('run no statement for a change set naming nothing a formula or a cell reads', async () => {
    const { ctx, keeper, step, changes } = session()
    keeper.open(ctx)
    await keeper.settled()
    keeper.valuesOf(ctx, windowKeys())
    const other = createBlock(ctx, 'Elsewhere', null, ROOT, 'zq').block.id
    step()
    setBlockNote(ctx, other, 'A note')
    const body = changes.drain()
    expect(body?.blocks).toContain(other)
    const taken = counted(db, () => keeper.take(ctx, body ?? { blocks: [], places: [], lists: [], results: [] }))
    expect(taken.result).toEqual([])
    expect(taken.runs).toBe(0)
  })

  it('work a property out for a connection without keeping anything', async () => {
    const { ctx, keeper } = session()
    keeper.open(ctx)
    await keeper.settled()
    const before = JSON.stringify(keeper.sizes())
    expect(keeper.fieldNow(ctx, INV2, TOTAL)).toEqual(num(0))
    expect(keeper.fieldNow(ctx, INV1, NOTE)).toEqual(num(24))
    expect(keeper.fieldNow(ctx, LOOSE, PRICE)).toEqual(num(7))
    expect(JSON.stringify(keeper.sizes())).toBe(before)
  })

  it('work properties out for many nodes at once, as one by one, keeping nothing, in one statement however many', async () => {
    const { ctx, keeper } = session()
    keeper.open(ctx)
    await keeper.settled()
    const before = JSON.stringify(keeper.sizes())
    const holders = [INV1, INV2, LOOSE]
    const defs = [TOTAL, PRICE, NOTE]
    const batch = counted(db, () => keeper.fieldsNow(ctx, holders, defs))
    const single = counted(db, () => holders.map((h) => defs.map((d) => keeper.fieldNow(ctx, h, d))))
    expect(batch.result).toEqual(single.result)
    expect(batch.result.map((row) => row[0])).toEqual([num(36), num(0), { value: { kind: 'empty' } }])
    expect(batch.result[0]).toEqual([num(36), num(12), num(24)])
    // The nodes' slots of the properties, and of those their formulas link, in one statement; one by one, a statement or more each.
    expect(batch.runs).toBe(1)
    expect(single.runs).toBeGreaterThan(holders.length)
    expect(JSON.stringify(keeper.sizes())).toBe(before)
  })
})

describe('a property across a list’s rows', () => {
  it('sums across the nodes carrying a tag or a tag below it, and places a node tagged by one statement, with no whole read', async () => {
    const { ctx, keeper, changes } = session()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.fact(TAGSUM)).toEqual(num(36))
    addTag(ctx, LOOSE, 'bill')
    addPropertyValue(ctx, address(LOOSE, QTY), '2', null)
    const body = changes.drain()
    expect(body).not.toBeNull()
    const taken = counted(db, () => keeper.take(ctx, { ...(body ?? { blocks: [], places: [], lists: [], results: [] }), results: [] }))
    // Loose carries #bill, which extends #invoice: its Total, 7 × 2, joins the sum.
    expect(keeper.fact(TAGSUM)).toEqual(num(50))
    expect(taken.sources.filter((sql) => sql.includes('tag_lineage'))).toEqual([])
    expect(taken.sources.filter((sql) => sql.includes('json_each(@names)'))).toHaveLength(2)
  })

  it('reads a tag’s nodes again when its lineage changes', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    addTag(ctx, LOOSE, 'bill')
    step()
    const before = keeper.fact(TAGSUM)
    setTagExtends(ctx, BILL, [])
    step()
    expect(keeper.fact(TAGSUM)).toEqual(num(36))
    setTagExtends(ctx, BILL, ['invoice'])
    step()
    expect(keeper.fact(TAGSUM)).toEqual(before)
  })

  it('reads a long list’s carriers and their properties on the thread, its readers pending until they land', async () => {
    const { ctx, keeper, step } = session({ late: true })
    keeper.open(ctx)
    await keeper.settled()
    for (const n of [1, 2, 3, 4]) {
      const made = createBlock(ctx, `Invoice ${String(n + 2)}`, null, LIST, `y${String(n)}`).block.id
      addTag(ctx, made, 'invoice')
      addPropertyValue(ctx, address(made, PRICE), String(n), null)
      addPropertyValue(ctx, address(made, QTY), '10', null)
    }
    step()
    await keeper.settled()
    // 36 + 10 × (1 + 2 + 3 + 4).
    expect(keeper.fact(TAGSUM)).toEqual(num(136))
    expect(keeper.fact(SUM)).toEqual(num(136))
    updateBlock(ctx, id(30), '13', null)
    step()
    await keeper.settled()
    expect(keeper.fact(TAGSUM)).toEqual(num(139))
  })

  it('works a computed property out across a search node’s results', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.fact(RESSUM)).toEqual(num(22))
    updateBlock(ctx, id(32), '11', null)
    step()
    await keeper.settled()
    expect(keeper.fact(RESSUM)).toEqual(num(23))
  })

  it('keeps 17 bytes a row for a stored property and 9 for a computed one (2.20)', async () => {
    const { ctx, keeper } = session()
    keeper.open(ctx)
    await keeper.settled()
    const list = keeper.keptList(INVOICE)
    const bytes = (def: string) => {
      const c = list?.columns.get(def)
      return c === undefined ? 0 : (c.kinds.byteLength + c.nums.byteLength + c.hashes.byteLength + c.order.byteLength) / c.length
    }
    expect(list?.length).toBe(2)
    expect(bytes(PRICE)).toBe(17)
    expect(bytes(TOTAL)).toBe(9)
  })

  it('settles a column whose rows read a list out on the thread, worked out in slices, as a keeper built from scratch does (FX4 step 7)', async () => {
    const { ctx, keeper, step } = session({ late: true })
    keeper.open(ctx)
    await keeper.settled()
    // Three invoices made under Home, whose rows the thread reads late: Total's rows read ABOVE there.
    for (const n of [1, 2, 3]) {
      const made = createBlock(ctx, `Home invoice ${String(n)}`, null, HOME, `y${String(n)}`).block.id
      addTag(ctx, made, 'invoice')
      addPropertyValue(ctx, address(made, PRICE), String(n), null)
    }
    updateBlock(ctx, TOTAL_FORMULA, formula(`=${P}+COUNT(ABOVE)`), null)
    step()
    const settled = await Promise.race([
      keeper.settled().then(() => true),
      new Promise<false>((resolve) => {
        setTimeout(() => {
          resolve(false)
        }, 5000)
      }),
    ])
    expect(settled).toBe(true)
    const fresh = await freshKeeper()
    expect(keeper.fact(TAGSUM)).toEqual(fresh.fact(TAGSUM))
  })
})

describe('a row’s text, kept by no list and no stored column (FX4 step 7)', () => {
  /** The read of rows' cells by their rowids, which a formula asking for a text runs (`readCellsAt`). */
  const ASKED = 'SELECT r.k, b.id, b.content, b.kind FROM r'
  /** The read of a stored property's rows, which a column's stale rows and a formula asking for a text both run. */
  const FIELD_ROWS = 'SELECT r.k, b.created_at, b.updated_at, b.closed_at'

  /** A formula made under Home; its id. */
  const make = (ctx: Ctx, typed: string, at: string): string => {
    const made = createBlock(ctx, '', null, HOME, at).block.id
    setBlockKind(ctx, made, FORMULA_KIND)
    updateBlock(ctx, made, formula(typed), null)
    return made
  }
  /** A node under Home holding rows of `texts`, in order; its id and its rows'. */
  const page = (ctx: Ctx, name: string, texts: readonly string[], at: string) => {
    const node = createBlock(ctx, name, null, HOME, at).block.id
    const rows = texts.map((text, k) => createBlock(ctx, text, null, node, `a${String(k).padStart(3, '0')}`).block.id)
    return { node, rows }
  }

  it('counts a list’s text rows by their kind with no statement, and reads their text in one for a formula that compares it', async () => {
    const { ctx, keeper, step, changes } = session()
    keeper.open(ctx)
    await keeper.settled()
    const words = page(ctx, 'Words', ['5', 'alpha', '', 'beta', '7'], 'zw')
    const W = link(words.node, 'Words')
    const counta = make(ctx, `=COUNTA(${W})`, 'zx1')
    const sum = make(ctx, `=SUM(${W})+COUNT(${W})`, 'zx2')
    step()
    await keeper.settled()
    expect(keeper.fact(counta)).toEqual(num(4))
    expect(keeper.fact(sum)).toEqual(num(14))
    // The list holds each row's kind and number, and nothing else of it.
    expect(Object.keys(keeper.keptList(words.node) ?? {})).not.toContain('own')
    // A text row written: its cell read again, and the aggregates worked out from the kinds alone.
    updateBlock(ctx, words.rows[1] ?? '', 'gamma', null)
    const quiet = counted(db, () => keeper.take(ctx, { ...(changes.drain() ?? { blocks: [], places: [], lists: [] }), results: [] }))
    expect(quiet.sources.filter((sql) => sql.includes(ASKED))).toEqual([])
    updateBlock(ctx, words.rows[2] ?? '', 'delta', null)
    step()
    expect(keeper.fact(counta)).toEqual(num(5))
    // A criterion reads the text: every text row of the list in one statement.
    const starts = make(ctx, `=COUNTIF(${W};"g*")+COUNTIF(${W};"delta")`, 'zx3')
    step()
    expect(keeper.fact(starts)).toEqual(num(2))
    updateBlock(ctx, words.rows[3] ?? '', 'gold', null)
    const asked = counted(db, () => keeper.take(ctx, { ...(changes.drain() ?? { blocks: [], places: [], lists: [] }), results: [] }))
    expect(keeper.fact(starts)).toEqual(num(3))
    // One read for the formula's two criteria: the rows read for the first are held for the second.
    expect(asked.sources.filter((sql) => sql.includes(ASKED))).toHaveLength(1)
    expect(asked.result).toContain(starts)
  })

  it('gives a list’s dates, truths and links their values, among text read from its blocks', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    const eight = createBlock(ctx, '8', null, HOME, 'ze').block.id
    const ledger = page(ctx, 'Ledger', ['12', 'paid in cash', '', link(eight, 'Eight'), 'TRUE', '<2026-12-09 Wed>', 'paid by card', '30'], 'zl')
    const L = link(ledger.node, 'Ledger')
    const total = make(ctx, `=SUM(${L})`, 'zx1')
    const counts = make(ctx, `=COUNT(${L})*100+COUNTA(${L})`, 'zx2')
    const paid = make(ctx, `=COUNTIF(${L};"paid*")`, 'zx3')
    const day = make(ctx, `=COUNTIF(${L};"2026-12-09")+COUNTIF(${L};8)`, 'zx4')
    step()
    await keeper.settled()
    // 12, the link's 8, TRUE as 1, and 30; the date and the text skipped.
    expect(keeper.fact(total)).toEqual(num(51))
    expect(keeper.fact(counts)).toEqual(num(507))
    expect(keeper.fact(paid)).toEqual(num(2))
    expect(keeper.fact(day)).toEqual(num(2))
    const fresh = await freshKeeper()
    for (const f of [total, counts, paid, day]) expect(keeper.fact(f)).toEqual(fresh.fact(f))
    // A preview reads the list the same way, and keeps nothing.
    expect(await keeper.preview(ctx, total, `SUM(${L})+COUNTIF(${L};"paid*")`)).toEqual(num(53))
  })

  for (const slow of [false, true]) {
    it(`reads a stored property’s text from its value blocks when a formula compares it${slow ? ', the column read late' : ''}`, async () => {
      const { ctx, keeper, step, changes } = session({ late: slow })
      keeper.open(ctx)
      await keeper.settled()
      addPropertyValue(ctx, address(INV2, NOTE), 'urgent', null)
      for (const [n, note] of [
        [3, 'usual'],
        [4, 'unpaid'],
        [5, 'late'],
      ] as const) {
        const made = createBlock(ctx, `Invoice ${String(n)}`, null, LIST, `y${String(n)}`).block.id
        addTag(ctx, made, 'invoice')
        addPropertyValue(ctx, address(made, NOTE), note, null)
      }
      const N = `${link(INVOICE, 'invoice')}[${link(NOTE, 'Note')}]`
      const counta = make(ctx, `=COUNTA(${N})`, 'zx1')
      step()
      await keeper.settled()
      // Invoice 1's Note is a formula value, 24; the four others are text.
      expect(keeper.fact(counta)).toEqual(num(5))
      // The column holds no text: its rows' kinds, numbers and hashes, and the formula value's id.
      const column = keeper.keptList(INVOICE)?.columns.get(NOTE)
      expect(column?.asks(1)).toBe(true)
      expect(JSON.stringify(Object.values(column ?? {}))).not.toContain('urgent')
      /** A Note written, and the reads of stored properties its take ran. */
      const written = async (text: string) => {
        updateBlock(ctx, valueBlocks(NOTE).at(-1) ?? '', text, null)
        const taken = counted(db, () => keeper.take(ctx, { ...(changes.drain() ?? { blocks: [], places: [], lists: [] }), results: [] }))
        await keeper.settled()
        return taken.sources.filter((sql) => sql.includes(FIELD_ROWS)).length
      }
      // With COUNTA alone, a Note written reads its row again and no text.
      const before = await written('upheld')
      expect(keeper.fact(counta)).toEqual(num(5))
      // A criterion reads the text: the column's text rows, in one statement more.
      const us = make(ctx, `=COUNTIF(${N};"u*")+COUNTIF(${N};"usual")`, 'zx2')
      step()
      await keeper.settled()
      expect(keeper.fact(us)).toEqual(num(5))
      const after = await written('late again')
      expect(keeper.fact(us)).toEqual(num(4))
      // Read late, the column's own rows are the thread's to read, and the count says nothing.
      expect(slow || after - before === 1).toBe(true)
      // A property's formula reading the text of each node, and a criterion over what it makes of it.
      updateBlock(ctx, TOTAL_FORMULA, formula(`=[@${link(NOTE, 'Note')}]&"!"`), null)
      const marked = make(ctx, `=COUNTIF(${link(INVOICE, 'invoice')}[${link(TOTAL, 'Total')}];"u*!")`, 'zx3')
      step()
      await keeper.settled()
      expect(keeper.fact(marked)).toEqual(num(3))
      expect(keeper.valuesOf(ctx, [formulaCellKey(INV2, TOTAL)])).toEqual({ [formulaCellKey(INV2, TOTAL)]: { value: { kind: 'text', value: 'urgent!' } } })
      const fresh = await freshKeeper()
      for (const f of [counta, us, marked]) expect(keeper.fact(f)).toEqual(fresh.fact(f))
    })
  }
})

describe('a window’s keys (FX4 step 7)', () => {
  /** The read of nodes' slots, one statement for every node of a definition (`readSlots`). */
  const SLOTS = 'FROM json_each(@holders)'

  it('read their nodes’ properties in one statement for each definition, whatever their number', async () => {
    const { ctx, keeper, step } = session()
    keeper.open(ctx)
    await keeper.settled()
    const made = Array.from({ length: 40 }, (_, k) => {
      const node = createBlock(ctx, `Invoice ${String(k + 3)}`, null, LIST, `y${String(k).padStart(2, '0')}`).block.id
      addTag(ctx, node, 'invoice')
      addPropertyValue(ctx, address(node, PRICE), String(k + 1), null)
      addPropertyValue(ctx, address(node, QTY), '2', null)
      return node
    })
    step()
    await keeper.settled()
    const some = counted(db, () =>
      keeper.valuesOf(
        ctx,
        made.slice(0, 4).map((node) => formulaCellKey(node, TOTAL)),
      ),
    )
    const all = counted(db, () =>
      keeper.valuesOf(
        ctx,
        made.map((node) => formulaCellKey(node, TOTAL)),
      ),
    )
    expect(all.result[formulaCellKey(made[39] ?? '', TOTAL)]).toEqual({ value: { kind: 'number', value: 80 } })
    expect(some.sources.filter((sql) => sql.includes(SLOTS))).toHaveLength(1)
    expect(all.sources.filter((sql) => sql.includes(SLOTS))).toHaveLength(1)
    // Ten times the keys, and no statement more.
    expect(all.runs).toBe(some.runs)
    // A Price written reaches its Total, whose node's properties were kept nowhere.
    updateBlock(ctx, valueBlocks(PRICE).at(-1) ?? '', '50', null)
    step()
    expect(keeper.fact(formulaCellKey(made[39] ?? '', TOTAL))).toEqual(num(100))
  })
})

describe('a property across the nodes that have it, as the snapshot reads it', () => {
  const rowidOf = (node: string) => db.prepare('SELECT rowid FROM blocks WHERE id = ?').pluck().get(node) as number
  const never = () => false
  /** A node's value as the columns hold it now, as a read worked out alone gives it; undefined for a node in no column. */
  const at = (across: Awaited<ReturnType<FormulaKeeper['fieldsAcross']>>, node: string): KeptFormula | undefined => {
    const value = across?.at(TOTAL, [rowidOf(node)])[0]
    return value === undefined ? undefined : { value }
  }

  it('gives each node’s value from its tag’s column as one worked out alone, holds the lists no formula reads, and works out again the rows a change set names', async () => {
    const { ctx, keeper, step, changes } = session()
    // No formula reads #invoice or #bill.
    trashBlock(ctx, TAGSUM)
    trashBlock(ctx, COUNTED)
    const billed = createBlock(ctx, 'Bill 1', null, LIST, 'zz').block.id
    addTag(ctx, billed, 'bill')
    addPropertyValue(ctx, address(billed, PRICE), '5', null)
    addPropertyValue(ctx, address(billed, QTY), '4', null)
    changes.drain()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.keptList(INVOICE)).toBeUndefined()

    const across = await keeper.fieldsAcross(ctx, [TOTAL], never)
    const nodes = [INV1, INV2, billed]
    expect(nodes.map((n) => at(across, n))).toEqual(nodes.map((n) => keeper.fieldNow(ctx, n, TOTAL)))
    expect(nodes.map((n) => at(across, n))).toEqual([num(36), num(0), num(20)])
    // A node no tag gives the property is in no column: the snapshot works it out alone.
    expect(at(across, LOOSE)).toBeUndefined()
    // One list: #invoice's carriers, those of #bill below it among them.
    expect(keeper.keptList(INVOICE)?.length).toBe(3)
    expect(keeper.keptList(BILL)).toBeUndefined()

    // A Qty typed: the list stays through the pass, its row stale, read as none until worked out.
    addPropertyValue(ctx, address(INV2, QTY), '2', null)
    step()
    expect(keeper.keptList(INVOICE)?.length).toBe(3)
    expect(at(across, INV2)).toBeUndefined()
    expect(at(across, INV1)).toEqual(num(36))
    const again = await countedAsync(db, () => keeper.fieldsAcross(ctx, [TOTAL], never))
    expect(at(again.result, INV2)).toEqual(num(20))
    // The tags binding it, the stale row's block and its slots: no read of the carriers.
    expect(again.runs).toBe(3)

    // A digit typed in a Price's value block: the same, by the value block's row.
    updateBlock(ctx, id(30), '20', null)
    step()
    expect(at(across, INV1)).toBeUndefined()
    expect(at(await keeper.fieldsAcross(ctx, [TOTAL], never), INV1)).toEqual(num(60))

    // A node tagged joins the list in place, its row worked out at the next read.
    const added = createBlock(ctx, 'Invoice 3', null, LIST, 'zzz').block.id
    addTag(ctx, added, 'invoice')
    addPropertyValue(ctx, address(added, PRICE), '3', null)
    addPropertyValue(ctx, address(added, QTY), '3', null)
    step()
    const third = await keeper.fieldsAcross(ctx, [TOTAL], never)
    expect(at(third, added)).toEqual(num(9))

    // A read naming no property lets the lists go at the next pass.
    await keeper.fieldsAcross(ctx, [], never)
    addPropertyValue(ctx, address(INV1, QTY), '1', null)
    step()
    expect(keeper.keptList(INVOICE)).toBeUndefined()
  })

  it('waits for a long list read on the thread and its column worked out in slices, and stops when told', async () => {
    const { ctx, keeper, changes } = session({ late: true })
    trashBlock(ctx, TAGSUM)
    trashBlock(ctx, COUNTED)
    const made = Array.from({ length: 12 }, (_, k) => {
      const node = createBlock(ctx, `Invoice ${String(k + 3)}`, null, LIST, `z${String(k).padStart(3, '0')}`).block.id
      addTag(ctx, node, 'invoice')
      addPropertyValue(ctx, address(node, PRICE), String(k + 1), null)
      addPropertyValue(ctx, address(node, QTY), '2', null)
      return node
    })
    changes.drain()
    keeper.open(ctx)
    await keeper.settled()
    expect(await keeper.fieldsAcross(ctx, [TOTAL], () => true)).toBeNull()
    await keeper.settled()
    const across = await keeper.fieldsAcross(ctx, [TOTAL], never)
    expect(made.map((n) => at(across, n))).toEqual(made.map((_, k) => num((k + 1) * 2)))
    expect(at(across, INV1)).toEqual(num(36))
  })
})
