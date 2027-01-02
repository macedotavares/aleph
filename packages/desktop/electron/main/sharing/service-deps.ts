// What the sharing service is handed by whoever starts it (`../sharing-ipc.ts`, and a test's harness): the open
// workspace, this computer as it signs, the relay new nodes go through, and how the windows are told.

import type { ChangeSet } from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import type { Ctx } from '../services/context.js'
import type { WorkspaceJobs } from '../workspace-jobs.js'
import type { PublicNodes } from './audience.js'
import type { SystemSignals } from './line-watch.js'
import type { SharingEvent } from './node.js'
import type { Dial, Wait } from './relay-client.js'

export interface SharingDeps {
  /** Sharing is on in this run (`gate.ts`). */
  on: boolean
  /** The identity service's actor: this computer as it signs, null when it can't. */
  actor: () => Promise<Actor | null>
  /** The open workspace's context, null with none open. */
  getCtx: () => Ctx | null
  /** The open workspace's folder. */
  folder: () => string | null
  /** Whether this computer writes the folder's files now (D11). */
  writesFiles: () => boolean
  /** The relay new nodes are shared through, null with none set (D40). */
  relayUrl: () => string | null
  /**
   * A node the workspace's document named was made in the index, from its room: the entries that
   * place it in the outline waited for the block, and the session reads them again now. Absent,
   * they are read at the session's next look at the folder.
   */
  placed?: () => void
  /** `asWindow(NO_WINDOW, fn)`, handed in because this folder imports nothing of `ipc`. */
  asNoWindow: <T>(fn: () => T) => T
  /** Tells the windows the index changed. */
  announce: () => void
  /** `onChangeSet`, handed in as `asNoWindow` is: hears each change of the index's rows, null for all of them, and answers the way to stop. Absent in a test that needs none. */
  onChange?: (heard: (set: ChangeSet | null) => void) => () => void
  /** Sends an event to the windows. */
  emit: (event: SharingEvent) => void
  /** The jobs process's host, which builds the document of a node of many rows (`share.ts`); absent, every node is built here. */
  jobs?: () => WorkspaceJobs | null
  /** The rows from which a node's whole-document work leaves the main process's one go, where a test asks for fewer than `BIG_NODE_ROWS`. */
  bigFrom?: number
  clock?: () => number
  dial?: Dial
  wait?: Wait
  /** What the system says of this computer's line out; absent in a test that needs none. */
  system?: SystemSignals
  /**
   * Where the people this person met are kept, and their instance: the domain a handle with none is on, and whether this
   * person holds a handle there, by which others can share with them. `hold` keeps the instance another computer of
   * theirs named (`inbox-notes.ts`) as one this computer has used, so that it is theirs here too.
   */
  people: { dir: string; home: () => string; held: () => boolean; hold: (domain: string) => void; fetch: typeof fetch }
  /** This person's public nodes, which the people in a shared one are told of (`audience.ts`), and what a release of a node holds (`link-release.ts`); absent in a test that needs none. */
  publicNodes?: PublicNodes
  /** Where a note goes: the console's warning, unless a test takes it. */
  log?: (line: string) => void
}
