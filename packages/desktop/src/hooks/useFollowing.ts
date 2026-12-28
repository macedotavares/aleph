// Following (docs/plans/network.md, rule 23): what the people this person
// follows made public, asked of each one's instance when the page opens.

import { useCallback, useEffect, useState } from 'react'
import { formatOrgWebLink, referenceAddress, type NetworkPerson, type PublicNode } from '@aleph/shared'
import { shareIpc } from '../lib/shared-ipc.js'
import { showToast } from '../lib/toast.js'
import { localDataService } from '../services/local-data-service.js'
import { allowInstance } from './useRemoteNode.js'

/** The nodes `person` made public: null while they are read, and `unreachable` when their instance doesn't answer. */
export function usePublicNodes(person: NetworkPerson): { nodes: PublicNode[] | null; unreachable: boolean; open: (node: PublicNode) => void } {
  const [nodes, setNodes] = useState<PublicNode[] | null>(null)
  const [unreachable, setUnreachable] = useState(false)
  const { person: key, domain } = person
  const read = useCallback(async () => {
    const answer = await shareIpc.network({ do: 'public', person: key })
    setUnreachable(!answer.ok)
    setNodes(answer.ok ? (answer.nodes ?? []) : [])
  }, [key])
  useEffect(() => {
    // Following someone is the yes to reading from their instance.
    if (domain !== null) allowInstance(domain, true)
    void read()
  }, [domain, read])
  return {
    nodes,
    unreachable,
    open: (node) => {
      setNodes((held) => held?.map((one) => (one === node ? { ...one, mark: null } : one)) ?? null)
      void shareIpc.network({ do: 'seen', person: key, node: node.reference.id, at: node.at })
    },
  }
}

/** Puts a public node on today's page: a row that is the node, which follows its author's releases. */
export async function placePublic(node: PublicNode, name: string): Promise<void> {
  const today = await localDataService.getOrCreateToday()
  const last = (await localDataService.getChildren(today.dayId)).at(-1)
  await localDataService.createBlock(
    formatOrgWebLink(referenceAddress(node.reference), name),
    null,
    today.dayId,
    last?.placement.position ?? 'a0',
    last === undefined ? {} : { after: last.placement.position },
  )
  showToast('It’s on today’s page, and in your files')
}
