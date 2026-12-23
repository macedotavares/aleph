// The relay's log: per room, an append-only file of opaque byte records (spike #1607, D10).
// The relay never reads a record. Each one is a 4-byte big-endian length followed by its bytes,
// and a record's number is its place in the file, counting from 1.

import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, statSync, truncateSync } from 'node:fs'
import path from 'node:path'

interface RelayRecord {
  seq: number
  update: Uint8Array
}

export interface RelayLog {
  /** Writes one record to the room's file and returns its number. */
  append(room: string, update: Uint8Array): number
  /** The record numbered `seq + 1`, or null when there is none yet. */
  after(room: string, seq: number): RelayRecord | null
  /** The record after `seq`: at once when it exists, otherwise at the next append, or null after `ms` or when `signal` aborts. */
  wait(room: string, seq: number, ms: number, signal?: AbortSignal): Promise<RelayRecord | null>
}

const ROOM_NAME = /^[A-Za-z0-9-]{1,80}$/

/** A room's name becomes a file name, so only letters, digits and hyphens are allowed: a name can't reach outside the folder. */
export function isRoomName(room: string): boolean {
  return ROOM_NAME.test(room)
}

interface Waiter {
  seq: number
  resolve: (record: RelayRecord | null) => void
  timer: NodeJS.Timeout
  abort?: () => void
  signal?: AbortSignal
}

/** The byte offset of each whole record in a room's file. A write cut short by a crash leaves a partial record at the end: it is cut off, so the next append stays aligned. */
function scanOffsets(file: string): number[] {
  const found: number[] = []
  if (!existsSync(file)) return found
  const bytes = readFileSync(file)
  let at = 0
  while (at + 4 <= bytes.length) {
    const length = bytes.readUInt32BE(at)
    if (at + 4 + length > bytes.length) break
    found.push(at)
    at += 4 + length
  }
  if (at < bytes.length) truncateSync(file, at)
  return found
}

function readRecord(file: string, start: number, seq: number): RelayRecord | null {
  const fd = openSync(file, 'r')
  try {
    const head = Buffer.alloc(4)
    readSync(fd, head, 0, 4, start)
    const body = Buffer.alloc(head.readUInt32BE(0))
    if (body.length > 0 && readSync(fd, body, 0, body.length, start + 4) !== body.length) return null
    return { seq, update: new Uint8Array(body.buffer, body.byteOffset, body.length) }
  } finally {
    closeSync(fd)
  }
}

export function openRelayLog(dir: string): RelayLog {
  mkdirSync(dir, { recursive: true })

  // Rule 9 (no server-side in-memory shared state) holds for the log: every record is on disk, and these
  // offsets are read back from the file at a room's first use after a start. The waiting requests are the one
  // thing held in memory. The spike accepts that, and a deployment would tell its relay processes about news
  // through a shared channel (stage N3).
  const offsets = new Map<string, number[]>()
  const waiters = new Map<string, Set<Waiter>>()

  const fileOf = (room: string): string => {
    if (!isRoomName(room)) throw new Error(`Invalid room name: ${room}`)
    return path.join(dir, `${room}.log`)
  }

  const offsetsOf = (room: string): number[] => {
    const known = offsets.get(room)
    if (known) return known
    const found = scanOffsets(fileOf(room))
    offsets.set(room, found)
    return found
  }

  const read = (room: string, seq: number): RelayRecord | null => {
    const list = offsetsOf(room)
    const start = list[seq]
    if (start === undefined) return null
    return readRecord(fileOf(room), start, seq + 1)
  }

  const settle = (room: string, waiter: Waiter, record: RelayRecord | null): void => {
    clearTimeout(waiter.timer)
    if (waiter.abort) waiter.signal?.removeEventListener('abort', waiter.abort)
    waiters.get(room)?.delete(waiter)
    waiter.resolve(record)
  }

  return {
    append(room, update) {
      const list = offsetsOf(room)
      const file = fileOf(room)
      const at = existsSync(file) ? statSync(file).size : 0
      const head = Buffer.alloc(4)
      head.writeUInt32BE(update.length, 0)
      appendFileSync(file, Buffer.concat([head, update]))
      list.push(at)
      const seq = list.length
      for (const waiter of [...(waiters.get(room) ?? [])]) {
        if (waiter.seq < seq) settle(room, waiter, read(room, waiter.seq))
      }
      return seq
    },

    after: (room, seq) => read(room, seq),

    wait(room, seq, ms, signal) {
      const ready = read(room, seq)
      if (ready) return Promise.resolve(ready)
      if (signal?.aborted) return Promise.resolve(null)
      return new Promise((resolve) => {
        const waiter: Waiter = {
          seq,
          resolve,
          timer: setTimeout(() => {
            settle(room, waiter, null)
          }, ms),
        }
        if (signal) {
          waiter.signal = signal
          waiter.abort = () => {
            settle(room, waiter, null)
          }
          signal.addEventListener('abort', waiter.abort, { once: true })
        }
        const set = waiters.get(room) ?? new Set<Waiter>()
        set.add(waiter)
        waiters.set(room, set)
      })
    },
  }
}
