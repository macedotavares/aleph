// `node:child_process` on the phone (M6, docs/plans/m6-phone-peer.md, step 4):
// iOS runs no other program, so every call throws. The engine's files reach
// these only through `platform.ts`, on a Mac (`IS_MAC`), and the phone's
// `process.platform` is `ios`.

import { notOnThePhone } from './host.js'

export function execFile(): never {
  return notOnThePhone('child_process.execFile')
}

export function execFileSync(): never {
  return notOnThePhone('child_process.execFileSync')
}

export function spawn(): never {
  return notOnThePhone('child_process.spawn')
}
