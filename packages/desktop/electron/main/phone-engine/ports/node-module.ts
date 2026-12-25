// `node:module` on the phone (M6, docs/plans/m6-phone-peer.md, step 4): the
// engine's files require one package by name, `loro-crdt`
// (`document/loro.ts`), which here is the phone's Loro port. Any other name,
// a path's resolution and the audit's re-sync of patched built-ins throw.

import { notOnThePhone } from './host.js'
import { loroPort } from './loro.js'

export function createRequire(_from: string): ((name: string) => unknown) & { resolve: (name: string) => never } {
  const require = (name: string): unknown => (name === 'loro-crdt' ? loroPort : notOnThePhone(`require('${name}')`))
  return Object.assign(require, { resolve: (name: string) => notOnThePhone(`require.resolve('${name}')`) })
}

export function syncBuiltinESMExports(): never {
  return notOnThePhone('module.syncBuiltinESMExports')
}
