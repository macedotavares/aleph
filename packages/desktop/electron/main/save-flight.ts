// A save's bytes, off the main process (EA15b, part 1c,
// docs/plans/ea15-the-budgets.md).
//
// A save renders its files on the main process. What follows costs each
// file's size: its text's git blob id, which says whether the file changed
// and names it in the index, History and the devices' files, and two
// writes, the file's new text and Aleph's copy of it, each staged in app
// data for a rename. A text is encoded once, on the save thread, which
// hashes its id too (part 2d, `FlightSteps.encode`), or on the main process
// with its id hashed in the thread pool; both its files are written in the
// thread pool. The save then lands
// in one tick (`FlightSteps.land`): the renames into the folder and their
// record, as a save wrote them before, so nothing that reads the folder or
// the record finds the one without the other.
//
// A text held as its parts (E107, `./org-sync/text-parts.ts`: a Library
// month a rename's catch-up rendered by its pages) is never joined: its file
// and copy are written from the parts a chunk at a time, on the save thread
// (`FlightSteps.writeParts`) or here (`writePartsSync`), and its blob id
// hashed from the file written. A landing then holds a chunk of it at once,
// whatever the month's size.
//
// One flies at a time. Anything that reads the folder, the record, Aleph's
// copies or History's pending versions lands it first (`finish`), which does
// what the pool hasn't yet, here. A small save lands at once the same way.
// A flight that flew lands some turns after its caller read the folder: the
// session asks at its landing whether a file it would write changed outside
// Aleph meanwhile, and lands nothing of it then (LR1, `metOutside`).

import { mkdirSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { EncodedText } from './org-file-state.js'
import { TextParts } from './org-sync/text-parts.js'
import { writePartsSync, type WrittenParts } from './parts-file.js'
import type { SaveBytes } from './save-bytes.js'
import { stageTexts, stageTextsSync, stagedNames, unstage, type StagedTexts } from './workspace-folder.js'

/** A text a save writes: encoded whole, or written from its parts (E107). */
export type SavedText = EncodedText | TextParts

/** What a save's texts came to, once their ids are in and their files staged. */
export interface Landing {
  /** Each file whose text differs from the index's record of it: its text, null for one gone. */
  changes: ReadonlyMap<string, SavedText | null>
  /** The blob id of each text the save rendered. */
  blobs: ReadonlyMap<string, string>
  /** The staged files of `changes`' texts, when the save writes the files; null otherwise. */
  staged: StagedTexts | null
}

/** What a flight asks of the session. */
export interface FlightSteps {
  /** The files whose text differs from what the index records, by their ids: read once the ids are in. */
  changes(blobs: ReadonlyMap<string, string>): Map<string, SavedText | null>
  /** Whether the save writes the files: this computer writes them (EA13b). */
  writes(): boolean
  /** Land it, in one tick. */
  land(landing: Landing): void
  /** It failed before it landed, or as it landed. */
  failed(err: unknown): void
  /**
   * The save thread (EA15b part 2d, decision 9): the texts' bytes and blob
   * ids, made off the main process. Without it, or when it rejects, each
   * text is encoded here.
   */
  encode?(texts: ReadonlyArray<readonly [path: string, text: string]>): Promise<ReadonlyMap<string, { framed: Buffer; blob: string; size: number }>>
  /**
   * The save thread writes a text held as parts to its staged file and copy,
   * a chunk at a time (E107, `SaveBytes.writeParts`); null once `going` says
   * the flight landed. Without it, or when it rejects, it is written here.
   */
  writeParts?(text: TextParts, file: string, copy: string, going: () => boolean): Promise<WrittenParts | null>
}

/** A flight's steps on the save thread that `thread` starts at its first use (EA15b part 2d; E107). */
export function onThread(thread: () => SaveBytes): Pick<FlightSteps, 'encode' | 'writeParts'> {
  return { encode: texts => thread().encode(texts), writeParts: (text, file, copy, going) => thread().writeParts(text, file, copy, going) }
}

/** The texts of `texts` held as parts, and where each is staged. */
function partsOf(texts: ReadonlyMap<string, SavedText | null>, staging: string, label: string): Array<[path: string, text: TextParts, file: string, copy: string]> {
  const parted = [...texts].flatMap(([path, text]) => (text instanceof TextParts ? [[path, text] as const] : []))
  const named = stagedNames(staging, label, parted.map(([path]) => path))
  return parted.map(([path, text]) => [path, text, named.files.get(path) ?? '', named.copies.get(path) ?? ''])
}

export class SaveFlight {
  private over = false

  constructor(
    private readonly texts: ReadonlyMap<string, SavedText | null>,
    private readonly staging: string,
    /** Names its staged files apart from every other write's. */
    private readonly label: string,
    private readonly steps: FlightSteps,
  ) {}

  /** Through the thread pool: it lands once the ids and the writes are done, unless `finish` landed it first. */
  fly(): void {
    void this.run().catch((err: unknown) => {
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
      const parted = this.partsHere(`${this.label}np`)
      const blobs = new Map<string, string>()
      for (const [path, text] of this.texts) if (text instanceof EncodedText) blobs.set(path, text.blobNow())
      for (const [path, written] of parted) blobs.set(path, written.blob)
      const changes = this.steps.changes(blobs)
      const staged = this.steps.writes() && changes.size > 0 ? stageTextsSync(this.staging, `${this.label}n`, bytesOf(changes)) : null
      landing = { changes, blobs, staged: staged === null ? null : withParts(staged, parted, changes) }
      unstage(leftOver(parted, landing))
    } catch (err) {
      this.over = true
      this.steps.failed(err)
      throw err
    }
    this.landWith(landing)
  }

  private async run(): Promise<void> {
    const parted = await this.partsThere()
    if (parted === null) return
    if (this.steps.encode !== undefined) {
      // The bytes nothing has made yet go to the save thread. A thread that
      // fails or can't start leaves them to the main process, as before it.
      const unmade: Array<[string, string]> = []
      for (const [path, text] of this.texts) if (text instanceof EncodedText && !text.made) unmade.push([path, text.text])
      if (unmade.length > 0) {
        let made: ReadonlyMap<string, { framed: Buffer; blob: string; size: number }> | null = null
        try {
          made = await this.steps.encode(unmade)
        } catch (err) {
          // Landed meanwhile (`finish`), from bytes made here: nothing waits on the thread.
          if (!this.over) console.error('[org] the save thread failed; its bytes are made here:', err)
        }
        if (this.over) {
          unstage(leftOver(parted, null))
          return
        }
        if (made !== null) for (const [path, bytes] of made) (this.texts.get(path) as EncodedText | undefined)?.took(bytes.framed, bytes.blob, bytes.size)
      }
    }
    const blobs = new Map<string, string>()
    await Promise.all(
      [...this.texts].map(async ([path, text]) => {
        if (text instanceof EncodedText) blobs.set(path, await text.blob())
      }),
    )
    for (const [path, written] of parted) blobs.set(path, written.blob)
    if (this.over) {
      unstage(leftOver(parted, null))
      return
    }
    const changes = this.steps.changes(blobs)
    let staged: StagedTexts | null = null
    if (this.steps.writes() && changes.size > 0) {
      staged = withParts(await stageTexts(this.staging, this.label, bytesOf(changes)), parted, changes)
      if (this.over) {
        // Landed meanwhile from texts it staged itself.
        await Promise.all([...staged.files.values(), ...staged.copies.values()].map(file => rm(file, { force: true })))
        unstage(leftOver(parted, null))
        return
      }
    }
    const landing = { changes, blobs, staged }
    unstage(leftOver(parted, landing))
    this.landWith(landing)
  }

  /**
   * The texts held as parts, each written from them a chunk at a time
   * (E107): on the thread, or here when it fails or can't start. Null once
   * `finish` landed the flight meanwhile, from texts it wrote itself.
   */
  private async partsThere(): Promise<Map<string, WrittenParts & { file: string; copy: string }> | null> {
    const parted = new Map<string, WrittenParts & { file: string; copy: string }>()
    const partsAt = partsOf(this.texts, this.staging, `${this.label}p`)
    if (partsAt.length > 0) mkdirSync(this.staging, { recursive: true })
    for (const [path, text, file, copy] of partsAt) {
      let written: WrittenParts | null = null
      if (this.steps.writeParts !== undefined) {
        try {
          written = await this.steps.writeParts(text, file, copy, () => !this.over)
        } catch (err) {
          if (!this.over) console.error('[org] the save thread failed; its text is written here:', err)
        }
      }
      if (this.over) {
        await Promise.all([...parted.values(), { file, copy }].flatMap(f => [rm(f.file, { force: true }), rm(f.copy, { force: true })]))
        return null
      }
      parted.set(path, { ...(written ?? writePartsSync(text, file, copy)), file, copy })
    }
    return parted
  }

  /** The texts held as parts, written here, holding the process (`finish`). */
  private partsHere(label: string): Map<string, WrittenParts & { file: string; copy: string }> {
    const parted = new Map<string, WrittenParts & { file: string; copy: string }>()
    const partsAt = partsOf(this.texts, this.staging, label)
    if (partsAt.length > 0) mkdirSync(this.staging, { recursive: true })
    for (const [path, text, file, copy] of partsAt) parted.set(path, { ...writePartsSync(text, file, copy), file, copy })
    return parted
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

/** The bytes of each whole text `changes` writes; a text held as parts is staged already. */
function bytesOf(changes: ReadonlyMap<string, SavedText | null>): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>()
  for (const [path, text] of changes) if (text instanceof EncodedText) out.set(path, text.bytes)
  return out
}

/** `staged` with the files written from parts that `changes` writes. */
function withParts(staged: StagedTexts, parted: ReadonlyMap<string, { file: string; copy: string }>, changes: ReadonlyMap<string, unknown>): StagedTexts {
  for (const [path, { file, copy }] of parted) {
    if (!changes.has(path)) continue
    staged.files.set(path, file)
    staged.copies.set(path, copy)
  }
  return staged
}

/** The files written from parts that `landing` doesn't land, to remove. */
function leftOver(parted: ReadonlyMap<string, { file: string; copy: string }>, landing: Landing | null): StagedTexts {
  const left: StagedTexts = { files: new Map(), copies: new Map() }
  for (const [path, { file, copy }] of parted) {
    if (landing?.staged?.files.get(path) === file) continue
    left.files.set(path, file)
    left.copies.set(path, copy)
  }
  return left
}
