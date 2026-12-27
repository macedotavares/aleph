// Whether identity is on in this run (docs/plans/n1-identity.md, D19). Nothing
// reaches people before N4's Publish, so the release channel never has it. The
// server channel always has it, and the dev channel has it when
// `ALEPH_IDENTITY=1`, which lets the scratch builds run the e2e spec.

import { DEV_NAME, SERVER_NAME } from '../channel.js'

/** Whether a run named `appName` (from `channel.ts`'s `appName`) with the environment `env` has identity. */
export function identityOn(appName: string, env: Readonly<Record<string, string | undefined>>): boolean {
  if (appName === SERVER_NAME) return true
  if (appName === DEV_NAME) return env.ALEPH_IDENTITY === '1'
  return false
}

/** The switch a window is given where identity is on, which the preload reads from its `process.argv`. */
export const IDENTITY_WINDOW_ARG = '--aleph-identity'

/**
 * A window's arguments for identity: its switch where identity is on, none elsewhere. The gate is fixed for the run,
 * so a window knows from its first frame whether to offer Share… and Settings › Identity, and asks nothing for it.
 */
export function identityWindowArgs(appName: string, env: Readonly<Record<string, string | undefined>>): string[] {
  return identityOn(appName, env) ? [IDENTITY_WINDOW_ARG] : []
}
