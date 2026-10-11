import type { Block, BlockTag, BlockWithPlacement, CaptureDraft } from '@aleph/shared'
import type { LocalDataService } from './local-data-service.js'

// Quick capture's draft (docs/plans/capture-draft.md): the one row the
// capture window holds, which nothing else sees until Enter lands it in
// today. The window's data service answers for it here, so the row primitive
// draws and edits it as any row (rule §10) and never knows it is a draft:
// its block, text, tags, note and checkbox come from the draft, and it has no
// fields, children or other places until it lands. Every other call goes to
// the main process as before.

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

function owns(id: string | null): boolean {
  return current !== null && id === current.id
}

function change(patch: Partial<CaptureDraft>): CaptureDraft {
  const next = { ...current!, ...patch }
  captureDraft.set(next)
  return next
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
 * `inner`, answering for the draft: the calls a capture row makes about
 * itself, read from a probe of the live window (2026-10-11). Each passes
 * through for any other block.
 */
export function withCaptureDraft(inner: LocalDataService): LocalDataService {
  const own: Partial<LocalDataService> = {
    getBlock: (id) => (owns(id) ? Promise.resolve(draftBlock(current!)) : inner.getBlock(id)),
    getBlockRow: (id) => (owns(id) ? Promise.resolve(draftRow(current!)) : inner.getBlockRow(id)),
    updateBlock: (id, content, type, opts) =>
      owns(id) ? Promise.resolve(draftBlock(change({ content }))) : inner.updateBlock(id, content, type, opts),
    settleLabels: (id) => (owns(id) ? Promise.resolve(null) : inner.settleLabels(id)),
    takeRelabelReceipt: (id) => (owns(id) ? Promise.resolve(null) : inner.takeRelabelReceipt(id)),
    mayHaveOtherNames: (id) => (owns(id) ? Promise.resolve(false) : inner.mayHaveOtherNames(id)),
    getBlockTags: (id) =>
      owns(id)
        ? Promise.resolve(current!.tags.map((tag): BlockTag => ({ blockId: id, tag, createdAt: current!.createdAt })))
        : inner.getBlockTags(id),
    // A tag's template, fields and task setting come when the row lands.
    addTag: (id, tag) => {
      if (!owns(id)) return inner.addTag(id, tag)
      if (!current!.tags.includes(tag)) change({ tags: [...current!.tags, tag] })
      return Promise.resolve({ tagBlockCreated: null, seeded: [] })
    },
    removeTag: (id, tag) => {
      if (!owns(id)) return inner.removeTag(id, tag)
      change({ tags: current!.tags.filter((t) => t !== tag) })
      return Promise.resolve([])
    },
    setBlockNote: (id, note) => (owns(id) ? Promise.resolve(change({ note }).note) : inner.setBlockNote(id, note)),
    setTaskState: (id, state) => {
      if (!owns(id)) return inner.setTaskState(id, state)
      change({ task: state })
      return Promise.resolve({ parents: [], fields: [], repeat: null })
    },
    getBlockProperties: (id) => (owns(id) ? Promise.resolve([]) : inner.getBlockProperties(id)),
    getMissingRequiredProps: (id, tag) => (owns(id) ? Promise.resolve([]) : inner.getMissingRequiredProps(id, tag)),
    getChildren: (parentId) => (owns(parentId) ? Promise.resolve([]) : inner.getChildren(parentId)),
    getChildrenOf: async (parentIds) => {
      if (!parentIds.some(owns)) return inner.getChildrenOf(parentIds)
      const others = await inner.getChildrenOf(parentIds.filter((id) => !owns(id)))
      return parentIds.map((id) => (owns(id) ? [] : others.shift()!))
    },
    getPlacementCount: (id) => (owns(id) ? Promise.resolve(1) : inner.getPlacementCount(id)),
    getRenderingCount: (id) => (owns(id) ? Promise.resolve(1) : inner.getRenderingCount(id)),
    getPlaceCount: (id) => (owns(id) ? Promise.resolve(1) : inner.getPlaceCount(id)),
    getReferenceCount: (id) => (owns(id) ? Promise.resolve(1) : inner.getReferenceCount(id)),
    isBlockTrashed: (id) => (owns(id) ? Promise.resolve(false) : inner.isBlockTrashed(id)),
    isClonePlacement: (id) => (owns(id) ? Promise.resolve(false) : inner.isClonePlacement(id)),
    findPropertyOwner: (id) => (owns(id) ? Promise.resolve(null) : inner.findPropertyOwner(id)),
    getBlockAncestors: (id) => (owns(id) ? Promise.resolve([]) : inner.getBlockAncestors(id)),
  }
  return new Proxy(inner, {
    get: (target, prop, receiver) =>
      Object.hasOwn(own, prop) ? own[prop as keyof LocalDataService] : Reflect.get(target, prop, receiver),
  })
}
