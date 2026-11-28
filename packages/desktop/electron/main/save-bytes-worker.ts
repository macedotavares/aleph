// The save thread (EA15b part 2d, docs/plans/ea15-the-budgets.md, decision
// 9): a large save's texts made into bytes off the main process. Each text
// is encoded to UTF-8 behind git's blob header, as `EncodedText` frames it,
// and hashed for its blob id; the bytes go back by transfer, with no copy.
// Under Electron the encoding costs about 1.65 ms a MB, 35 ms for a 21.6 MB
// file, which a rename's catch-up has no room for.
//
// It also checkpoints the index's WAL after a large write of your own
// (EA15b part 16, E95), on a connection of its own opened for it: 480 ms at
// 500,000 blocks after a tag came off 22,951 rows, on the main process
// before.

import { createHash } from 'node:crypto'
import { parentPort } from 'node:worker_threads'
import Database from 'better-sqlite3'

export type BytesRequest =
  | {
      id: number
      /** Each text by its file's path. */
      texts: Array<[path: string, text: string]>
    }
  /** The index at `checkpoint` checkpointed, PASSIVE: what no reader holds is copied into the database. */
  | { id: number; checkpoint: string }

export type BytesAnswer =
  | {
      id: number
      /** Each text's blob id, its framed bytes (the header, then the file's), and the file's size. */
      made: Array<[path: string, blob: string, framed: ArrayBuffer, size: number]>
    }
  | { id: number; error: string }
  /** The checkpoint's answer: the WAL's frames, and those copied. */
  | { id: number; checkpointed: { log: number; copied: number } }

parentPort?.on('message', (req: BytesRequest) => {
  if ('checkpoint' in req) {
    try {
      const db = new Database(req.checkpoint, { fileMustExist: true })
      try {
        const [row] = db.pragma('wal_checkpoint(PASSIVE)') as Array<{ busy: number; log: number; checkpointed: number }>
        parentPort!.postMessage({ id: req.id, checkpointed: { log: row?.log ?? 0, copied: row?.checkpointed ?? 0 } } satisfies BytesAnswer)
      } finally {
        db.close()
      }
    } catch (err) {
      parentPort!.postMessage({ id: req.id, error: err instanceof Error ? err.message : String(err) } satisfies BytesAnswer)
    }
    return
  }
  try {
    const made: Array<[string, string, ArrayBuffer, number]> = []
    for (const [path, text] of req.texts) {
      const size = Buffer.byteLength(text, 'utf8')
      const head = `blob ${size}\0`
      // A buffer of its own, outside the pool, so its memory can be handed over.
      const buf = Buffer.allocUnsafeSlow(head.length + size)
      buf.write(head, 0, 'latin1')
      buf.write(text, head.length, 'utf8')
      const blob = createHash('sha1').update(buf).digest('hex')
      made.push([path, blob, buf.buffer as ArrayBuffer, size])
    }
    parentPort!.postMessage({ id: req.id, made } satisfies BytesAnswer, made.map(m => m[2]))
  } catch (err) {
    parentPort!.postMessage({ id: req.id, error: err instanceof Error ? err.message : String(err) } satisfies BytesAnswer)
  }
})
