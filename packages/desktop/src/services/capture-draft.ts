import { present, type Block, type BlockTag, type BlockWithPlacement, type CaptureDraft } from '@aleph/shared'
import { answerLocally } from '../lib/ipc.js'
import { bridgeBump } from './data-version-bridge.js'

// Quick capture's draft (docs/plans/capture-draft.md): the one row the
// capture window holds, which nothing else sees until Enter lands it in
// today. The window answers the calls about it here, before the main
// process, so the row primitive draws and edits it as any row (rule §10) and
// never knows it is a draft: its block, text, tags, note and checkbox come
// from the draft, and it has no fields, children or other places until it
// lands. Every other call goes to the main process as before.

/** Whether this renderer is quick capture's window (`#capture`, main.tsx). */
export const IN_CAPTURE_WINDOW = typeof window !== 'undefined' && window.location.hash === '#capture'

type Listener = (draft: CaptureDraft | null) => void

let current: CaptureDraft | null = null
const listeners = new Set<Listener>()

/** The window's draft: null between a landing (or a throw-away) and the next capture. */
export const captureDraft = {
  get(): CaptureDraft | null {
    return current
  },
  set(next: CaptureDraft | null): void {
    current = next
    for (const listener of listeners) listener(next)
  },
  /** Hear every change, to save it with the app. Returns the unsubscribe. */
  subscribe(listener: Listener): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

function change(patch: Partial<CaptureDraft>): CaptureDraft {
  const next = { ...present(current, 'the draft'), ...patch }
  captureDraft.set(next)
  return next
}

/**
 * The draft's writes never reach the main process, so no change set names
 * them (EA6): the draft lands what its own write changed, as one would.
 */
function landed<T>(value: T, ...topics: string[]): Promise<T> {
  bridgeBump(topics)
  return Promise.resolve(value)
}

function draftBlock(d: CaptureDraft): Block {
  return {
    id: d.id,
    content: d.content,
    type: null,
    kind: null,
    createdAt: d.createdAt,
    updatedAt: d.createdAt,
    note: d.note,
    ...(d.task !== null ? { task: d.task } : {}),
  }
}

/** The draft as the row the window draws: one place, of its own, under nothing yet. */
export function draftRow(d: CaptureDraft): BlockWithPlacement {
  return {
    block: draftBlock(d),
    placement: { id: d.id, blockId: d.id, parentId: null, position: 'a0', createdAt: d.createdAt, isReference: false },
    placementCount: 1,
    propValueRefCount: 0,
    referenceCount: 1,
    tags: d.tags,
    isClone: false,
  }
}

/**
 * The draft's answers to the calls a capture row makes about itself, as the
 * main process would give them, read from a probe of the live window
 * (2026-10-11). Answered at the call, under the data service, so everything
 * the service does after a write (a tag's wave) and the undo history run as
 * for any row, and a write names the topics its change set would. Undefined
 * for a call that isn't the draft's; one that names the draft and isn't here
 * is refused, as the main process refuses an id it doesn't know.
 */
export function answerForDraft(channel: string, args: Record<string, unknown> | undefined): Promise<unknown> | undefined {
  const d = current
  if (d === null || args === undefined) return undefined
  if (channel === 'get_children_of') {
    const ids = args['parentIds']
    return Array.isArray(ids) && ids.length > 0 && ids.every((id) => id === d.id)
      ? Promise.resolve(ids.map(() => []))
      : undefined
  }
  const named = [args['id'], args['blockId'], args['parentId'], args['placementId']].includes(d.id)
  if (!named) return undefined
  switch (channel) {
    case 'get_block':
      return Promise.resolve(draftBlock(d))
    case 'get_block_row':
      return Promise.resolve(draftRow(d))
    case 'update_block':
      return landed(draftBlock(change({ content: String(args['content']) })), `block:${d.id}`)
    case 'set_block_note':
      return landed(change({ note: String(args['note']) }).note, `block:${d.id}`)
    case 'set_task_state':
      change({ task: args['state'] === 'todo' || args['state'] === 'done' ? args['state'] : null })
      return landed({ parents: [], fields: [], repeat: null }, `block:${d.id}`, `properties:${d.id}`)
    case 'get_block_tags':
      return Promise.resolve(d.tags.map((tag): BlockTag => ({ blockId: d.id, tag, createdAt: d.createdAt })))
    // A tag's template, fields and task setting come when the row lands.
    case 'add_tag': {
      const tag = String(args['tag'])
      if (!d.tags.includes(tag)) change({ tags: [...d.tags, tag] })
      return landed({ tagBlockCreated: null, seeded: [] }, `tags:${d.id}`, `block:${d.id}`)
    }
    case 'remove_tag':
      change({ tags: d.tags.filter((t) => t !== args['tag']) })
      return landed([], `tags:${d.id}`, `block:${d.id}`)
    case 'settle_labels':
    case 'take_relabel_receipt':
    case 'find_property_owner':
    case 'link_row_clone_of':
      return Promise.resolve(null)
    case 'may_have_other_names':
    case 'is_block_trashed':
    case 'is_clone_placement':
      return Promise.resolve(false)
    case 'get_block_properties':
    case 'get_missing_required_props':
    case 'get_children':
    case 'get_block_ancestors':
      return Promise.resolve([])
    case 'get_placement_count':
    case 'get_rendering_count':
    case 'get_place_count':
    case 'get_reference_count':
      return Promise.resolve(1)
    default:
      return Promise.reject(new Error(`NotFound: ${channel} for quick capture's draft, which isn't in the index`))
  }
}

/** Answer the draft's calls in this window (quick capture's, main.tsx). */
export function installCaptureDraft(): void {
  answerLocally(answerForDraft)
}
