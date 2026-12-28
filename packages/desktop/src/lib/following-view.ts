// How Following lists the nodes people made public (docs/plans/network.md,
// rule 23): View's sort, group and filter over fields a public node has, the
// time of its release and its author. The nodes are the rows, so one sort
// covers everyone, and grouping puts each author's under their name.
//
// Following is no node in the outline, so its view is kept on this computer,
// as the Library's is kept in the settings.

import type { NetworkPerson, PublicNode } from '@aleph/shared'
import { personName } from './network-words.js'

export type FollowingSort = 'released' | 'text' | 'person'

export interface FollowingView {
  sort: FollowingSort
  desc: boolean
  group: 'none' | 'person'
  /** The one person shown, by their key; null for everyone. */
  only: string | null
}

/** Following as it opens: the latest release first. */
export const RESTING: FollowingView = { sort: 'released', desc: true, group: 'none', only: null }

/** A public node as the list shows it; `gone` once its author stopped sharing it while the pointer was on the list. */
interface ListedNode extends PublicNode {
  gone?: true
}

/** What each person followed made public, by their key. */
export type FollowedLists = ReadonlyMap<string, readonly ListedNode[]>

/**
 * `shown` with what `latest` says of each row, and every row where it is, for a list the pointer is on: a node that left
 * stays, `gone`, and a new one, or a place a new release would give it, waits until the pointer leaves.
 */
export function heldInPlace(shown: FollowedLists, latest: FollowedLists): FollowedLists {
  const inPlace = (nodes: readonly ListedNode[], now: readonly ListedNode[]): ListedNode[] => {
    const marks = new Map(now.map(({ reference, mark }) => [reference.id, mark]))
    return nodes.map(({ reference, at, mark }) =>
      marks.has(reference.id) ? { reference, at, mark: marks.get(reference.id) ?? null } : { reference, at, mark, gone: true },
    )
  }
  return new Map([...latest].map(([person, now]) => [person, inPlace(shown.get(person) ?? now, now)]))
}

/** A public node with who made it, and its name once it has been read. */
export interface FollowedNode {
  node: ListedNode
  person: NetworkPerson
  name: string | null
}

export interface FollowedGroup {
  /** Whose nodes these are, in a grouped list. */
  person: NetworkPerson | null
  nodes: FollowedNode[]
}

export const isResting = (view: FollowingView): boolean =>
  view.sort === RESTING.sort && view.desc === RESTING.desc && view.group === RESTING.group && view.only === null

const byName = (a: string | null, b: string | null): number => (a ?? '').localeCompare(b ?? '')

const ORDERS: Record<FollowingSort, (a: FollowedNode, b: FollowedNode) => number> = {
  released: (a, b) => a.node.at.localeCompare(b.node.at),
  text: (a, b) => byName(a.name, b.name),
  person: (a, b) => byName(personName(a.person), personName(b.person)),
}

/** `nodes` as `view` shows them: groups in their people's order, each sorted. Equal rows keep the latest release first. */
export function arrange(nodes: readonly FollowedNode[], view: FollowingView): FollowedGroup[] {
  const kept = nodes.filter(({ person }) => view.only === null || person.person === view.only)
  const order = ORDERS[view.sort]
  const rows = [...kept].sort((a, b) => (view.desc ? order(b, a) : order(a, b)) || ORDERS.released(b, a))
  if (view.group === 'none') return rows.length === 0 ? [] : [{ person: null, nodes: rows }]
  const groups = new Map<string, FollowedGroup>()
  for (const row of rows) {
    const held = groups.get(row.person.person)
    if (held === undefined) groups.set(row.person.person, { person: row.person, nodes: [row] })
    else held.nodes.push(row)
  }
  return [...groups.values()].sort((a, b) => byName(a.person && personName(a.person), b.person && personName(b.person)))
}

const KEY = 'aleph.followingView'

export function keptView(): FollowingView {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<FollowingView> | null
    const view = { ...RESTING, ...kept }
    return view.sort in ORDERS ? view : RESTING
  } catch {
    // why: a kept view that can't be read is the one Following opens with.
    return RESTING
  }
}

export const keepView = (view: FollowingView): void => {
  localStorage.setItem(KEY, JSON.stringify(view))
}
