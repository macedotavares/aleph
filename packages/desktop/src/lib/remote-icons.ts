// The icons of other people's nodes (docs/plans/network-2-links.md, section
// 8). The reader's own are read once for the whole app (`NodeIconsProvider`);
// another person's come with their rows, so each answer that brings some says
// their icons here, before the row draws, and a name of the same node in a
// path or a tab finds it.

import { isRemoteRowId } from '@aleph/shared'

const icons = new Map<string, string>()
const listeners = new Set<() => void>()

/** The icon of another person's node, as its row last came; undefined for none, and for a node of the reader's. */
export const remoteIcon = (id: string): string | undefined => icons.get(id)

export function subscribeRemoteIcons(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Takes the icons of the blocks in `value`, whether anything changed. */
function take(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  if (!Array.isArray(value) && 'id' in value && 'content' in value && typeof value.id === 'string' && isRemoteRowId(value.id)) {
    const icon = 'icon' in value && typeof value.icon === 'string' ? value.icon : undefined
    if (icons.get(value.id) === icon) return false
    if (icon === undefined) icons.delete(value.id)
    else icons.set(value.id, icon)
    return true
  }
  let changed = false
  for (const part of Object.values(value)) changed = take(part) || changed
  return changed
}

/** `answer`, a read of another person's node, its rows' icons told to the names that draw them. */
export function withRemoteIcons<T>(answer: T): T {
  if (take(answer)) for (const listener of listeners) listener()
  return answer
}
