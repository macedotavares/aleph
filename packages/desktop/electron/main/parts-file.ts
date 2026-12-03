// A file a save writes from a text's parts (E107, `./org-sync/text-parts.ts`):
// each chunk encoded and written to the staged file and to its copy as it
// comes, and the blob id hashed from the file once written, since git's
// header names the size first. What it holds at once is a chunk's bytes and
// a block of the file read back, whatever the file's size. The save thread
// writes one a chunk a message (`./save-bytes-worker.ts`); a save that lands
// at once, or whose thread failed, writes it here (`writePartsSync`).

import { createHash } from 'node:crypto'
import { closeSync, openSync, readSync, rmSync, writeSync } from 'node:fs'
import type { TextParts } from './org-sync/text-parts.js'

/** The bytes read back at a time to hash the file written: 4 MiB. */
const HASH_BLOCK = 4 << 20

/** A text written from its parts: its blob id, and the file's size in bytes. */
export interface WrittenParts {
  blob: string
  size: number
}

export class PartsFile {
  private readonly fds: number[] = []
  private size = 0

  /** Opens `file` and `copy`, each written whole from the start. */
  constructor(
    readonly file: string,
    readonly copy: string,
  ) {
    try {
      this.fds.push(openSync(file, 'w'), openSync(copy, 'w'))
    } catch (err) {
      this.abort()
      throw err
    }
  }

  /** `chunk`'s bytes, after those written before, in the file and its copy. */
  write(chunk: string): void {
    const bytes = Buffer.from(chunk, 'utf8')
    for (const fd of this.fds) {
      let at = 0
      while (at < bytes.length) at += writeSync(fd, bytes, at, bytes.length - at)
    }
    this.size += bytes.length
  }

  /** Both closed, and the blob id hashed from the file as written, a block at a time. */
  end(): WrittenParts {
    this.close()
    const hash = createHash('sha1').update(`blob ${String(this.size)}\0`)
    const fd = openSync(this.file, 'r')
    try {
      const block = Buffer.allocUnsafe(Math.min(HASH_BLOCK, Math.max(1, this.size)))
      let read = 0
      while (read < this.size) {
        const n = readSync(fd, block, 0, block.length, read)
        if (n === 0) throw new Error(`${this.file} ended at ${String(read)} of its ${String(this.size)} bytes`)
        hash.update(block.subarray(0, n))
        read += n
      }
    } finally {
      closeSync(fd)
    }
    return { blob: hash.digest('hex'), size: this.size }
  }

  /** Both closed and removed: the write stopped. */
  abort(): void {
    this.close()
    rmSync(this.file, { force: true })
    rmSync(this.copy, { force: true })
  }

  private close(): void {
    for (const fd of this.fds.splice(0)) closeSync(fd)
  }
}

/** `text` written to `file` and `copy` here, a chunk at a time, holding the process. */
export function writePartsSync(text: TextParts, file: string, copy: string): WrittenParts {
  const out = new PartsFile(file, copy)
  try {
    for (const chunk of text.chunks()) out.write(chunk)
    return out.end()
  } catch (err) {
    out.abort()
    throw err
  }
}
