// What a session gives the workspace's document as it makes it
// (`WorkspaceDocument`, document.ts). A computer gives the first seven. A
// phone (M6, docs/plans/m6-phone-peer.md) gives the last two as well: its
// kind and the identity its host keeps.

import type { DeviceIdentity } from './device.js'

/** How the session runs the document's work after the call that asked for it. */
export type Later = (fn: () => void) => void

export interface DocumentOptions {
  /** The workspace's index folder in app data. */
  dir: string
  /** The workspace's folder. */
  folder: string
  /** The home zone, which names a log's day. */
  zone: string
  /** Runs work once the window has its answer; tests run it at once. */
  later?: Later
  /** The clock, for the tests. */
  now?: () => number
  /** The clock a tick of the translator is timed by, ms; `performance.now` unless the tests give theirs. */
  clock?: () => number
  /** Whether this computer writes the folder's files now (§6), which settles what a merge leaves; absent, it does. */
  writes?: () => boolean
  /** What the device says it is in its file; absent, a computer. A phone joins a document and never seeds one. */
  kind?: 'desktop' | 'phone'
  /** The device's id and name, when its host keeps them; absent, they are read from `dir`, and made at its first open. */
  identity?: DeviceIdentity
}
