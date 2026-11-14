// A save's bytes, off the main process (EA15b, part 1c,
// docs/plans/ea15-the-budgets.md).
//
// A save renders its files on the main process. What follows costs each
// file's size: its text's git blob id, which says whether the file changed
// and names it in the index, History and the devices' files, and two
// writes, the file's new text and Aleph's copy of it, each staged in app
// data for a rename. A text is encoded once, on the main process; its id is
// hashed and both its files written in the thread pool. The save then lands
// in one tick (`FlightSteps.land`): the renames into the folder and their
// record, as a save wrote them before, so nothing that reads the folder or
// the record finds the one without the other.
//
// One flies at a time. Anything that reads the folder, the record, Aleph's
// copies or History's pending versions lands it first (`finish`), which does
// what the pool hasn't yet, here. A small save lands at once the same way.

import { rm } from 'node:fs/promises'
import type { EncodedText } from './org-file-state.js'
import { stageTexts, stageTextsSync, unstage, type StagedTexts } from './workspace-folder.js'

/** What a save's texts came to, once their ids are in and their files staged. */
export interface Landing {
  /** Each file whose text differs from the index's record of it: its text, null for one gone. */
  changes: ReadonlyMap<string, EncodedText | null>
  /** The blob id of each text the save rendered. */
  blobs: ReadonlyMap<string, string>
  /** The staged files of `changes`' texts, when the save writes the files; null otherwise. */
  staged: StagedTexts | null
}

/** What a flight asks of the session. */
export interface FlightSteps {
  /** The files whose text differs from what the index records, by their ids: read once the ids are in. */
  changes(blobs: ReadonlyMap<string, string>): Map<string, EncodedText | null>
  /** Whether the save writes the files: this computer writes them (EA13b). */
  writes(): boolean
  /** Land it, in one tick. */
  land(landing: Landing): void
  /** It failed before it landed, or as it landed. */
  failed(err: unknown): void
}

export class SaveFlight {
  private over = false

  constructor(
    private readonly texts: ReadonlyMap<string, EncodedText | null>,
    private readonly staging: string,
    /** Names its staged files apart from every other write's. */
    private readonly label: string,
    private readonly steps: FlightSteps,
  ) {}

  /** Through the thread pool: it lands once the ids and the writes are done, unless `finish` landed it first. */
  fly(): void {
    void this.run().catch(err => {
      if (!this.over) {
        this.over = true
        this.steps.failed(err)
      }
      console.error('[org] a save failed:', err)
    })
  }

  /** Land it now, holding the process: what the pool hasn't done is done here. */
  finish(): void {
    if (this.over) return
    let landing: Landing
    try {
      const blobs = new Map<string, string>()
      for (const [path, text] of this.texts) if (text !== null) blobs.set(path, text.blobNow())
      const changes = this.steps.changes(blobs)
      const staged = this.steps.writes() && changes.size > 0 ? stageTextsSync(this.staging, `${this.label}n`, bytesOf(changes)) : null
      landing = { changes, blobs, staged }
    } catch (err) {
      this.over = true
      this.steps.failed(err)
      throw err
    }
    this.landWith(landing)
  }

  private async run(): Promise<void> {
    const blobs = new Map<string, string>()
    await Promise.all(
      [...this.texts].map(async ([path, text]) => {
        if (text !== null) blobs.set(path, await text.blob())
      }),
    )
    if (this.over) return
    const changes = this.steps.changes(blobs)
    let staged: StagedTexts | null = null
    if (this.steps.writes() && changes.size > 0) {
      staged = await stageTexts(this.staging, this.label, bytesOf(changes))
      if (this.over) {
        // Landed meanwhile from texts it staged itself.
        await Promise.all([...staged.files.values(), ...staged.copies.values()].map(file => rm(file, { force: true })))
        return
      }
    }
    this.landWith({ changes, blobs, staged })
  }

  private landWith(landing: Landing): void {
    this.over = true
    try {
      this.steps.land(landing)
    } catch (err) {
      if (landing.staged !== null) unstage(landing.staged)
      this.steps.failed(err)
      throw err
    }
  }
}

/** The bytes of each text `changes` writes. */
function bytesOf(changes: ReadonlyMap<string, EncodedText | null>): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>()
  for (const [path, text] of changes) if (text !== null) out.set(path, text.bytes)
  return out
}
