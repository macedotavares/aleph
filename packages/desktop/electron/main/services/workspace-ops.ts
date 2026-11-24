// The workspace's ops (docs/plans/mcp-and-api.md, One library both use):
// a row made, moved, retexted, noted, tagged, given a field's value, ticked,
// removed, trashed; a field defined. Each through Aleph's own services, as
// the backlog script runs them on a throwaway index (`scripts/backlog.ts`)
// and the connections you turn on run them on the open workspace (the MCP,
// the API).
//
// A ref is a block id or a unique start of one (8 characters or more), a
// caller's alias (the backlog's lists, an `open/<area>` under its Open), or
// `$name`, a row an earlier `add` in the same batch named.

import { flattenOrgLabel } from '@aleph/org'
import { generateKeyBetween, LIBRARY_BLOCK_ID, NO_VIEW, picksNodes, type At, type FieldValue, type WorkspaceOp } from '@aleph/shared'
import type { Ctx } from './context.js'
import {
  addPropertyValue,
  addTag,
  addTagProperty,
  createBlock,
  createPropertyDefinition,
  getOptionsContainer,
  getPropertyDefinitions,
  removePropertyValue,
  removeTag,
  setBlockNote,
  setTaskState,
  updateBlock,
  updatePropertyDefinition,
} from './blocks.js'
import { deleteRendering } from './delete-rendering.js'
import { movePlacement } from './placements.js'
import { setBlockKind, setSearchQuery } from './search.js'
import { setBlockView } from './views.js'
import { trashBlock } from './trash.js'
import { refileByCreation } from './library-filing.js'
import { positionAfterLast, positionBeforeFirst } from './positions.js'
import { fieldRowId } from './tag-fields.js'
import { addValueBlock } from './value-blocks.js'
import { bringBack, takeAwayMade } from './take-away.js'
import { noteCopyTakenOut } from './template-declines.js'

type Db = Ctx['db']

export function resolveRef(db: Db, ref: string, named: Map<string, string>, aliases: Readonly<Record<string, string>> = {}): string {
  if (ref.startsWith('$')) {
    const id = named.get(ref.slice(1))
    if (id === undefined) throw new Error(`no row named ${ref} earlier in the batch`)
    return id
  }
  const list = aliases[ref]
  if (list !== undefined) return list
  if (ref.startsWith('open/') && aliases['open'] !== undefined) {
    const name = ref.slice(5)
    const ids = db
      .prepare('SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.content = ?')
      .pluck()
      .all(aliases['open'], name) as string[]
    if (ids.length !== 1) throw new Error(`${ids.length === 0 ? 'no' : 'more than one'} area named “${name}” under Open`)
    return ids[0]!
  }
  if (ref.length < 8) throw new Error(`“${ref}” is too short for an id`)
  const ids = db.prepare('SELECT id FROM blocks WHERE id LIKE ?').pluck().all(`${ref}%`) as string[]
  if (ids.length !== 1) throw new Error(`${ids.length === 0 ? 'no row' : 'more than one row'} with an id starting ${ref}`)
  return ids[0]!
}

/** The place of `blockId` under `parentId`, or its one place outside the Library. */
export function placementOf(db: Db, blockId: string, parentId: string | null): string {
  const rows = db
    .prepare('SELECT id, parent_id AS parent FROM placements WHERE block_id = ?')
    .all(blockId) as Array<{ id: string; parent: string | null }>
  const fit = rows.filter((r) => (parentId === null ? r.parent !== LIBRARY_BLOCK_ID : r.parent === parentId))
  if (fit.length !== 1) {
    throw new Error(`${blockId} has ${fit.length} places${parentId === null ? ' outside the Library: name one with "from"' : ` under ${parentId}`}`)
  }
  return fit[0]!.id
}

export function positionAt(db: Db, parentId: string, at: At | undefined, named: Map<string, string>, aliases: Readonly<Record<string, string>> = {}): string {
  if (at === undefined || at === 'last') return positionAfterLast(db, parentId)
  if (at === 'first') return positionBeforeFirst(db, parentId)
  const after = resolveRef(db, at.after, named, aliases)
  const siblings = db
    .prepare('SELECT block_id AS id, position FROM placements WHERE parent_id = ? ORDER BY position')
    .all(parentId) as Array<{ id: string; position: string }>
  const i = siblings.findIndex((s) => s.id === after)
  if (i === -1) throw new Error(`${after} is not under ${parentId}`)
  return generateKeyBetween(siblings[i]!.position, siblings[i + 1]?.position ?? null)
}

/** A local time, "2026-10-18" or "2026-10-18 09:00", in ms. */
export function localTime(when: string): number {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?$/.exec(when)
  if (m === null) throw new Error(`“${when}” is no time: write 2026-10-18 or 2026-10-18 09:00`)
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0)).getTime()
}

// --- fields -------------------------------------------------------------------------

export function definitionNamed(ctx: Ctx, field: string) {
  const def = getPropertyDefinitions(ctx).find((d) => d.name === field)
  if (def === undefined) throw new Error(`no field named “${field}”`)
  return def
}

/** Every value of the field on the block goes. */
export function clearField(ctx: Ctx, blockId: string, defId: string): number {
  const values = ctx.db
    .prepare('SELECT id FROM block_property_values WHERE property_id = ?')
    .pluck()
    .all(fieldRowId(blockId, defId)) as string[]
  for (const v of values) removePropertyValue(ctx, v)
  return values.length
}

/** A value of the field on the block: one more on a multi field, the one value on a single field. */
export function addFieldValue(ctx: Ctx, blockId: string, field: string, given: FieldValue, named: Map<string, string>, aliases: Readonly<Record<string, string>> = {}): void {
  const def = definitionNamed(ctx, field)
  let value: string
  let ref: string | null = null
  if (typeof given !== 'string') {
    // A node: its link, labelled with its name as a picked value is.
    ref = resolveRef(ctx.db, given.ref, named, aliases)
    const content = ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(ref) as string
    value = flattenOrgLabel(content)
  } else if (picksNodes(def.type, def.valuesMode)) {
    // A field whose values are nodes takes one by its ref: text written there
    // made a new node of the name each time (docs/plans/one-field-type-for-writing.md).
    throw new Error(`“${given}” is text, and ${field} takes a node: give it by "ref"`)
  } else if (def.valuesMode === 'fixed') {
    value = given
    const container = getOptionsContainer(ctx, def.id)
    ref = container === null
      ? null
      : ((ctx.db
          .prepare('SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.content = ?')
          .pluck()
          .get(container, value) as string | undefined) ?? null)
    if (ref === null) throw new Error(`“${value}” is none of ${field}'s options`)
  } else {
    // Text, or a Date's: its own block, as the field's editor makes it, so a window showing the field draws it.
    if (!def.multi) clearField(ctx, blockId, def.id)
    addValueBlock(ctx, { id: fieldRowId(blockId, def.id), blockId, propertyId: def.id }, given, def.type)
    return
  }
  if (!def.multi) clearField(ctx, blockId, def.id)
  addPropertyValue(ctx, { id: fieldRowId(blockId, def.id), blockId, propertyId: def.id }, value, ref)
}

// --- the ops -------------------------------------------------------------------------

/**
 * One op made through Aleph's own services, as the backlog script and the
 * connections make them: what it did, in a line. `named` holds the rows an
 * earlier `add` in the batch named; `aliases` names a caller's own refs
 * (the backlog's lists).
 */
export function applyOp(ctx: Ctx, op: WorkspaceOp, named: Map<string, string>, aliases: Readonly<Record<string, string>> = {}): string {
  const { db } = ctx
  const ref = (r: string) => resolveRef(db, r, named, aliases)
  const at = (parent: string, where: At | undefined) => positionAt(db, parent, where, named, aliases)
  const value = (blockId: string, field: string, given: FieldValue) => addFieldValue(ctx, blockId, field, given, named, aliases)
  switch (op.op) {
    case 'add': {
      const parent = ref(op.parent)
      const id = createBlock(ctx, op.text, null, parent, at(parent, op.at), op.id === undefined ? {} : { id: op.id }).block.id
      for (const tag of op.tags ?? []) addTag(ctx, id, tag)
      if (op.note !== undefined) setBlockNote(ctx, id, op.note)
      for (const [field, values] of Object.entries(op.fields ?? {})) {
        for (const v of Array.isArray(values) ? values : [values]) value(id, field, v)
      }
      if (op.query !== undefined) {
        setBlockKind(ctx, id, 'search')
        setSearchQuery(ctx, id, op.query)
      }
      if (op.view !== undefined) setBlockView(ctx, id, { ...NO_VIEW, ...op.view })
      if (op.created !== undefined) {
        const t = localTime(op.created)
        db.prepare('UPDATE blocks SET created_at = ?, updated_at = ? WHERE id = ?').run(t, t, id)
        // The Library keeps its pages in the order they were made (EA12).
        refileByCreation(db, id)
      }
      if (op.as !== undefined) named.set(op.as, id)
      return `added ${id} under ${parent}: ${op.text.slice(0, 60)}`
    }
    case 'move': {
      const id = ref(op.id)
      const to = ref(op.to)
      movePlacement(ctx, placementOf(db, id, op.from === undefined ? null : ref(op.from)), to, at(to, op.at))
      return `moved ${id} under ${to}`
    }
    case 'text': {
      const id = ref(op.id)
      const type = db.prepare('SELECT type FROM blocks WHERE id = ?').pluck().get(id) as string | null
      updateBlock(ctx, id, op.text, type)
      return `text of ${id}: ${op.text.slice(0, 60)}`
    }
    case 'query': {
      const id = ref(op.id)
      const kind = db.prepare('SELECT kind FROM blocks WHERE id = ?').pluck().get(id) as string | null
      if (kind !== 'search') throw new Error(`${id} is no search node`)
      setSearchQuery(ctx, id, op.query)
      return `query of ${id}`
    }
    case 'note': {
      const id = ref(op.id)
      setBlockNote(ctx, id, op.note)
      return `note of ${id}`
    }
    case 'tag':
      addTag(ctx, ref(op.id), op.tag)
      return `tagged ${op.id} #${op.tag}`
    case 'untag':
      removeTag(ctx, ref(op.id), op.tag)
      return `untagged ${op.id} #${op.tag}`
    case 'field': {
      const id = ref(op.id)
      const value: FieldValue | undefined = op.ref !== undefined ? { ref: op.ref } : op.value
      if (value === undefined) throw new Error('a field op takes a value or a ref')
      addFieldValue(ctx, id, op.field, value, named, aliases)
      return `${op.field} of ${id}: ${op.value ?? op.ref}`
    }
    case 'unfield': {
      const id = ref(op.id)
      const n = clearField(ctx, id, definitionNamed(ctx, op.field).id)
      return `${op.field} of ${id}: ${n} value(s) gone`
    }
    case 'tick':
    case 'untick': {
      const id = ref(op.id)
      setTaskState(ctx, id, op.op === 'tick' ? 'done' : 'todo')
      if (op.op === 'tick' && op.on !== undefined) {
        const t = localTime(op.on)
        db.prepare(`UPDATE blocks SET closed_at = ?, updated_at = ? WHERE id = ? AND task_state = 'done'`).run(t, t, id)
      }
      return `${op.op === 'tick' ? 'ticked' : 'unticked'} ${id}`
    }
    case 'task': {
      const id = ref(op.id)
      setTaskState(ctx, id, op.state)
      return `task of ${id}: ${op.state ?? 'none'}`
    }
    case 'take-away': {
      // What an undo of a row it made does: gone for good, held for a redo.
      const id = ref(op.id)
      return `${takeAwayMade(ctx, id)} ${id}`
    }
    case 'bring-back': {
      // A row taken away for good is no row until it's back: its id as given.
      const id = op.id
      bringBack(ctx, id)
      return `brought back ${id}`
    }
    case 'remove': {
      const id = ref(op.id)
      deleteRendering(ctx, placementOf(db, id, op.from === undefined ? null : ref(op.from)))
      return `removed ${id}${op.from === undefined ? '' : ` from ${op.from}`}`
    }
    case 'trash': {
      // What Delete on its last place does to a node: the file then writes
      // none of its places, and the rows only it held go with it.
      const id = ref(op.id)
      // A copy of a Template row stays out of its node, as a Delete in Aleph
      // leaves it (docs/plans/template-rows-you-delete.md).
      noteCopyTakenOut(ctx, id)
      trashBlock(ctx, id)
      return `trashed ${id}`
    }
    case 'define': {
      // What a new field in a tag's Fields makes: its definition under
      // Properties, its Options when its values are fixed, and the binding.
      if (getPropertyDefinitions(ctx).some((d) => d.name === op.field)) throw new Error(`a field named “${op.field}” exists already`)
      const def = createPropertyDefinition(ctx, op.field, op.type ?? 'free', op.multi ?? false).id
      if (op.options !== undefined) {
        updatePropertyDefinition(ctx, def, { valuesMode: 'fixed' })
        const container = getOptionsContainer(ctx, def)
        if (container === null) throw new Error(`a ${op.type ?? 'free'} field takes no options`)
        for (const name of op.options) createBlock(ctx, name, null, container, positionAfterLast(db, container))
      }
      addTagProperty(ctx, op.tag, def)
      return `defined ${op.field} on #${op.tag}: ${def}`
    }
    case 'definition': {
      // A field's settings, through the service its settings rows call: a
      // field a variable sets stays single whatever the patch says.
      const def = definitionNamed(ctx, op.field)
      const after = updatePropertyDefinition(ctx, def.id, {
        ...(op.multi === undefined ? {} : { multi: op.multi }),
        ...(op.partOf === undefined ? {} : { partOf: op.partOf }),
      })
      return `${op.field}: multi ${after.multi}, part of ${after.partOf === true}`
    }
    default:
      throw new Error(`unknown op: ${JSON.stringify(op)}`)
  }
}

