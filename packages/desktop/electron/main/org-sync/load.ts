// org text -> SQLite.
//
// Port of the Rust `load_into_sqlite`. This is deliberately NOT in
// `packages/org`: it is not a pure parse. After folding the flat block list
// into rows it runs its repair passes that mutate the database, several
// destructively, and it broadcasts tag templates. `packages/org` holds only
// the two pure halves, parse and serialize.
//
// See docs/plans/a1-org-spec/read-path.md for the rule-by-rule specification.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { MONTH_NAMES, canonicalTagName, generateKeyBetween, normalizeTagColorName } from '@aleph/shared'
import { ANCHOR_LABELS, seedIfNeeded } from '../db/seed.js'
import {
  extractInlineLinks,
  indexToKey,
  parse,
  parsePreamble,
  parseOrgLink,
  parsePropertyValues,
  parseSolePlacementHeading,
  resolveDrawerKey,
  buildPropertySlugIndex,
  ANCHOR_IDS,
  DAYS_BLOCK_ID,
  FIELDS_KIND,
  LIBRARY_BLOCK_ID,
  OPTIONS_KIND,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  SCHEMA_BLOCK_ID,
  TAGS_BLOCK_ID,
  TEMPLATE_KIND,
  VALUE_HEADING_KIND,
  slugifyPropertyName,
  type OrgBlock,
  type OrgTagTask,
} from '@aleph/org'
import { dropSchemaBlocksFromLibrary } from '../services/schema-blocks.js'
import { dropCalendarBlocksFromLibrary, sortCalendar } from '../services/calendar-blocks.js'
import { convertDayClonesToLinks, convertSoleLinkWrappers } from './clone-repairs.js'
import { settleDateValues } from './date-stamps.js'
import { reconcileAllLibraryFiling } from '../services/library-filing.js'
import { migrateToSearchResult } from '../services/search-result-sources.js'
import { stripOrgLinks } from '../services/placements.js'
import { readDrawerView } from '../services/views.js'
import { blockLabel } from '../services/code-blocks.js'
import { namesColumn, normalizeNames } from '../services/names.js'
import { renameTag, rewriteSavedQueries } from '../services/blocks.js'
import { ensureTagColors } from '../services/tag-colors.js'
import { inheritedTagFields, loadTagExtends, type PendingExtends } from '../services/tag-lineage.js'
import { reconcileTaskFieldsAtLoad } from '../services/tag-tasks.js'
import { fieldRowId, settleStoredSources } from '../services/tag-fields.js'
import { positionAfterLast } from '../services/positions.js'

export interface LoadOptions {
  /**
   * Broadcast a tag's template subtree onto every block carrying that tag.
   *
   * Injected rather than imported. The Rust has the org module reach into the
   * commands module here, which is a circular dependency; passing it in
   * expresses the same call, in the same place, without one. Behaviour is
   * unchanged — it is still invoked once per distinct tag, after the tree
   * loads and before the resurrection pass.
   */
  syncTagTemplate?: (db: Database, tag: string, now: number) => void
  /** Overridable for tests. Defaults to the wall clock. */
  now?: number
}

/**
 * Load an org file and restore the anchors — the sequence the app must always
 * use.
 *
 * The order is load-then-seed, and it is not interchangeable: the fold wipes
 * `placements`, so an anchor the org file does not mention (Favorites, in a
 * file written before it existed) loses its placement and disappears from the
 * outline. Seeding afterwards puts it back. Callers should use this rather
 * than calling the two directly.
 */
export function loadWorkspace(db: Database, content: string, opts: LoadOptions = {}): void {
  loadIntoSqlite(db, content, opts)
  seedIfNeeded(db)
}

/**
 * Wipe and rebuild every org-derived table from `content`.
 *
 * `trash`, `graph_node_positions`, `asset_widths` and `schema_version`
 * deliberately survive.
 * Wiping trash would un-delete every soft-deleted block on each reload, which
 * is the historic pill-resurrection bug.
 */
export function loadIntoSqlite(db: Database, content: string, opts: LoadOptions = {}): void {
  const now = opts.now ?? Date.now()
  const blocks = parse(content)

  // Foreign keys are off for the whole load: property values and
  // tag_properties reference rows that are inserted later.
  db.pragma('foreign_keys = OFF')

  const searchIndex = tableExists(db, 'search_fts')
  const run = db.transaction(() => {
    // Cmd+F's index is rebuilt once, after the load (V31): its triggers rest
    // until then. Inside the transaction, so a failed load leaves them on.
    if (searchIndex) db.prepare('INSERT OR IGNORE INTO search_fts_paused (id) VALUES (1)').run()

    // Snapshot BEFORE the trash table is touched. The resurrection pass reads
    // this to decide whether a referenced-but-missing block gets a Library
    // placement; without the snapshot, resurrecting a pill would un-delete
    // the block it points at.
    const trashedSet = new Set(
      (db.prepare('SELECT block_id FROM trash').all() as Array<{ block_id: string }>).map(
        r => r.block_id,
      ),
    )

    for (const table of [
      'block_tags',
      'block_property_values',
      'block_properties',
      'block_hidden_fields',
      'block_views',
      'tag_properties',
      'property_definitions',
      'block_search_queries',
      'tag_colors',
      'tag_extends',
      'tag_tasks',
      'tag_trails',
      'placements',
      'blocks',
      'org_preamble',
    ]) {
      db.prepare(`DELETE FROM ${table}`).run()
    }
    // The lines before the first heading, which belong to no block. The
    // writer puts them back first.
    const preamble = parsePreamble(content)
    if (preamble !== '') db.prepare('INSERT INTO org_preamble (id, text) VALUES (1, ?)').run(preamble)

    // Pre-create the anchors so foreign keys from property definitions and
    // tag_properties resolve — those load before the main tree.
    //
    // Seed each one with the :CREATED: the org file actually carries. The main
    // loop upserts anchors with a conflict clause whose SET list omits
    // created_at, so whatever is written here is final — and using the load
    // clock meant every anchor's timestamp was rewritten on every launch,
    // dirtying the source of truth with no user edit.
    const parsedAnchorCreated = new Map<string, number>()
    for (const b of blocks) {
      if (b.id !== null && b.createdAt !== null && (ANCHOR_IDS as readonly string[]).includes(b.id)) {
        parsedAnchorCreated.set(b.id, b.createdAt)
      }
    }
    // An anchor the file never mentions — Favorites, in a workspace written
    // before it existed — has no timestamp to recover. Falling back to the
    // clock would restamp it on every launch, which is the same churn this
    // whole change removes, just narrowed to one block. Inherit Root's
    // instead: the workspace's own creation moment is both meaningful and
    // deterministic. `now` applies only to a genuinely new workspace, where
    // there is no Root either.
    const anchorFallback = parsedAnchorCreated.get(ROOT_BLOCK_ID) ?? now
    // Created with its label, which only matters for an anchor the file does
    // not carry — a workspace written before Schema existed. One that IS in
    // the file has its content overwritten by the main tree pass below, so
    // whatever the user's file says still wins.
    const insertAnchor = db.prepare(
      'INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
    )
    for (const id of ANCHOR_IDS) {
      insertAnchor.run(id, ANCHOR_LABELS[id] ?? '', parsedAnchorCreated.get(id) ?? anchorFallback, now)
    }

    if (tableExists(db, 'tag_schemas')) db.prepare('DELETE FROM tag_schemas').run()

    const propDefIdByBlock = loadPropertyDefinitions(db, blocks, now)
    loadTagProperties(db, blocks, now)

    // Preload for the property-restoration loop, which would otherwise be N+1.
    const propDefIds = new Set(
      (db.prepare('SELECT id FROM property_definitions').all() as Array<{ id: string }>).map(
        r => r.id,
      ),
    )
    const propDefNames = new Map<string, string>(
      (
        db
          .prepare(
            'SELECT pd.id AS id, b.content AS content FROM property_definitions pd JOIN blocks b ON b.id = pd.id',
          )
          .all() as Array<{ id: string; content: string }>
      ).map(r => [r.id, r.content]),
    )
    const propSlugToIds = new Map<string, string[]>()
    for (const [id, name] of propDefNames) {
      const slug = slugifyPropertyName(name)
      if (slug === null) continue
      const list = propSlugToIds.get(slug)
      if (list) list.push(id)
      else propSlugToIds.set(slug, [id])
    }
    const tagPropSet = new Set(
      (
        db.prepare('SELECT tag, property_id FROM tag_properties').all() as Array<{
          tag: string
          property_id: string
        }>
      ).map(r => `${r.tag}|${r.property_id}`),
    )

    const pendingExtends: PendingExtends[] = []
    const pendingTagTasks: PropLookups['pendingTagTasks'] = []
    loadBlockTree(db, blocks, now, {
      propDefIds,
      propDefNames,
      propSlugToIds,
      tagPropSet,
      propDefIdByBlock,
      pendingExtends,
      pendingTagTasks,
    })

    runRepairPasses(db, now, trashedSet, opts, pendingExtends, pendingTagTasks)
    if (searchIndex) db.prepare('DELETE FROM search_fts_paused').run()
  })

  run()

  // The FTS triggers do not fire reliably through the transactional
  // delete-and-reinsert cycle with foreign keys off, so rebuild explicitly.
  if (tableExists(db, 'blocks_fts')) {
    db.exec("INSERT INTO blocks_fts(blocks_fts) VALUES('rebuild');")
  }
  if (searchIndex) db.exec("INSERT INTO search_fts(search_fts) VALUES('rebuild');")
  if (tableExists(db, 'notes_fts')) db.exec("INSERT INTO notes_fts(notes_fts) VALUES('rebuild');")

  db.pragma('foreign_keys = ON')
}

function tableExists(db: Database, name: string): boolean {
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name = ?")
    .get(name) as { n: number }
  return row.n > 0
}

/** Property types that were formats of text, retired 2026-09-29. */
const RETIRED_TYPES: ReadonlySet<string> = new Set(['url', 'image', 'file', 'location'])

// ---------------------------------------------------------------------------
// Pass 1 — property definitions, from the Properties anchor's direct children
// ---------------------------------------------------------------------------

/**
 * Load the definitions themselves and report which id each heading got.
 *
 * The returned map is keyed by the parsed heading OBJECT, so pass 3 can adopt
 * exactly the id used here rather than re-deriving it. A definition with no
 * `:ID:` gets a fresh uuid, and re-deriving would mint a second one — leaving
 * the definition's options parented to a block that does not exist.
 */
function loadPropertyDefinitions(
  db: Database,
  blocks: OrgBlock[],
  now: number,
): Map<OrgBlock, string> {
  const insertBlock = db.prepare(
    'INSERT INTO blocks (id, content, type, note, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?) ' +
      'ON CONFLICT(id) DO UPDATE SET content = excluded.content, note = excluded.note, updated_at = excluded.updated_at',
  )
  const insertPlacement = db.prepare(
    'INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  )
  const insertDef = db.prepare(
    'INSERT OR REPLACE INTO property_definitions ' +
      '(id, type, multi, values_mode, suggest_saved, default_value, set_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )

  const defIdByBlock = new Map<OrgBlock, string>()
  let propertiesLevel: number | null = null
  // Counts across the WHOLE file, and is not reset by a second Properties
  // section — matching the original.
  let positionCounter = 0

  for (const block of blocks) {
    const opensSection =
      block.id === PROPERTIES_BLOCK_ID ||
      (block.level === 1 && block.content === 'Properties' && block.id === null)

    if (opensSection) {
      propertiesLevel = block.level
      continue
    }
    if (propertiesLevel === null) continue
    if (block.level <= propertiesLevel) {
      propertiesLevel = null
      continue
    }
    // Deeper descendants are skipped but do NOT close the section.
    if (block.level !== propertiesLevel + 1) continue

    const defId = block.id ?? randomUUID()
    const createdAt = block.createdAt ?? now
    // Absent :TYPE: means text; absent :MULTI: means TRUE. Note the asymmetry:
    // a present :MULTI: is true only for the literal string "true". The four
    // types that were formats load as text (docs/plans/property-types.md);
    // a type this build doesn't know is kept as written, for a newer one.
    // A file written before system variables types a field showing the
    // block's time `created` or `edited`: a Date set by that variable now
    // (docs/plans/system-variables.md).
    const systemType = block.propType === 'created' || block.propType === 'edited' ? block.propType : null
    const ptype =
      block.propType === null || RETIRED_TYPES.has(block.propType) ? 'text' : systemType !== null ? 'date' : block.propType
    const setBy = systemType ?? block.propSetBy
    const multi = block.propMulti ?? true
    // Absent :VALUES: means freeform and absent :SUGGEST: means true — the
    // pair that reproduces what every property did before the flags existed.
    // An unrecognised :VALUES: falls back to freeform: the safe direction is
    // the one that accepts what the user types. `tagged` is read so that
    // step 14b can turn it into a search result.
    const valuesMode =
      block.propValuesMode === 'fixed' || block.propValuesMode === 'tagged' ? block.propValuesMode : 'freeform'
    const suggestSaved = block.propSuggest ?? true

    const updatedAt = block.updatedAt ?? createdAt
    insertBlock.run(defId, block.content, block.note, createdAt, updatedAt)
    insertPlacement.run(randomUUID(), defId, PROPERTIES_BLOCK_ID, indexToKey(positionCounter), now)
    // Its default (FD4), as the drawer holds it.
    insertDef.run(defId, ptype, multi ? 1 : 0, valuesMode, suggestSaved ? 1 : 0, block.propDefault, setBy, createdAt, updatedAt)
    defIdByBlock.set(block, defId)
    positionCounter += 1
  }

  return defIdByBlock
}

// ---------------------------------------------------------------------------
// Pass 2 — tag -> property bindings, in four accepted encodings
// ---------------------------------------------------------------------------

function loadTagProperties(db: Database, blocks: OrgBlock[], now: number): void {
  const insertTagProp = db.prepare(
    'INSERT OR IGNORE INTO tag_properties (tag, property_id, position, created_at) VALUES (?, ?, ?, ?)',
  )
  const findDefByName = db.prepare(
    'SELECT pd.id AS id FROM property_definitions pd JOIN blocks b ON b.id = pd.id WHERE b.content = ?',
  )
  const insertBlock = db.prepare(
    'INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  )
  const insertPlacement = db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  )
  const insertDef = db.prepare(
    "INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES (?, 'text', 1, ?, ?)",
  )
  const requiredByTag: Array<[string, string]> = []
  const hasTagSchemas = tableExists(db, 'tag_schemas')
  const insertTagSchema = hasTagSchemas
    ? db.prepare('INSERT OR IGNORE INTO tag_schemas (tag, key, created_at) VALUES (?, ?, ?)')
    : null

  let tagsLevel: number | null = null
  let currentTag: string | null = null
  let position = 0
  // Whether the walk is inside a `:KIND: fields` container (encoding D).
  let inFields = false

  for (const block of blocks) {
    const opensSection =
      block.id === TAGS_BLOCK_ID ||
      (block.level === 1 && block.content === 'Tags' && block.id === null)

    if (opensSection) {
      tagsLevel = block.level
      currentTag = null
      continue
    }
    if (tagsLevel === null) continue
    if (block.level <= tagsLevel) {
      tagsLevel = null
      currentTag = null
      continue
    }

    if (block.level === tagsLevel + 1) {
      // Tag blocks: content is already tag-stripped by the parser.
      currentTag = block.content
      position = 0
      inFields = false

      // (A) legacy :SCHEMA: — a drawer listing definition ids. Nothing
      // writes it now; the current encoding is (D) below.
      if (block.schemaIds.length > 0) {
        block.schemaIds.forEach((id, i) => insertTagProp.run(currentTag, id, i, now))
        continue
      }

      // (B) legacy :SCHEMA_KEYS: — property NAMES, minted if unknown. This is
      // the only path that can create a definition without it appearing under
      // the Properties anchor.
      if (block.schemaKeys.length > 0) {
        for (const key of block.schemaKeys) {
          const found = findDefByName.get(key) as { id: string } | undefined
          let defId = found?.id
          if (defId === undefined) {
            defId = randomUUID()
            insertBlock.run(defId, key, now, now)
            // After the Properties anchor's last row, as a valid key. The port
            // wrote `a${position}`, which is invalid from 10 on and sorts
            // `a10` before `a2`.
            insertPlacement.run(randomUUID(), defId, PROPERTIES_BLOCK_ID, positionAfterLast(db, PROPERTIES_BLOCK_ID), now)
            insertDef.run(defId, now, now)
          }
          insertTagProp.run(currentTag, defId, position, now)
          insertTagSchema?.run(currentTag, key, now)
          position += 1
        }
      }
      continue
    }

    // A tag's containers. Entering `Fields` resets the binding counter so
    // encoding D numbers from zero even when a legacy encoding already ran.
    if (block.level === tagsLevel + 2 && currentTag !== null) {
      if (block.kind === FIELDS_KIND) {
        inFields = true
        position = 0
        // `:REQUIRED:` rides on the container: the flag is per-(tag,
        // property), and the binding row below has no drawer to carry it.
        for (const id of block.requiredIds) requiredByTag.push([currentTag, id])
        continue
      }
      inFields = false
      // (C) pre-Stage-2 encoding — a grandchild whose whole content is a
      // sole id-link. Live in workspace.org and both backups. Note this uses
      // the id-only form, never `ref:`.
      const link = parseOrgLink(block.content)
      if (link !== null) {
        insertTagProp.run(currentTag, link.uuid, position, now)
        position += 1
      }
      continue
    }

    // (D) current encoding — a sole link inside the tag's Fields container.
    if (inFields && block.level === tagsLevel + 3 && currentTag !== null) {
      const sole = parseSolePlacementHeading(block.content)
      if (sole !== null) {
        insertTagProp.run(currentTag, sole.uuid, position, now)
        position += 1
      }
    }
    // Deeper levels are ignored.
  }

  // Applied after the walk: the rows have to exist before they can be
  // flagged, and a `:REQUIRED:` entry naming a binding the tag does not hold
  // is simply dropped by the WHERE clause. An entry is a field's drawer key,
  // or its definition id in a file written before 2026-09-28.
  const defs = db
    .prepare('SELECT pd.id AS id, b.content AS name FROM property_definitions pd JOIN blocks b ON b.id = pd.id')
    .all() as Array<{ id: string; name: string }>
  const defIds = new Set(defs.map(d => d.id))
  const slugToIds = buildPropertySlugIndex(defs)
  const setRequired = db.prepare(
    'UPDATE tag_properties SET required = 1 WHERE tag = ? AND property_id = ?',
  )
  for (const [tag, entry] of requiredByTag) {
    const id = defIds.has(entry) ? entry : resolveDrawerKey(entry, defIds, slugToIds)
    if (id !== null) setRequired.run(tag, id)
  }
}

// ---------------------------------------------------------------------------
// Pass 3 — the block tree
// ---------------------------------------------------------------------------

interface PropLookups {
  propDefIds: Set<string>
  propDefNames: Map<string, string>
  propSlugToIds: Map<string, string[]>
  tagPropSet: Set<string>
  /** Definition heading -> the id pass 1 gave it. See {@link loadPropertyDefinitions}. */
  propDefIdByBlock: Map<OrgBlock, string>
  /**
   * Filled by the tree pass: each tag heading's `:EXTENDS:` names, in file
   * order, for the repair passes to resolve once every tag is in.
   */
  pendingExtends: PendingExtends[]
  /** Filled by the tree pass: each tag heading's task keys, as read (T9). */
  pendingTagTasks: Array<{ tagId: string; task: OrgTagTask }>
}

function loadBlockTree(
  db: Database,
  blocks: OrgBlock[],
  now: number,
  lookups: PropLookups,
): void {
  const insertBlock = db.prepare(
    'INSERT INTO blocks (id, content, type, kind, template_tag, template_source_id, note, task_state, closed_at, planning, last_repeat, code_header, aliases, created_at, updated_at) ' +
      'VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
      'ON CONFLICT(id) DO UPDATE SET ' +
      'content = excluded.content, type = excluded.type, kind = excluded.kind, ' +
      'template_tag = excluded.template_tag, template_source_id = excluded.template_source_id, ' +
      'note = excluded.note, task_state = excluded.task_state, closed_at = excluded.closed_at, ' +
      'planning = excluded.planning, last_repeat = excluded.last_repeat, code_header = excluded.code_header, aliases = excluded.aliases, ' +
      'updated_at = excluded.updated_at',
  )
  const insertSearchQuery = db.prepare(
    'INSERT OR REPLACE INTO block_search_queries (block_id, query_json, updated_at) VALUES (?, ?, ?)',
  )
  const insertTag = db.prepare(
    'INSERT OR REPLACE INTO block_tags (block_id, tag, created_at) VALUES (?, ?, ?)',
  )
  const insertPlacement = db.prepare(
    'INSERT OR REPLACE INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  )
  const insertClonePlacement = db.prepare(
    'INSERT OR REPLACE INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, ?)',
  )
  const insertTagColor = db.prepare('INSERT OR REPLACE INTO tag_colors (tag_id, color) VALUES (?, ?)')
  const insertTagTrails = db.prepare('INSERT OR IGNORE INTO tag_trails (tag_id) VALUES (?)')
  const insertProp = db.prepare(
    'INSERT OR IGNORE INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
  const findProp = db.prepare('SELECT id FROM block_properties WHERE block_id = ? AND key = ?')
  const hasFieldRow = db.prepare('SELECT 1 FROM block_properties WHERE block_id = ? AND property_id = ?')
  const insertHidden = db.prepare(
    'INSERT OR IGNORE INTO block_hidden_fields (block_id, property_id, created_at) VALUES (?, ?, ?)',
  )
  const insertView = db.prepare(
    'INSERT OR REPLACE INTO block_views (block_id, sort_by, sort_property_id, sort_desc, group_property_id, hide_done, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
  const insertValueBlock = db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  )
  const insertValue = db.prepare(
    'INSERT OR IGNORE INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?)',
  )

  const parentStack: Array<[number, string]> = []
  const siblingIndex = new Map<string, number>()
  let skipChildrenLevel: number | null = null
  let tagsSubtreeLevel: number | null = null
  // The level of the Properties heading, while the walk is inside its subtree.
  // Pass 1 owns the DEFINITIONS; everything below them is ordinary content —
  // a definition's children are its options (`src/lib/property-options.ts`),
  // and an option can be a tagged block, a search block or a clone link, all
  // of which only this pass knows how to load.
  let propertiesSubtreeLevel: number | null = null

  const nextPosition = (parentId: string): string => {
    const idx = siblingIndex.get(parentId) ?? 0
    siblingIndex.set(parentId, idx + 1)
    return indexToKey(idx)
  }

  // Every row keeps its :ID: (docs/plans/row-ids-and-times.md), so a second
  // heading with an ID already loaded is a copy made outside Aleph, a subtree
  // copied in Emacs: a block of its own, with a fresh ID. Read as a second
  // place of the first, its text used to overwrite the first's.
  const seenIds = new Set<string>()

  // The calendar's dates, for a row the file gives no :CREATED:: the day
  // above it, at midnight. A year is its first day, a month its first.
  const calendarYear = new Map<string, number>()
  const calendarMonth = new Map<string, readonly [number, number]>()
  const calendarDate = new Map<string, number>()
  const calendarDateOf = (blockId: string, parentId: string | null, content: string): number | null => {
    const text = content.trim()
    if (parentId === DAYS_BLOCK_ID && /^\d{4}$/u.test(text)) {
      const y = Number(text)
      calendarYear.set(blockId, y)
      calendarDate.set(blockId, new Date(y, 0, 1).getTime())
    } else if (parentId !== null && calendarYear.has(parentId)) {
      const m = MONTH_NAMES.indexOf(text)
      if (m >= 0) {
        const y = calendarYear.get(parentId)!
        calendarMonth.set(blockId, [y, m])
        calendarDate.set(blockId, new Date(y, m, 1).getTime())
      }
    } else if (parentId !== null && calendarMonth.has(parentId) && /^\d{1,2}$/u.test(text)) {
      const [y, m] = calendarMonth.get(parentId)!
      calendarDate.set(blockId, new Date(y, m, Number(text)).getTime())
    }
    return calendarDate.get(blockId) ?? null
  }
  const dateAbove = (): number | null => {
    for (let i = parentStack.length - 1; i >= 0; i--) {
      const date = calendarDate.get(parentStack[i]![1])
      if (date !== undefined) return date
    }
    return null
  }

  for (const [index, block] of blocks.entries()) {
    if (skipChildrenLevel !== null) {
      if (block.level <= skipChildrenLevel) skipChildrenLevel = null
      else continue
    }
    if (tagsSubtreeLevel !== null && block.level <= tagsSubtreeLevel) {
      tagsSubtreeLevel = null
    }
    if (propertiesSubtreeLevel !== null && block.level <= propertiesSubtreeLevel) {
      propertiesSubtreeLevel = null
    }

    // Legacy top-level `* Tags` / `* Properties` sections have dedicated
    // loaders; skip them and their children here.
    if (
      block.level === 1 &&
      (block.content === 'Tags' || block.content === 'Properties') &&
      block.id === null
    ) {
      if (block.content === 'Properties') propertiesSubtreeLevel = block.level
      else skipChildrenLevel = block.level
      continue
    }

    // A definition heading: pass 1 already inserted the block, its placement
    // under the anchor and its :TYPE: / :MULTI:. Re-inserting here would give
    // it a second placement and make the serializer treat it as a clone. It
    // still goes on the parent stack, so its options find their parent.
    if (propertiesSubtreeLevel !== null && block.level === propertiesSubtreeLevel + 1) {
      const defId = lookups.propDefIdByBlock.get(block)
      while (parentStack.length > 0 && parentStack[parentStack.length - 1]![0] >= block.level) {
        parentStack.pop()
      }
      // Pass 1 walks the same headings with the same guards, so a miss is not
      // reachable; skipping the subtree is the safe reading of it either way.
      if (defId === undefined) {
        skipChildrenLevel = block.level
        continue
      }
      parentStack.push([block.level, defId])
      continue
    }

    const isPropertiesAnchor = block.id === PROPERTIES_BLOCK_ID
    if (block.id === TAGS_BLOCK_ID) tagsSubtreeLevel = block.level

    while (parentStack.length > 0 && parentStack[parentStack.length - 1]![0] >= block.level) {
      parentStack.pop()
    }
    const parentId: string | null =
      block.level === 1 ? null : (parentStack[parentStack.length - 1]?.[1] ?? null)

    // A sole-link heading DIRECTLY under a tag block is the pre-Stage-2
    // schema encoding, already folded into tag_properties by pass 2.
    // Dropping it keeps the tag's loose children to actual template content.
    //
    // Depth matters now: the same heading one level deeper is a binding
    // inside the tag's `Fields` container, and that one has to become a real
    // clone placement — the container's children ARE the bindings, which is
    // the whole point of the shape.
    if (
      tagsSubtreeLevel !== null &&
      block.level === tagsSubtreeLevel + 2 &&
      block.id === null &&
      parseSolePlacementHeading(block.content) !== null
    ) {
      continue
    }

    // A heading with no drawer whose whole content is a sole link is a
    // PLACEMENT of an existing block, not a block of its own. `ref:` persists
    // is_reference across reloads; without it the categorization-vs-reference
    // distinction collapses on the next load. One with a note under it is a
    // block holding that note (O6): a placement has nowhere to keep it. So
    // is a task (O8): the keyword is the block's, and so is a planning line.
    //
    // And so is one with headings under it, which only a hand edit makes
    // (Emacs; Aleph never writes one): a wrapper holding the link, with the
    // children under it. As a placement it had no place for them, and they
    // moved up to its parent. The writer gives it a drawer, like any wrapper.
    // Not inside Tags, where a Fields binding is a link and nothing else.
    const hasChildren = (blocks[index + 1]?.level ?? 0) > block.level
    const wrapsChildren = hasChildren && tagsSubtreeLevel === null
    if (block.id === null && block.note === '' && block.task === null && block.planning === null && !wrapsChildren) {
      const sole = parseSolePlacementHeading(block.content)
      if (sole !== null) {
        if (parentId !== null) {
          insertClonePlacement.run(
            randomUUID(),
            sole.uuid,
            parentId,
            nextPosition(parentId),
            now,
            sole.isReference ? 1 : 0,
          )
        }
        // Not pushed onto the parent stack: a clone link has no children.
        // At level 1 there is no parent, so the heading produces nothing.
        continue
      }
    }

    // A heading with no :ID: (typed in Emacs, or written before every row
    // kept one) gets a fresh one, which the next save writes.
    const blockId = block.id !== null && !seenIds.has(block.id) ? block.id : randomUUID()
    seenIds.add(blockId)
    const ownDate = calendarDateOf(blockId, parentId, block.content)
    const blockCreatedAt = block.createdAt ?? ownDate ?? dateAbove() ?? now
    const blockUpdatedAt = block.updatedAt ?? blockCreatedAt

    // A value's heading (FD5, docs/plans/fields.md): the value's block, named
    // by its holder's drawer line, with no place in the outline; its
    // children are its own. The kind is the file's alone.
    const isValueHeading = block.kind === VALUE_HEADING_KIND && parentId !== null
    insertBlock.run(
      blockId,
      block.content,
      isValueHeading ? null : block.kind,
      block.templateTag,
      block.templateSourceId,
      block.note,
      block.task,
      // A done time belongs to a done task (O8b): one left on anything else
      // (Emacs unticked it and kept the line, say) is not kept.
      block.task === 'done' ? block.closedAt : null,
      block.planning,
      block.lastRepeat,
      // A code block's header (C3); the parser reads one under no other kind.
      block.codeHeader,
      // Its other names (docs/plans/other-names.md). A tag's name is schema
      // and a calendar block's its date: theirs are dropped, and the next
      // save leaves them out.
      parentId === TAGS_BLOCK_ID || ownDate !== null
        ? null
        : namesColumn(normalizeNames(block.aliases, blockLabel(block.content, block.kind))),
      blockCreatedAt,
      blockUpdatedAt,
    )

    if (block.kind === 'search' && block.queryJson !== null) {
      insertSearchQuery.run(blockId, block.queryJson, now)
    }

    for (const tag of block.tags) insertTag.run(blockId, tag, now)

    if (parentId !== null && !isValueHeading) {
      insertPlacement.run(randomUUID(), blockId, parentId, nextPosition(parentId), now)
      // A tag's colour (docs/plans/tag-colours.md): kept on a block directly
      // under Tags when it is one of the twelve names, or one of the first
      // palette's retired names, which read as their Carbon replacement and
      // hold it from the next save. Anything else reads as unset, and the
      // repair pass assigns one the next save writes.
      if (parentId === TAGS_BLOCK_ID) {
        const color = normalizeTagColorName(block.color)
        if (color !== null) insertTagColor.run(blockId, color)
      }
      // The tags it extends (docs/plans/t7-tag-inheritance.md), kept on a
      // block directly under Tags and resolved once every tag is read.
      if (parentId === TAGS_BLOCK_ID && block.extends.length > 0) {
        lookups.pendingExtends.push({ tagId: blockId, names: block.extends })
      }
      // Its task setting (docs/plans/t9-tag-driven-tasks.md), kept on a
      // block directly under Tags.
      if (parentId === TAGS_BLOCK_ID && block.tagTask !== null) {
        lookups.pendingTagTasks.push({ tagId: blockId, task: block.tagTask })
      }
      // Whether it joins every new trail (docs/plans/trails.md, TR1), kept
      // on a block directly under Tags.
      if (parentId === TAGS_BLOCK_ID && block.tagTrails) insertTagTrails.run(blockId)
    }

    // Group drawer values by key. Two shapes feed in: the legacy one line
    // holding every value space-joined, and the current one line per value.
    // Merging across lines is what stops a UNIQUE(property_id, position)
    // violation from silently dropping everything after the first.
    const grouped: Array<[string, Array<[string, string | null]>]> = []
    const keyIndex = new Map<string, number>()
    for (const [key, rawValue] of block.properties) {
      const parsed = parsePropertyValues(rawValue)
      const at = keyIndex.get(key)
      if (at !== undefined) grouped[at]![1].push(...parsed)
      else {
        keyIndex.set(key, grouped.length)
        grouped.push([key, parsed])
      }
    }

    for (const [key, parsedRaw] of grouped) {
      const propertyId = resolveDrawerKey(key, lookups.propDefIds, lookups.propSlugToIds)
      const source =
        propertyId !== null &&
        block.tags.some(tag => lookups.tagPropSet.has(`${tag}|${propertyId}`))
          ? 'tag'
          : 'adhoc'

      // Collapse identical (label, ref) pairs. Older builds could write
      // `:prop@X: [[id:Y][L]] [[id:Y][L]]`, and listing one value twice for a
      // property is meaningless anyway.
      const seen = new Set<string>()
      const parsedValues = parsedRaw.filter(([v, r]) => {
        const k = `${v}\u0000${r ?? ''}`
        if (seen.has(k)) return false
        seen.add(k)
        return true
      })

      // A key with no value is no field: a tag's empty field is read from the
      // tag (P3), and the writer writes no line for an empty one.
      if (parsedValues.length === 0) continue

      const legacyValue = parsedValues.map(([v, r]) => (r === null ? stripOrgLinks(v) : v)).join(', ')
      const displayKey =
        propertyId !== null ? (lookups.propDefNames.get(propertyId) ?? key) : key

      // A defined field's row takes the id its empty field reads under, so
      // the id holds across a rebuild (../services/tag-fields.ts).
      const propId = propertyId !== null ? fieldRowId(blockId, propertyId) : randomUUID()
      insertProp.run(propId, blockId, displayKey, legacyValue, source, propertyId, now, now)
      // The INSERT may have been ignored because a row already existed, so
      // read back the id that actually owns this (block, key).
      const existing = findProp.get(blockId, displayKey) as { id: string } | undefined
      const actualPropId = existing?.id ?? propId

      parsedValues.forEach(([val, refId], pos) => {
        // Every value needs a backing block, so the UI always has an outline
        // item to render rather than a bare pill.
        let actualRefId = refId
        let label = val
        if (actualRefId === null) {
          // A whole-line value: free text, or text holding pills (O5). Its
          // block holds the line as written, the label is its plain text, and
          // it stays unplaced like every value block the app makes. It used to
          // get a Library placement here, which counts as a second rendering
          // and turned the cell into a pill that can't be typed into.
          actualRefId = randomUUID()
          insertValueBlock.run(actualRefId, val, now, now)
          label = stripOrgLinks(val)
        }
        insertValue.run(randomUUID(), actualPropId, label, actualRefId, pos, now, now)
      })
    }

    // The tag fields × took off this block (P3), by the keys their values
    // would carry. A key that names no definition is dropped, and so is a
    // mark on a field the block holds a value in: an edit outside Aleph
    // that wrote both shows the value.
    for (const key of block.hiddenKeys) {
      const propertyId = resolveDrawerKey(key, lookups.propDefIds, lookups.propSlugToIds)
      if (propertyId === null || hasFieldRow.get(blockId, propertyId) !== undefined) continue
      insertHidden.run(blockId, propertyId, now)
    }

    // The list's view (V1, docs/plans/views.md). A field named by a key that
    // names no definition is dropped, and the rest of the view stays.
    const view = readDrawerView(block, (key) => resolveDrawerKey(key, lookups.propDefIds, lookups.propSlugToIds))
    if (view !== null) {
      insertView.run(
        blockId,
        view.sort?.by ?? null,
        view.sort?.propertyId ?? null,
        view.sort?.desc === true ? 1 : 0,
        view.groupPropertyId,
        view.hideDone ? 1 : 0,
        now,
      )
    }

    parentStack.push([block.level, blockId])

    // The Properties anchor's direct children are owned by pass 1; the walk
    // enters the subtree anyway to pick up the options below them.
    if (isPropertiesAnchor) propertiesSubtreeLevel = block.level
  }
}

// ---------------------------------------------------------------------------
// The eleven repair passes
// ---------------------------------------------------------------------------

/**
 * Create each tag's `Fields` / `Template` containers and move its existing
 * content into them.
 *
 * A tag block's children used to mean two different things at once: sole-link
 * headings were schema bindings and everything else was the template. The two
 * containers separate them, and `:KIND:` identifies each one — by name would
 * mean a typo in Emacs destroys a tag's schema, by position would mean a
 * reorder does.
 */
function ensureTagContainers(db: Database, now: number): void {
  const tagBlocks = db
    .prepare(
      'SELECT p.block_id AS id, b.content AS name FROM placements p ' +
        'JOIN blocks b ON b.id = p.block_id ' +
        'WHERE p.parent_id = ? AND b.content != \'\' ' +
        'AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position ASC',
    )
    .all(TAGS_BLOCK_ID) as Array<{ id: string; name: string }>
  if (tagBlocks.length === 0) return

  const findContainer = db.prepare(
    'SELECT b.id AS id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? AND b.kind = ? AND b.id NOT IN (SELECT block_id FROM trash) ' +
      'ORDER BY p.position ASC LIMIT 1',
  )
  const insertContainer = db.prepare(
    'INSERT INTO blocks (id, content, type, kind, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?)',
  )
  const insertPlacement = db.prepare(
    'INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at, is_reference) ' +
      'VALUES (?, ?, ?, ?, ?, ?)',
  )
  // Loose = a plain, live block. A search node on a tag page is not
  // template content: the copy seeded onto tagged blocks keeps its text and
  // loses its query, so each tagged block got a dead "(Untitled Search)".
  const looseChildren = db.prepare(
    'SELECT p.id AS placement_id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? AND b.kind IS NULL ' +
      'AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position ASC',
  )
  const lastChildKey = db.prepare('SELECT MAX(position) FROM placements WHERE parent_id = ?').pluck()
  const countChildren = db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck()
  const reparent = db.prepare('UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
  const bindingsFor = db.prepare(
    'SELECT property_id FROM tag_properties WHERE tag = ? ORDER BY position ASC',
  )

  for (const tag of tagBlocks) {
    const bindings = (bindingsFor.all(tag.name) as Array<{ property_id: string }>).map(
      r => r.property_id,
    )
    let fieldsId = (findContainer.get(tag.id, FIELDS_KIND) as { id: string } | undefined)?.id
    // A tag that inherits fields (T7) lists them in its Fields, so it has one.
    if (fieldsId === undefined && (bindings.length > 0 || inheritedTagFields(db, tag.name).length > 0)) {
      fieldsId = randomUUID()
      insertContainer.run(fieldsId, 'Fields', FIELDS_KIND, now, now)
      insertPlacement.run(randomUUID(), fieldsId, tag.id, indexToKey(0), now, 0)
    }
    if (fieldsId !== undefined) {
      // `is_reference = 1`: a binding REFERENCES the definition. Writing it
      // as a categorization would make the definition look like it lives
      // under the tag, and the distinction is lost on the next load.
      bindings.forEach((propertyId, i) => {
        insertPlacement.run(randomUUID(), propertyId, fieldsId, indexToKey(i), now, 1)
      })
    }

    const loose = looseChildren.all(tag.id) as Array<{
      placement_id: string
    }>
    let templateId = (findContainer.get(tag.id, TEMPLATE_KIND) as { id: string } | undefined)?.id
    if (templateId === undefined && loose.length > 0) {
      templateId = randomUUID()
      insertContainer.run(templateId, 'Template', TEMPLATE_KIND, now, now)
      insertPlacement.run(randomUUID(), templateId, tag.id, indexToKey(1), now, 0)
    }
    if (templateId !== undefined && loose.length > 0) {
      // After what the container already holds. Numbering from a0 gave the
      // swept rows the same keys as the existing template content; into an
      // empty container, a0… is still right.
      const last = lastChildKey.get(templateId) as string | null
      const count = (countChildren.get(templateId) as number) ?? 0
      let key = last
      loose.forEach((row, i) => {
        try {
          key = last === null ? indexToKey(i) : generateKeyBetween(key, null)
        } catch {
          key = indexToKey(count + i)
        }
        reparent.run(templateId, key, row.placement_id)
      })
    }
  }
}

/**
 * Tag blocks saved under their display name. From 2026-09-27 the Tags outline
 * showed a tag's `_` as a space, and Enter at the end of a tag's row stored
 * the spaced form in the tag block: its carriers kept `recipe_book`, the
 * block said `recipe book`, fields added then bound to the spaced name, and
 * the next load made a second, empty `recipe_book` block for the carriers.
 * `updateBlock` now stores a tag block's name in Org form; this repairs a
 * workspace already hit. The spaced block takes its Org name back, with its
 * bindings, template marks and saved queries, and the empty twin goes: the
 * loader made it, and nothing was ever written in it. A twin that holds
 * anything is a merge, for the user, and both stay as they are.
 */
function foldSpacedTagBlocks(db: Database, now: number): void {
  const spaced = db
    .prepare(
      'SELECT b.id AS id, b.content AS name FROM blocks b JOIN placements p ON p.block_id = b.id ' +
        "WHERE p.parent_id = ? AND b.content LIKE '% %' AND b.id NOT IN (SELECT block_id FROM trash)",
    )
    .all(TAGS_BLOCK_ID) as Array<{ id: string; name: string }>
  for (const { id, name } of spaced) {
    const next = canonicalTagName(name)
    if (next === '' || next === name) continue
    const twins = db
      .prepare(
        'SELECT b.id AS id FROM blocks b JOIN placements p ON p.block_id = b.id ' +
          'WHERE p.parent_id = ? AND b.content = ? AND b.id != ? AND b.id NOT IN (SELECT block_id FROM trash)',
      )
      .all(TAGS_BLOCK_ID, next, id) as Array<{ id: string }>
    if (twins.some(t => !isEmptyTagTwin(db, t.id, next))) {
      console.warn(`[org] tag block "${name}" keeps its name: "${next}" is a tag with content of its own`)
      continue
    }
    const trash = db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)')
    for (const t of twins) trash.run(t.id, now)
    db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(next, now, id)
    db.prepare('UPDATE block_tags SET tag = ? WHERE tag = ?').run(next, name)
    db.prepare('UPDATE tag_properties SET tag = ? WHERE tag = ?').run(next, name)
    db.prepare('UPDATE blocks SET template_tag = ? WHERE template_tag = ?').run(next, name)
    rewriteSavedQueries(db, 'tag', 'tag', name, next, now)
    rewriteSavedQueries(db, 'tag', 'tags', name, next, now)
  }
}

/** A tag block nobody wrote in: no rows, no note, no fields, nothing pointing at it. */
function isEmptyTagTwin(db: Database, id: string, name: string): boolean {
  const holds = db
    .prepare(
      'SELECT ' +
        "((SELECT note FROM blocks WHERE id = ?) != '') " +
        '+ EXISTS(SELECT 1 FROM placements p WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash)) ' +
        '+ EXISTS(SELECT 1 FROM tag_properties WHERE tag = ?) ' +
        '+ EXISTS(SELECT 1 FROM block_property_values WHERE ref_block_id = ?) ' +
        "+ EXISTS(SELECT 1 FROM blocks WHERE instr(content, '[[id:' || ? || ']') > 0 OR instr(content, '[[ref:' || ? || ']') > 0) " +
        'AS n',
    )
    .get(id, id, name, id, id, id) as { n: number }
  return holds.n === 0
}

function renameTagsOrgCannotRead(db: Database): void {
  const names = (
    db
      .prepare(
        'SELECT tag AS name FROM block_tags UNION SELECT tag FROM tag_properties ' +
          'UNION SELECT b.content FROM blocks b JOIN placements p ON p.block_id = b.id ' +
          'WHERE p.parent_id = ?',
      )
      .all(TAGS_BLOCK_ID) as Array<{ name: string }>
  ).map(r => r.name)
  const taken = new Set(names)
  // The load flushes the file itself once it is done.
  const ctx = { db, requestOrgSync: () => {} }
  for (const name of names) {
    if (!name.includes('-')) continue
    const next = name.replace(/-/g, '_')
    if (taken.has(next)) {
      console.warn(`[org] tag "${name}" keeps its "-": "${next}" is already a tag`)
      continue
    }
    renameTag(ctx, name, next)
    taken.delete(name)
    taken.add(next)
  }
}

/**
 * Passes 5 to 7 of the load: what becomes of a block the file has no heading
 * for. A link or a value pointing at it makes it a row again, the trash
 * record gives way to a value using it, and a trash record with no row goes.
 *
 * Shared with the open that skips the load (`compact.ts`): it drops what the
 * last write left out of the file, then settles the rest through here, so
 * the kept index ends where a rebuild of that file would. Returns the blocks
 * it gave a Library entry.
 */
export function settleUnheadedBlocks(db: Database, now: number, trashedSet: ReadonlySet<string>): string[] {
  const filed: string[] = []
  // 5. Resurrect referenced-but-unheaded blocks. A pill or a property value
  //    can point at a uuid with no heading; without a backing row the pill
  //    clicks through to nothing.
  //
  //    Inline-link targets become Library citizens — they were first-class
  //    blocks the user mentioned. Property-value-only targets get a row but no
  //    placement: a value block lives solely as that reference and should not
  //    acquire a Library home implicitly. A target in `trashedSet` gets a row
  //    so existing pills still render their label, but never a placement, so
  //    every "NOT IN trash" filter keeps hiding it.
  {
    const contentLinked = new Map<string, string>()
    for (const row of db
      .prepare('SELECT content FROM blocks WHERE id NOT IN (SELECT block_id FROM trash)')
      .all() as Array<{ content: string }>) {
      for (const [uuid, label] of extractInlineLinks(row.content)) {
        if (!contentLinked.has(uuid)) contentLinked.set(uuid, label)
      }
    }
    const propLinked = new Map<string, string>()
    for (const row of db
      .prepare(
        'SELECT ref_block_id, value FROM block_property_values WHERE ref_block_id IS NOT NULL',
      )
      .all() as Array<{ ref_block_id: string; value: string }>) {
      if (!propLinked.has(row.ref_block_id)) propLinked.set(row.ref_block_id, row.value)
    }

    const exists = db.prepare('SELECT COUNT(*) AS n FROM blocks WHERE id = ?')
    const insertStub = db.prepare(
      'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
    )
    const insertPlacement = db.prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    const createStub = (uuid: string, label: string, withLibrary: boolean): boolean => {
      if ((exists.get(uuid) as { n: number }).n > 0) return false
      insertStub.run(uuid, label, now, now)
      if (withLibrary) {
        // After every Library entry, as a valid key: `z` plus four uuid
        // characters, which this used, is one fractional-indexing refuses.
        insertPlacement.run(randomUUID(), uuid, LIBRARY_BLOCK_ID, positionAfterLast(db, LIBRARY_BLOCK_ID), now)
      }
      return true
    }

    for (const [uuid, label] of contentLinked) {
      const library = !trashedSet.has(uuid)
      if (createStub(uuid, label, library) && library) filed.push(uuid)
    }
    for (const [uuid, label] of propLinked) {
      if (contentLinked.has(uuid)) continue
      createStub(uuid, label, false)
    }
  }

  // 6. A live property-value reference contradicts "trashed", so untrash.
  db.prepare(
    'DELETE FROM trash WHERE block_id IN (' +
      'SELECT DISTINCT ref_block_id FROM block_property_values WHERE ref_block_id IS NOT NULL)',
  ).run()

  // 7. A trash row whose block the file no longer holds stays: it is the
  //    trash list, ids and times, which the Trash view reads back from
  //    history (TV1, docs/plans/trash-view.md). It went until 2026-10-09,
  //    and every open emptied the trash.

  return filed
}

function runRepairPasses(
  db: Database,
  now: number,
  trashedSet: Set<string>,
  opts: LoadOptions,
  pendingExtends: PendingExtends[],
  pendingTagTasks: PropLookups['pendingTagTasks'],
): void {
  // 1. The org file is the source of truth: a heading that came back overrides
  //    its trash record, e.g. the user re-added it by editing the file.
  db.prepare('DELETE FROM trash WHERE block_id IN (SELECT id FROM blocks)').run()

  // 1a. The tags each tag extends (T7), by the names the file gives. Before
  //     3a renames any tag, so a name means what the file says, and before
  //     3b', so a tag an `:EXTENDS:` brought into being takes a colour. Links
  //     that would close a cycle are dropped.
  loadTagExtends(db, pendingExtends, now)
  // 1b. Each tag's task setting (T9): the mode word, and the field and its
  //     two options by the ids their links carry. A mode other than `on`
  //     or `off` reads as none.
  {
    const insert = db.prepare(
      'INSERT OR REPLACE INTO tag_tasks (tag_id, mode, field_id, done_id, todo_id) VALUES (?, ?, ?, ?, ?)',
    )
    const idOf = (raw: string | null) => (raw === null ? null : (parseOrgLink(raw.trim())?.uuid ?? null))
    for (const { tagId, task } of pendingTagTasks) {
      if (task.mode !== 'on' && task.mode !== 'off') continue
      insert.run(tagId, task.mode, idOf(task.field), idOf(task.done), idOf(task.todo))
    }
  }

  // 2. Self-heal orphan template copies. A block with a template_tag but no
  //    source is a leftover; clearing the tag makes it ordinary content again
  //    and unblocks re-seeding if the user re-applies the tag.
  db.prepare(
    'UPDATE blocks SET template_tag = NULL WHERE template_tag IS NOT NULL AND template_source_id IS NULL',
  ).run()

  // 3. Trash empty template ghosts. DESTRUCTIVE, so the gates matter: the copy
  //    must have no children, no note, no checkbox, exactly one placement, and no inbound
  //    property value. Those preserve anything the user actually built on.
  db.prepare(
    'INSERT OR REPLACE INTO trash (block_id, trashed_at) ' +
      'SELECT b.id, ? FROM blocks b ' +
      "WHERE b.template_tag IS NOT NULL AND b.content = '' AND b.note = '' AND b.task_state IS NULL " +
      '  AND b.id NOT IN (SELECT block_id FROM trash) ' +
      '  AND (SELECT COUNT(*) FROM placements WHERE block_id = b.id) = 1 ' +
      '  AND NOT EXISTS (' +
      '    SELECT 1 FROM placements cp JOIN blocks cb ON cb.id = cp.block_id ' +
      '    WHERE cp.parent_id = b.id AND cb.id NOT IN (SELECT block_id FROM trash)) ' +
      '  AND NOT EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = b.id)',
  ).run(now)

  // 3a. Tag names Org can read. Until 2026-09-27 a typed name had its spaces
  //     and punctuation turned into `-`, which Org's tag grammar does not
  //     allow: Emacs and uniorg read `:nova-etiqueta:` as part of the
  //     heading's title. Every such tag takes `_` in place of `-`, once,
  //     through the rename the Tags outline uses, so its carriers, its tag
  //     block, template copies, `Fields` bindings and saved queries follow.
  //     A name whose `_` form is already taken stays as it is: two tags
  //     becoming one is a merge, and a merge is not a repair's to make.
  //
  //     Before 3b and 4, so the containers and the broadcast see the new
  //     names.
  foldSpacedTagBlocks(db, now)
  renameTagsOrgCannotRead(db)

  // 3b. Give every tag its `Fields` and `Template` containers.
  //
  //     This IS the migration off the `:SCHEMA:` drawer (decisions #1/#8).
  //     The loader accepts all four binding encodings and fills
  //     `tag_properties`; here the bindings it found become real `ref:`
  //     clones under a container, and the serializer then only ever writes
  //     the new shape. Idempotent, so it is a no-op from the second launch.
  //
  //     Containers are created only when there is something to put in them.
  //     Thirty-four empty containers across seventeen tags would be exactly
  //     the drawer noise this shape exists to remove.
  //
  //     MUST run before the template broadcast below: once `Fields` is a
  //     child of the tag block, a broadcast sourced from the tag block would
  //     clone the container itself onto every tagged block in the workspace.
  ensureTagContainers(db, now)

  // 3b'. Give every tag a colour (docs/plans/tag-colours.md). A tag typed in
  //      Emacs has no `:COLOR:`, and one with a name outside the twelve reads
  //      as unset; both take the next colour the walk gives, and the initial
  //      sync after this load writes it to the file. Idempotent: a tag with
  //      a colour keeps it.
  ensureTagColors(db)

  // 3c. Remove template copies that were cloned from a system container.
  //
  //     A `Fields` / `Template` / `Options` block is structure, never
  //     content, so a copy of one should never have existed. A `syncTagTemplate`
  //     that fell back to the tag block when a tag had no `Template`
  //     container put one on every block carrying that tag — about 180 of
  //     them in the author's workspace before it was caught.
  //
  //     Matched by `template_source_id` pointing at a container, so it only
  //     ever removes blocks this bug created. Their children go with them:
  //     a cloned container's contents are as meaningless as the container.
  {
    const bad = db
      .prepare(
        'SELECT b.id AS id FROM blocks b JOIN blocks src ON src.id = b.template_source_id ' +
          'WHERE src.kind IN (?, ?, ?)',
      )
      .all(FIELDS_KIND, TEMPLATE_KIND, OPTIONS_KIND) as Array<{ id: string }>
    if (bad.length > 0) {
      const trash = db.prepare(
        'INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)',
      )
      const kids = db.prepare('SELECT block_id FROM placements WHERE parent_id = ?')
      const seen = new Set<string>()
      const sweep = (id: string): void => {
        if (seen.has(id)) return
        seen.add(id)
        trash.run(id, now)
        for (const k of kids.all(id) as Array<{ block_id: string }>) sweep(k.block_id)
      }
      for (const row of bad) sweep(row.id)
    }
  }

  // 4. Broadcast each tag's template. Catches drift from direct org edits and
  //    brings blocks tagged before the template existed up to date.
  //    A tag no block carries still broadcasts when a tag that extends it
  //    is carried (T7): its Template reaches those blocks.
  if (opts.syncTagTemplate) {
    const tags = (
      db
        .prepare(
          'SELECT DISTINCT tag FROM block_tags UNION ' +
            'SELECT DISTINCT ancestor FROM tag_lineage WHERE tag IN (SELECT tag FROM block_tags)',
        )
        .all() as Array<{ tag: string }>
    ).map(r => r.tag)
    for (const tag of tags) opts.syncTagTemplate(db, tag, now)
  }

  settleUnheadedBlocks(db, now, trashedSet)

  // 8. Each field row's source: `tag` when a tag of its block binds it,
  //    directly or through a tag it extends, `adhoc` otherwise. The tree
  //    pass read the direct bindings alone. A tag's empty fields have no row
  //    (P3, docs/plans/p3-tag-changes-without-a-row-per-block.md): they are
  //    read from the tag, so nothing is seeded per block.
  settleStoredSources(db)

  // 8b. A task a mapped field disagrees with, after an edit outside Aleph,
  //     takes the keyword's word (T9, Q7). The loader gives and takes no
  //     box: the file's keywords are the truth.
  reconcileTaskFieldsAtLoad(db, now)

  // 9. (Library citizenship for tagged blocks now comes from step 15, the
  //    filing pass, which covers every kind of node the Library holds.)

  // 10. Collapse duplicate (block_id, parent_id) placements. A block cannot be
  //     a child of the same parent twice; duplicates make it render twice and
  //     trip React's duplicate-key warning. Keep the earliest row.
  db.prepare(
    'DELETE FROM placements WHERE id IN (' +
      'SELECT id FROM placements WHERE rowid NOT IN (' +
      'SELECT MIN(rowid) FROM placements GROUP BY block_id, parent_id))',
  ).run()

  // 11. The FTS rebuild happens after COMMIT, in the caller.

  // 12. Schema blocks are configuration, so they get no entry of their own in
  //     the Library. Binding a property into a tag's `Fields` container used
  //     to file the definition there, which is how `difficulty` and `company`
  //     ended up listed between `Varatojo` and `Ethan Sorel`.
  dropSchemaBlocksFromLibrary(db)

  // 13. Calendar years, months and days have one home, under Calendar. An
  //     @-mention of a day used to clone it and file it in the Library, and
  //     step 9 files a tagged day there too. The Library placement then
  //     counted as canonical, so the next save moved the day's body under the
  //     Library.
  dropCalendarBlocksFromLibrary(db)

  // 13b. The calendar in date order. Days used to go in the order they were
  //      first visited; an older file is put in order here, once.
  sortCalendar(db)

  // 13c. The clone surface's two repairs (./clone-repairs.ts): a day placed
  //      outside its month becomes a row holding its link, and a row that is
  //      one link and nothing else becomes a placement of the node, as its
  //      blur would make it. After the calendar settles, before filing.
  convertDayClonesToLinks(db)
  convertSoleLinkWrappers(db)

  // 14. Relabel values saved with an empty label. A value typed into after
  //     `+` made it kept the empty label it was created with, so the drawer
  //     read `[[id:X][]]` while X held the text. X is what the cell shows,
  //     so X's text becomes the label, and the next save writes it out.
  const unlabelled = db
    .prepare(
      'SELECT bpv.id AS id, b.content AS content FROM block_property_values bpv ' +
        'JOIN blocks b ON b.id = bpv.ref_block_id ' +
        "WHERE bpv.value = '' AND TRIM(b.content) != ''",
    )
    .all() as Array<{ id: string; content: string }>
  const relabel = db.prepare('UPDATE block_property_values SET value = ? WHERE id = ?')
  for (const { id, content } of unlabelled) relabel.run(stripOrgLinks(content), id)

  // 14a. Date values (./date-stamps.ts): a stamp line takes its value
  //      string, and a link to a calendar day, the form before DT1, becomes
  //      the day's stamp in a block of its own. The next save writes it.
  settleDateValues(db, now)

  // 14b. Search result (docs/plans/property-types.md): the Values mode
  //      `tagged`, and a Fixed property whose Options hold only searches,
  //      become the type, their searches moved under the definition. The
  //      next save writes the new shape.
  migrateToSearchResult(db, now)

  // 15. The Library files itself (O7, ../services/library-filing.ts): tagged
  //     nodes, clones in two or more places, link targets with no place, and
  //     orphans. Last, so it sees every placement the passes above settled.
  //     A file written before O7 changes once here: an untagged node with one
  //     place outside the Library loses its Library entry, and the next save
  //     writes its body at that place.
  reconcileAllLibraryFiling(db)
}
