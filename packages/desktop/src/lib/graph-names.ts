// The kept graph's ids and labels, read by slot as the Graph needs them
// (EA14d, part 3, docs/plans/ea14-the-graph-at-a-million.md): the labels a
// placement can show, the node under the pointer, the one clicked. The open
// reads none: at 100,000 nodes reading every one took 288 ms, and a window
// holding a million would keep some 200 MB of them.
//
// What a window asks in one tick goes as one read, cut into calls of
// `PER_CALL` slots so the main process answers other calls between them.
// A change set that names a slot's label, or gives the slot to another
// node, forgets it (`forget`), and a read already out for it is read again.
// It keeps the last `most` slots read or used, the oldest let go first.
//
// A label is shown as its node shows it (`shown`, backlog #1641): a formula
// in the node's sentence as its value. When what those show changes
// (`relabel`), their slots are told as a forget tells them, and measured
// again from the label held.

import type { GraphNames as NamesAnswer } from '@aleph/shared'

const PER_CALL = 5_000

interface Batch {
  slots: Set<number>
  done: Promise<void>
}

export class GraphNames {
  /** Each slot's id and label, oldest used first. */
  private readonly held = new Map<number, { id: string; label: string }>()
  /** Slots the main process holds no node at: the copy hasn't heard yet. */
  private readonly missing = new Set<number>()
  /** Each slot's forgets: a read that went out before the last one is read again. */
  private readonly epoch = new Map<number, number>()
  private readonly listeners = new Set<(slots: readonly number[]) => void>()
  /** The slots asked this tick, read at its end. */
  private batch: Batch | null = null
  /** The read each slot out waits on. */
  private readonly out = new Map<number, Promise<void>>()

  /** The held slots whose label holds a formula in a sentence. */
  private readonly sentences = new Set<number>()

  constructor(
    private readonly read: (slots: number[]) => Promise<NamesAnswer>,
    private readonly most = 50_000,
    private readonly shown: (id: string, label: string) => string = (_id, label) => label,
  ) {}

  id(slot: number): string | undefined {
    return this.held.get(slot)?.id
  }

  label(slot: number): string | undefined {
    const name = this.held.get(slot)
    return name === undefined ? undefined : this.shown(name.id, name.label)
  }

  /** What the labels holding a formula show may have changed: their slots are told, to be measured again. */
  relabel(): void {
    const slots = [...this.sentences].filter((slot) => this.held.has(slot))
    if (slots.length > 0) for (const listener of this.listeners) listener(slots)
  }

  /** Whether a read found no node at the slot: the copy is behind, and its next part forgets it. */
  isMissing(slot: number): boolean {
    return this.missing.has(slot)
  }

  /** The slots used again, so they're the last let go. */
  touch(slots: Iterable<number>): void {
    for (const slot of slots) {
      const name = this.held.get(slot)
      if (name === undefined) continue
      this.held.delete(slot)
      this.held.set(slot, name)
    }
  }

  /** Reads the slots not held; settles once each is held, or found missing. */
  want(slots: Iterable<number>): Promise<void> {
    const waits = new Set<Promise<void>>()
    for (const slot of slots) {
      if (this.held.has(slot) || this.missing.has(slot)) continue
      let out = this.out.get(slot)
      if (out === undefined) {
        const batch = this.batch ?? this.startBatch()
        batch.slots.add(slot)
        out = batch.done
        this.out.set(slot, out)
      }
      waits.add(out)
    }
    if (waits.size === 0) return Promise.resolve()
    if (waits.size === 1) {
      const [only] = waits
      if (only !== undefined) return only
    }
    return Promise.all(waits).then(() => undefined)
  }

  private startBatch(): Batch {
    const batch: Batch = { slots: new Set(), done: Promise.resolve() }
    batch.done = Promise.resolve().then(() => this.send(batch))
    this.batch = batch
    return batch
  }

  /** A tick's slots, read in calls of `PER_CALL`, and again any forgotten meanwhile. */
  private async send(batch: Batch): Promise<void> {
    if (this.batch === batch) this.batch = null
    try {
      let slots = [...batch.slots]
      while (slots.length > 0) {
        const at = new Map(slots.map(slot => [slot, this.epoch.get(slot) ?? 0]))
        const calls: Array<Promise<NamesAnswer>> = []
        for (let i = 0; i < slots.length; i += PER_CALL) calls.push(this.read(slots.slice(i, i + PER_CALL)))
        const again: number[] = []
        for (const answer of await Promise.all(calls)) {
          answer.slots.forEach((slot, i) => {
            if ((this.epoch.get(slot) ?? 0) !== at.get(slot)) {
              again.push(slot)
              return
            }
            const id = answer.ids[i] ?? null
            const label = answer.labels[i] ?? ''
            if (id === null) this.missing.add(slot)
            else this.held.set(slot, { id, label })
            if (id !== null && label.includes('{=')) this.sentences.add(slot)
            else this.sentences.delete(slot)
          })
        }
        slots = again
      }
    } finally {
      for (const slot of batch.slots) if (this.out.get(slot) === batch.done) this.out.delete(slot)
      this.trim(batch.slots)
    }
  }

  /**
   * The oldest let go past `most`, never one just read: a read larger than
   * `most` keeps all of it, so its asker finds what it asked.
   */
  private trim(read: ReadonlySet<number>): void {
    let over = this.held.size - this.most
    if (over <= 0) return
    for (const slot of [...this.held.keys()]) {
      if (over <= 0) break
      if (read.has(slot)) continue
      this.held.delete(slot)
      over--
    }
  }

  /** Slots whose label may read otherwise, or whose node changed: read again when next wanted. */
  forget(slots: Iterable<number>): void {
    const gone: number[] = []
    for (const slot of slots) {
      this.epoch.set(slot, (this.epoch.get(slot) ?? 0) + 1)
      const had = this.held.delete(slot)
      if (this.missing.delete(slot) || had) gone.push(slot)
    }
    if (gone.length > 0) for (const listener of this.listeners) listener(gone)
  }

  /** Every slot forgotten: the graph opened whole, its slots maybe other nodes'. */
  forgetAll(): void {
    const gone = [...this.held.keys(), ...this.missing]
    for (const slot of this.out.keys()) this.epoch.set(slot, (this.epoch.get(slot) ?? 0) + 1)
    this.held.clear()
    this.missing.clear()
    if (gone.length > 0) for (const listener of this.listeners) listener(gone)
  }

  /** Hears the held slots forgotten. */
  onForget(listener: (slots: readonly number[]) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}
