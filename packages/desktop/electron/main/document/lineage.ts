// A document's lineage (backlog #1378, docs/plans/seeded-apart-rejoin.md): the seed every
// one of its operations descends from, named by the seed's peer and the time it was made.
// A seed records it as it begins (#1390), a join copies the base's, and the base's manifest and each computer's
// `device.json` carry it. Two seeds of the same files share a peer, so they share a lineage
// whatever their times.
//
// The workspace's lineage is the lineage of the whole base a computer joins, when the folder holds one; else the oldest
// lineage that stands: this computer's own, and each other computer's that runs or whose document holds a base (#1435).
// A computer whose lineage is another is apart: it takes no role, writes no base, and joins the workspace's base once
// whole (`rejoin.ts`).

export interface Lineage {
  /** The seed's peer, as a decimal string. */
  seed: string
  /** When the seed began, ms; 0 for a document made before lineages had times. */
  at: number
}

/** Whether `a` was seeded before `b`: false for one lineage. */
export function olderLineage(a: Lineage, b: Lineage): boolean {
  if (a.seed === b.seed) return false
  return a.at < b.at || (a.at === b.at && a.seed < b.seed)
}

/** The oldest of `all`, the nulls left out; null with none. */
export function oldestLineage(all: Iterable<Lineage | null>): Lineage | null {
  let oldest: Lineage | null = null
  for (const l of all) {
    if (l === null) continue
    if (oldest === null || olderLineage(l, oldest)) oldest = l
  }
  return oldest
}

/** The workspace's lineage (#1435): the whole base's, else the oldest of the lineages that stand; null with none. */
export function workspaceLineage(base: Lineage | null, standing: Iterable<Lineage | null>): Lineage | null {
  return base ?? oldestLineage(standing)
}

/** Whether a log of lineage `log` belongs to a document of lineage `mine` (#1391): a log or a document from before lineages belongs to any. */
export function sameSeed(log: string | null, mine: string | null): boolean {
  return log === null || mine === null || log === mine
}

/** The lineage a manifest or a device file names: null unless it names a seed; no time reads as 0. */
export function lineageOf(x: { seed?: unknown; seededAt?: unknown } | null | undefined): Lineage | null {
  if (x === null || x === undefined || typeof x.seed !== 'string') return null
  return { seed: x.seed, at: typeof x.seededAt === 'number' ? x.seededAt : 0 }
}
