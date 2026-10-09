// The rows a windowed page keeps mounted whatever the scroll (VZ1, stage 3,
// docs/plans/virtualization.md): the top-level keys under each owner, the
// focused row's entry ('focus') and the dragged rows' entries ('drag'). The
// window reads the union; a store outside React, since the drag sets it
// from a mouse handler and the focus from a focus event.

export class RowPins {
  private owners = new Map<string, readonly string[]>()
  private listeners = new Set<() => void>()
  private snapshot: ReadonlySet<string> = new Set()

  /** The top-level keys `owner` keeps mounted; an empty list drops the owner's. */
  set(owner: string, keys: readonly string[]): void {
    if (keys.length === 0) this.owners.delete(owner)
    else this.owners.set(owner, keys)
    this.changed()
  }

  clear(owner: string): void {
    if (!this.owners.delete(owner)) return
    this.changed()
  }

  /** The union, one object until something changes (`useSyncExternalStore`). */
  keys = (): ReadonlySet<string> => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private changed(): void {
    const next = new Set<string>()
    for (const keys of this.owners.values()) for (const key of keys) next.add(key)
    if (next.size === this.snapshot.size && [...next].every((k) => this.snapshot.has(k))) return
    this.snapshot = next
    for (const listener of this.listeners) listener()
  }
}
