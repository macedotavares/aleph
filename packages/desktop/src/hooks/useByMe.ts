// What Network lists under By me (docs/plans/network.md, rule 21;
// docs/plans/network-2-links.md, 2a step 5): the nodes this person shares with
// people and the ones everyone can view, each once, by title. The public ones
// come from publishing's own list on this computer, in one call for all of
// them, so the page asks no instance. A node that left the notes stays public
// until it is taken down, so it stays listed here too.

import { useMemo } from 'react'
import type { PublishedEntry, SharedNodeDetails } from '@aleph/shared'
import { usePublishedList } from './usePublishedList.js'

export interface MyNode {
  node: string
  title: string
  /** Who it is shared with, for one the relay holds. */
  shared: SharedNodeDetails | null
  /** How its public copy stands, for one everyone can view. */
  open: PublishedEntry | null
}

export interface ByMe {
  nodes: MyNode[]
  /** Those of `nodes` whose row isn't under the Shared node, for their rows to be read by name. */
  elsewhere: string[]
  /** Still public, and no longer in the notes: no row stands for them. */
  left: PublishedEntry[]
}

const inNotes = ({ state }: PublishedEntry): boolean => state !== 'in-trash' && state !== 'gone'

export function useByMe(shared: readonly SharedNodeDetails[]): ByMe {
  const { list } = usePublishedList(Infinity)
  return useMemo(() => {
    const open = new Map((list?.entries ?? []).map((entry) => [entry.root, entry]))
    const mine = new Set(shared.map(({ node }) => node))
    const elsewhere = [...open.values()].filter((entry) => inNotes(entry) && !mine.has(entry.root))
    const nodes = [
      ...shared.map((details): MyNode => ({ node: details.node, title: details.title, shared: details, open: open.get(details.node) ?? null })),
      ...elsewhere.map((entry): MyNode => ({ node: entry.root, title: entry.title, shared: null, open: entry })),
    ].sort((a, b) => a.title.localeCompare(b.title))
    return {
      nodes,
      elsewhere: elsewhere.map(({ root }) => root),
      left: [...open.values()].filter((entry) => !inNotes(entry) && !mine.has(entry.root)),
    }
  }, [list, shared])
}
