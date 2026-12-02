// Shared service context and row mappers.
//
// Services hold ALL local business logic (rule §1/§2). The IPC layer is
// routing only — it destructures arguments and calls a service function,
// exactly as the Tauri command wrappers did.

import type { SemanticIndex } from './semantic-search.js'
import type { SearchKeeper } from './search-kept.js'
import type { ListKeeper } from './list-kept.js'
import type { HolderKeeper } from './holders-kept.js'
import type { UnlinkedKeeper } from './unlinked-kept.js'
import type { ListFilters } from './list-filter.js'
import type { ActivityLog } from './activity-log.js'
import type { WriteLine } from './write-line.js'
import type { WorkspaceHistory } from '../history/workspace-history.js'
import type { VersionIndexes } from '../history/version-indexes.js'
import type { Database } from 'better-sqlite3'
import type { Block, BlockKind, CalendarDay, ContentKind, Placement, WorkspaceDevices } from '@aleph/shared'
import { readNames } from './names.js'

/**
 * What every service function needs: the database, and a way to tell the
 * background flusher the org file is stale.
 *
 * `requestOrgSync` is the port of `OrgSyncTx.try_send(())`. It must stay
 * non-blocking — the whole point of the debounced flusher is that a write
 * command returns as soon as SQLite is updated, keeping file I/O off the
 * keystroke path.
 */
export interface Ctx {
  db: Database
  requestOrgSync: () => void
  /**
   * The open workspace's write line (EA15b part 3, `write-line.ts`): a large
   * write of your own runs through it in slices, and every other call waits
   * its turn behind it. Absent in tests and in a past version, where every
   * write runs in one go.
   */
  line?: WriteLine
  /** The open workspace's semantic index; absent in tests and without a model. */
  semantic?: SemanticIndex
  /**
   * The open workspace's search results, kept current as the writes come
   * (EA8, `search-kept.ts`); absent in tests and in a past version, where a
   * search runs its query whole.
   */
  searches?: SearchKeeper
  /**
   * The open workspace's long sorted lists and the Library's orphans, kept
   * as the writes come (EA10, `list-kept.ts`); absent in tests and in a
   * past version, where a read sorts its list whole.
   */
  lists?: ListKeeper
  /**
   * The open workspace's nodes many values name, their holders kept in
   * References' order as the writes come (EA15b part 9, `holders-kept.ts`);
   * absent in tests and in a past version, where a read reads them whole.
   */
  holders?: HolderKeeper
  /**
   * The open workspace's pages whose names many rows say, their Unlinked
   * mentions kept in their order as the writes come (EA15b part 10,
   * `unlinked-kept.ts`); absent in tests and in a past version, where a
   * read reads them whole.
   */
  unlinked?: UnlinkedKeeper
  /**
   * The open workspace's Calendar days, kept in date order as the writes come
   * (`days-kept.ts`, E110); absent in tests and in a past version, where a read
   * reads them whole.
   */
  days?: { list(db: Database): Promise<CalendarDay[]> }
  /**
   * The open workspace's filtered lists, the rows each shows kept as the
   * writes come (`list-filter.ts`, docs/plans/view-filter.md); absent in
   * tests that read no filtered list.
   */
  filters?: ListFilters
  /**
   * The app a connection you turned on writes for (the MCP, the API): a row
   * it makes says so, and its edit of yours marks it until your next
   * (docs/plans/mcp-and-api.md, F6). Absent for your own writes.
   */
  actor?: string
  /** The open workspace's key, which a copy of rows stamps on its payload. */
  workspace?: string
  /** The open workspace's activity log; absent in tests. */
  activity?: ActivityLog
  /**
   * The workspace's folder in app data, beside its index: what is the
   * workspace's and no part of the file (the sidebar's settings). Absent in
   * tests.
   */
  indexDir?: string
  /**
   * The workspace's folder: what is the workspace's beside its files, in
   * `.aleph/` (the Library's view, EA12c). Absent in tests.
   */
  folder?: string
  /**
   * This computer among the workspace's devices (EA13b, docs/plans/ea13-devices-in-sync.md,
   * §5): its name, and who last changed a row's text from another device,
   * and when, as the takes heard it. Absent in tests and without a document.
   */
  devices?: DevicesView
    /** The open workspace's history (H1, docs/plans/history.md); absent without git. */
  history?: WorkspaceHistory
  /** The versions a node's history has open for reading (H2). */
  versions?: VersionIndexes
  /**
   * The index is a past version's copy (H2): Aleph's upkeep runs on it, but
   * a day is found, never made, so a page can't exist there alone.
   */
  pastVersion?: true
  /**
   * You left a row: what you wrote becomes a version, at the save it waits
   * for, or now when nothing waits (docs/plans/history.md, When it commits).
   */
  cutVersion?: () => void
  /**
   * History is opening: a save still waiting goes now, and what the saves
   * wrote becomes a version, so the newest version is the page as you left it.
   */
  settleVersion?: () => Promise<void>
}

/** This computer among the workspace's devices, as a service reads it. */
export interface DevicesView {
  name: string
  /** The device whose take last changed `id`'s text, and when that edit was made; null when none did lately. */
  textFrom(id: string): { by: string; at: number } | null
  /** Every device that shares the workspace, this computer first (EA13c). */
  list(): WorkspaceDevices
}

/** Milliseconds since the epoch. Matches the Rust `now_ms`. */
export function nowMs(): number {
  return Date.now()
}

// --- row shapes as SQLite returns them -------------------------------------

export interface BlockRow {
  id: string
  content: string
  type: string | null
  kind: string | null
  created_at: number
  updated_at: number
  template_tag?: string | null
  template_source_id?: string | null
  note?: string | null
  task_state?: string | null
  closed_at?: number | null
  code_header?: string | null
  clip_place?: string | null
  clip_document?: string | null
  aliases?: string | null
}

export interface PlacementRow {
  id: string
  block_id: string
  parent_id: string | null
  position: string
  created_at: number
  is_reference?: number
}

// --- mappers ---------------------------------------------------------------

/**
 * SQLite gives snake_case columns; the shared types are camelCase and are the
 * contract the renderer already programs against. Mapping in one place keeps
 * every service honest about that boundary.
 */
export function toBlock(row: BlockRow): Block {
  const block: Block = {
    id: row.id,
    content: row.content,
    type: (row.type as ContentKind | null) ?? null,
    kind: (row.kind as BlockKind | null) ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
  // The Rust skips serializing this when absent, so an undefined stays
  // undefined rather than becoming an explicit null.
  if (row.template_tag !== undefined && row.template_tag !== null) {
    block.templateTag = row.template_tag
  }
  // Only the queries that select it carry a note (`getBlock`, `getChildren`).
  if (row.note !== undefined && row.note !== null && row.note !== '') block.note = row.note
  // The same two queries carry the task state (O8).
  if (row.task_state === 'todo' || row.task_state === 'done') block.task = row.task_state
  // And when a done task was ticked.
  if (row.task_state === 'done' && typeof row.closed_at === 'number') block.closedAt = row.closed_at
  // And a code block's header (C3).
  if (row.code_header !== undefined && row.code_header !== null && row.code_header !== '') {
    block.codeHeader = row.code_header
  }
  // And a clipping's place (MD2), and the PDF it came from (MD2b).
  if (row.clip_place !== undefined && row.clip_place !== null && row.clip_place !== '') {
    block.clipPlace = row.clip_place
  }
  if (row.clip_document !== undefined && row.clip_document !== null && row.clip_document !== '') {
    block.clipDocument = row.clip_document
  }
  // Its other names, where the query selects them (`getBlock`).
  const aliases = readNames(row.aliases)
  if (aliases.length > 0) block.aliases = aliases
  return block
}

export function toPlacement(row: PlacementRow): Placement {
  return {
    id: row.id,
    blockId: row.block_id,
    parentId: row.parent_id,
    position: row.position,
    createdAt: row.created_at,
    isReference: (row.is_reference ?? 0) !== 0,
  }
}

/** The column list every `toBlock` caller must select, in order. */
export const BLOCK_COLUMNS =
  'id, content, type, kind, created_at, updated_at, template_tag, template_source_id'

/** The column list every `toPlacement` caller must select. */
export const PLACEMENT_COLUMNS = 'id, block_id, parent_id, position, created_at, is_reference'

/**
 * Errors thrown by services. The `NotFound:` / `Database error:` prefixes are
 * the Rust's, kept so anything matching on them still matches.
 */
export class AppError extends Error {
  constructor(
    readonly kind: 'Database' | 'NotFound' | 'InvalidInput' | 'Io',
    message: string,
  ) {
    super(
      `${kind === 'Database' ? 'Database error' : kind === 'Io' ? 'I/O error' : kind}: ${describe(message)}`,
    )
    this.name = 'AppError'
  }

  static notFound(what: string): AppError {
    return new AppError('NotFound', what)
  }

  static invalidInput(what: string): AppError {
    return new AppError('InvalidInput', what)
  }
}

/**
 * Every `notFound` call site passes an identifier, and an identifier can
 * arrive blank — the renderer sends `''` for a block it has not resolved yet.
 * That produced `NotFound: ` with nothing after the colon, which says only
 * that something, somewhere, was missing. Name the shape of the hole instead.
 */
function describe(message: string): string {
  if (message === '') return '(empty identifier)'
  if (message.trim() === '') return `(blank identifier, ${message.length} chars)`
  return message
}
