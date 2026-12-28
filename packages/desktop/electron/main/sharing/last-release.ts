// What someone who came by a view link sees of a shared node: its last
// release, never the changes since (docs/plans/network.md, rule 7).
//
// A stand-in for the sealed release of stage 2b. The person's computer still
// receives the node as it is written; what came after the last release is
// kept here, in a document of its own beside the one Aleph shows, and handed
// on when the owner releases. The finished build sends a reader the release
// alone, sealed with a key that can't open the live node.
//
//   shared/<the node's block id>/unreleased.db

import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { PublicKeyHex } from '@aleph/shared'
import type { NodeState } from './node-store.js'
import { openSharedDocument, type SharedDocument } from './shared-document.js'

export class LastRelease {
  /** The node as it is written, while this computer shows its last release. */
  private live: SharedDocument | null = null
  /** The release handed on last in this run. */
  private given = ''
  private readonly path: string

  constructor(
    dir: string,
    private readonly state: NodeState,
    private readonly shown: SharedDocument,
    private readonly you: PublicKeyHex,
  ) {
    this.path = join(dir, 'unreleased.db')
    if (existsSync(this.path)) this.live = openSharedDocument(this.path)
  }

  /** Whether this computer shows a release and not the node as it is written. */
  get reading(): boolean {
    return this.live !== null
  }

  /** When the release shown was made, or null. */
  get at(): number | null {
    return this.live?.released()?.at ?? null
  }

  /** Whether `document` says this person reads by the link: they came by it, may only view, and the owner never named them. */
  private reads(document: SharedDocument): boolean {
    const { link, role, stage } = this.state
    if (link !== true || role !== 'view' || document.isNamed(this.you)) return false
    // A join's first records come before the one that says who can open the node.
    return document.audience() === 'link-view' || (stage === 'joining' && document.audience() === 'people')
  }

  /** What of a record this computer shows now: all of it for a member, and for a reader what a new release adds, or null. */
  pass(bytes: Uint8Array): Uint8Array | null {
    const { shown } = this
    if (this.live === null) {
      if (!this.reads(shown)) return bytes
      this.live = openSharedDocument(this.path)
      if (shown.rows().length > 0) this.live.take(shown.snapshot())
    }
    const { live } = this
    live.take(bytes)
    live.save()
    if (!this.reads(live)) {
      const rest = live.updatesSince(shown.version())
      this.stop()
      rmSync(this.path, { force: true })
      return rest
    }
    const release = live.released()
    const mark = JSON.stringify(release)
    if (release === null || mark === this.given) return null
    this.given = mark
    return live.updatesTo(release.point, shown.version())
  }

  stop(): void {
    this.live?.close()
    this.live = null
  }
}
