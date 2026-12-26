// Whether sharing is on in this run (docs/plans/shared-node-live.md, step 6):
// where identity is, since a shared node is signed for by a person's key and
// a device's. The release channel has neither until N4 brings identity to it.

import { identityOn } from '../identity/gate.js'

/** Whether a run named `appName` with the environment `env` shares nodes. */
export function sharingOn(appName: string, env: Readonly<Record<string, string | undefined>>): boolean {
  return identityOn(appName, env)
}
