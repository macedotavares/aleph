// `node:os` on the phone (M6, docs/plans/m6-phone-peer.md, step 4): the home
// folder is the phone's data folder, one of the file port's two roots. A
// phone has no host name of its own: the name the other devices list it by
// comes from `open` (the plan's decision 17), so `hostname` throws.

import { hostGlobal, notOnThePhone } from './host.js'

export function homedir(): string {
  return hostGlobal('__fs').roots().data
}

export function hostname(): never {
  return notOnThePhone('os.hostname')
}
