// A copy of `relay.db` while the relay runs (backlog #2403). The relay holds its file alone, so
// no other process can read it, and the copy is made here, by the relay's own connection. An
// operator's command asks for it over a socket in the data folder, which only someone who can
// write in that folder reaches. To connect is the whole order: nothing is read from the caller,
// and the copy always goes to the same place.

import { once } from 'node:events'
import { mkdirSync, renameSync, rmSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import path from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'

/** The folder of the copies, inside the data folder. */
const COPIES = 'backup'
const SOCKET = 'relay.sock'
/** The longest path of a socket on every system. A longer one is cut short with no error, and would stand somewhere else. */
const SOCKET_PATH_BYTES = 103

/** What the relay answers an order with: where the copy is, or why there is none. */
type Answer = { file: string } | { problem: string }

/** Where the copy of the database at `file` goes. */
export const copyOf = (file: string): string => path.join(path.dirname(file), COPIES, path.basename(file))

/**
 * Copies `db` to `to` in steps, between which others write, and holds every write that ended
 * before the last step. The copy is one plain file, with no `-wal` beside it. It takes its name once it is whole, so a failed one leaves the
 * copy before it as it was.
 */
export async function copyDatabase(db: DatabaseSync, to: string): Promise<void> {
  mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 })
  const part = `${to}.part`
  rmSync(part, { force: true })
  try {
    await backup(db, part)
    const copy = new DatabaseSync(part)
    copy.exec('PRAGMA journal_mode = DELETE')
    copy.close()
    renameSync(part, to)
  } finally {
    rmSync(part, { force: true })
  }
}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * Answers the operator's orders for a copy of the relay's database at `file`, with `copy`
 * making it. Call it once the store is open: its lock says this is the folder's only relay, so
 * a socket found there is one a stopped process left. A relay that can't open the socket still
 * runs, and says so. `close` waits for a copy being made.
 */
export async function answerBackUps(file: string, copy: (to: string) => Promise<void>, log: (line: string) => void): Promise<{ close: () => Promise<void> }> {
  const to = copyOf(file)
  let making: Promise<Answer> | null = null
  const make = async (): Promise<Answer> => {
    try {
      await copy(to)
      log(`relay.db was copied to ${to}`)
      return { file: to }
    } catch (error) {
      // why: the reason goes to the operator who asked, and to the log.
      log(`relay.db could not be copied: ${reasonOf(error)}`)
      return { problem: reasonOf(error) }
    } finally {
      making = null
    }
  }
  const server = createServer((socket) => {
    // why: a caller that hung up hears nothing, and the copy is made all the same.
    socket.on('error', () => undefined)
    making ??= make()
    void making.then((answer) => socket.end(JSON.stringify(answer)))
  })
  const socket = path.join(path.dirname(file), SOCKET)
  try {
    rmSync(socket, { force: true })
    if (Buffer.byteLength(socket) > SOCKET_PATH_BYTES) throw new Error(`its path is over ${SOCKET_PATH_BYTES} bytes long`)
    server.listen(socket)
    await once(server, 'listening')
  } catch (error) {
    // why: an unusual folder (a long path, a disk without sockets) costs the operator this order alone.
    log(`The relay runs, but back-up won't work, because ${socket} could not be opened: ${reasonOf(error)}`)
    return { close: () => Promise.resolve() }
  }
  return {
    async close(): Promise<void> {
      const closed = once(server, 'close')
      server.close()
      await closed
    },
  }
}

/** Asks the relay that runs on `folder` for a copy of its database, and answers where it is. Throws with the reason when there is none. */
export async function askForBackUp(folder: string): Promise<string> {
  const socket = connect(path.join(folder, SOCKET))
  let said = ''
  socket.setEncoding('utf8').on('data', (text: string) => (said += text))
  try {
    await once(socket, 'close')
  } catch (error) {
    throw new Error(`No relay answers on ${folder}. If it is stopped, copy relay.db itself.`, { cause: error })
  }
  if (said === '') throw new Error('The relay stopped before the copy was made.')
  const answer = JSON.parse(said) as Answer
  if ('problem' in answer) throw new Error(`relay.db could not be copied: ${answer.problem}`)
  return answer.file
}
