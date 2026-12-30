// A node someone shared with this person that a delete took out of its last
// place in their outline. It stays in Network, and the window's toast says so
// (`useTakenOutToast`; docs/plans/network-1-people.md, 1b.2).

const listeners = new Set<(blockId: string) => void>()

/** Said by the delete that took the node's last place (`recordDeleteRendering`). */
export function announceTakenOut(blockId: string): void {
  for (const listener of listeners) listener(blockId)
}

export function onTakenOut(listener: (blockId: string) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
