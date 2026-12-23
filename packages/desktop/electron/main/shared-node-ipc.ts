// The shared node's channels (the multiplayer spike,
// docs/plans/multiplayer-spike.md, step 4). Routing only: the service is
// `./shared-node.ts`.
//
//   aleph:shared-open     a window asks once: a SharedNodeOpen, or null when
//                         no node is shared in this copy
//   aleph:shared-update   a window's update, as bytes
//   aleph:shared-release  a row id the window stopped sharing
//   aleph:shared-updates  out to a window: another copy's or window's update

import { webContents } from 'electron'
import type { SharedNodeOpen } from '@aleph/shared'
import type { Ctx } from './services/context.js'
import { handleFromApp, onFromApp } from './ipc/guard.js'
import { SharedNode, sharedNodeSettings } from './shared-node.js'

const UPDATES_CHANNEL = 'aleph:shared-updates'

/** An update sent to the window `id`: false when it is gone. */
function sendTo(id: number, update: Uint8Array): boolean {
  const contents = webContents.fromId(id)
  if (contents === undefined || contents.isDestroyed()) return false
  contents.send(UPDATES_CHANNEL, update)
  return true
}

/**
 * The shared node's service, when this copy runs one (`sharedNodeSettings`),
 * its documents kept in `dataDir`; and its channels, registered in every copy
 * so a window's open answers null where none is shared.
 */
export function startSharedNode(deps: { appName: string; dataDir: string; getCtx: () => Ctx | null }): SharedNode | null {
  const settings = sharedNodeSettings(deps.appName, process.env)
  const service = settings === null ? null : new SharedNode({ ...settings, dir: deps.dataDir, getCtx: deps.getCtx, sendTo })
  handleFromApp('aleph:shared-open', (event): SharedNodeOpen | null => service?.open(event.sender.id) ?? null)
  onFromApp('aleph:shared-update', (event, update: unknown) => {
    // A typed array arrives as one; an ArrayBuffer is taken as well.
    if (update instanceof Uint8Array) service?.update(event.sender.id, update)
    else if (update instanceof ArrayBuffer) service?.update(event.sender.id, new Uint8Array(update))
  })
  onFromApp('aleph:shared-release', (_event, id: unknown) => {
    if (typeof id === 'string') service?.release(id)
  })
  return service
}
