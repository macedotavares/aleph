// Whether reading other people's published nodes is on in this run
// (docs/plans/n5-remote-nodes.md, Q1 and D20): where publishing is, which is
// where identity is. Reading needs no identity of its own, so this is a gate
// apart, and opening reading in the released Aleph later changes this one
// function.

import { identityOn } from '../identity/gate.js'

/** Whether a run named `appName` with the environment `env` reads other people's nodes. */
export function readingOn(appName: string, env: Readonly<Record<string, string | undefined>>): boolean {
  return identityOn(appName, env)
}
