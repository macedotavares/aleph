// Whether this run publishes, apart from whether it has identity
// (backlog #2347). Stage 1 releases identity and Share… without N4's Publish…:
// publishing reaches people with stage 2a, inside the Share window. The server
// channel always publishes, for the instance's tests, the dev channel does
// when `ALEPH_IDENTITY=1`, which lets the scratch builds run the e2e specs, and
// the release channel never does. The publishing channels stay with identity
// (`published-ipc.ts`), since the Share window's set-up reads the same view.

import { DEV_NAME, SERVER_NAME } from '../channel.js'

/** Whether a run named `appName` (from `channel.ts`'s `appName`) with the environment `env` offers publishing. */
export function publishingOn(appName: string, env: Readonly<Record<string, string | undefined>>): boolean {
  if (appName === SERVER_NAME) return true
  if (appName === DEV_NAME) return env.ALEPH_IDENTITY === '1'
  return false
}

/** The switch a window is given where publishing is offered, which the preload reads from its `process.argv`. */
export const PUBLISHING_WINDOW_ARG = '--aleph-publishing'

/** A window's arguments for publishing: its switch where publishing is offered, none elsewhere, as identity's are (`identity/gate.ts`). */
export function publishingWindowArgs(appName: string, env: Readonly<Record<string, string | undefined>>): string[] {
  return publishingOn(appName, env) ? [PUBLISHING_WINDOW_ARG] : []
}
