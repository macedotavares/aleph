// Following (docs/plans/network.md, rule 23): what the people this person
// follows made public, asked of each one's instance when the page opens.

import { useCallback, useEffect, useState } from 'react'
import { formatOrgWebLink, parsePageAddress, referenceAddress, type NetworkPerson, type PublicNode, type RemoteReference } from '@aleph/shared'
import { PLACE_WORDS } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { showToast } from '../lib/toast.js'
import { localDataService } from '../services/local-data-service.js'
import { publishedCalls } from './usePublished.js'
import { allowInstance } from './useRemoteNode.js'

/** The nodes `person` made public: null while they are read, and `unreachable` when their instance doesn't answer. */
export function usePublicNodes(person: NetworkPerson): { nodes: PublicNode[] | null; unreachable: boolean; open: (node: PublicNode) => void } {
  const [nodes, setNodes] = useState<PublicNode[] | null>(null)
  const [unreachable, setUnreachable] = useState(false)
  const { person: key, domain } = person
  const read = useCallback(async () => {
    const answer = await shareIpc.network({ do: 'public', person: key })
    setUnreachable(!answer.ok)
    const read = answer.ok ? (answer.nodes ?? []) : []
    setNodes(read)
    // What this computer kept of a node may be older than the release the list tells of.
    for (const { reference, mark } of read) if (mark !== null) void publishedCalls.checkRemote(reference)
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

/** The public node an address names, asked of its instance, which opening its link is the yes to. Null when it isn't there to read. */
export async function readPage(address: string): Promise<{ reference: RemoteReference; name: string; handle: string } | null> {
  const page = parsePageAddress(address)
  if (page === null) return null
  allowInstance(page.domain, true)
  const read = await publishedCalls.resolveRemote(address)
  return read.ok ? { reference: read.reference, name: read.name, handle: `@${page.handle}@${page.domain}` } : null
}

/** Puts a public node under `under`: a row that is the node, which follows its author's releases. */
export async function placePublic(reference: RemoteReference, name: string, under: string): Promise<void> {
  const last = (await localDataService.getChildren(under)).at(-1)
  await localDataService.createBlock(
    formatOrgWebLink(referenceAddress(reference), name),
    null,
    under,
    last?.placement.position ?? 'a0',
    last === undefined ? {} : { after: last.placement.position },
  )
  // Its rows are read now, so the whole of it stays if its author stops sharing it.
  void publishedCalls.remoteUnder(reference, reference.id, 0)
  showToast(PLACE_WORDS.done)
}
