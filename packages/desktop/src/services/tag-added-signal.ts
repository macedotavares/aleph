// Tells what's on screen that a tag was just added to a block, so each row
// or title showing it can play the tag wave (design-system D41). A signal
// and never data: nothing reads it back, and a view that isn't mounted
// misses it.

type Listener = (tag: string) => void

const listeners = new Map<string, Set<Listener>>()

export function announceTagAdded(blockId: string, tag: string): void {
  for (const fn of listeners.get(blockId) ?? []) fn(tag)
}

export function onTagAdded(blockId: string, fn: Listener): () => void {
  let set = listeners.get(blockId)
  if (!set) {
    set = new Set()
    listeners.set(blockId, set)
  }
  set.add(fn)
  return () => {
    set.delete(fn)
    if (set.size === 0) listeners.delete(blockId)
  }
}
