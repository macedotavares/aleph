// A shared node's last release for whoever reads by the link, as the windows
// show it (docs/plans/network.md, rule 7).

import type { SharedNodeDetails } from '@aleph/shared'
import type { LiveNode } from './node.js'

/** The node's release as the windows show it: to a reader when it was made, and to its owner how many nodes changed since. */
export function releaseShown({ document, release, keys }: LiveNode): Pick<SharedNodeDetails, 'released'> {
  if (release.reading) return release.at === null ? {} : { released: { at: release.at, changed: 0 } }
  const made = keys.node !== null && document.audience() === 'link-view' ? document.released() : null
  return made === null ? {} : { released: { at: made.at, changed: document.changedSince(made.point)?.length ?? 0 } }
}

/** What each owner's windows were told last. */
const told = new WeakMap<LiveNode, number>()

/** The node may have changed since its release: its owner's windows are told when the number of changed nodes moved. */
export function tellReleased(node: LiveNode): void {
  if (node.keys.node === null) return
  const changed = releaseShown(node).released?.changed ?? 0
  if ((told.get(node) ?? 0) === changed) return
  told.set(node, changed)
  node.host.emit({ kind: 'changed' })
}
