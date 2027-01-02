import { createHash } from 'node:crypto'

/** About 5 MB of digests. A link that 500 people came by takes 1,000 of them. */
const MOST = 50_000

/**
 * The checks of signatures that passed, for whoever reads a room's log again each time a document joins it: the relay,
 * and the app of each member. A log of 500 joins takes 1,500 signatures to check, and all but the newest were checked
 * the time before. A check is known by a digest of all it read, so another document, room, link or list of removals is
 * checked anew. One that failed isn't kept. Past its size it starts afresh, so nobody can fill it with documents of
 * their own, and losing it costs time alone.
 */
export class PassedChecks {
  private readonly held = new Set<string>()

  constructor(private readonly most = MOST) {}

  /** Whether `check` passes, from memory where it passed before over the same `read`. */
  passes(read: readonly string[], check: () => boolean): boolean {
    // Each part's length goes before it, so no two lists of parts read the same.
    const hash = createHash('sha256')
    for (const part of read) hash.update(`${part.length}:`).update(part)
    const key = hash.digest('base64')
    if (this.held.has(key)) return true
    if (!check()) return false
    if (this.held.size >= this.most) this.held.clear()
    this.held.add(key)
    return true
  }
}
