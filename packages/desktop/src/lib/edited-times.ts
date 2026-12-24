// The edited times the window heard of apart from their rows (backlog #1910, docs/plans/field-edit-refresh.md): a
// write that moves only a node's edited time names it in a change set's `edited`, with the time, and no row is read
// again for it. The few places that show the time (a bullet's title, the Last edited field) read it here, through
// `useEditedAt`, and only they render again.

/** Each node's edited time as the last change set naming it in `edited` said. */
const times = new Map<string, number>()
/** Who shows each node's time. */
const listeners = new Map<string, Set<() => void>>()

/** The node's edited time a change set said, or undefined when none named it. */
export function editedAtOf(id: string): number | undefined {
  return times.get(id)
}

/** Hear when the node's edited time is said again; returns the way to stop. */
export function subscribeEdited(id: string, listener: () => void): () => void {
  let set = listeners.get(id)
  if (set === undefined) listeners.set(id, (set = new Set()))
  set.add(listener)
  return () => {
    set.delete(listener)
    if (set.size === 0) listeners.delete(id)
  }
}

/** Times a landing heard, each node's own: those that moved are kept, and whoever shows them is told. */
export function landEdited(edited: ReadonlyMap<string, number>): void {
  for (const [id, at] of edited) {
    if (times.get(id) === at) continue
    times.set(id, at)
    for (const listener of listeners.get(id) ?? []) listener()
  }
}
