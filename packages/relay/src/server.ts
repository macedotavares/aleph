// The relay on an HTTP server (docs/plans/shared-node.md, D35 and D36): it takes the WebSocket
// upgrade at `/v1/relay` and runs a session for each connection. The instance attaches it when
// `ALEPH_RELAY` is `on`, and `index.ts` runs it alone. This file is the package's entry.

import { PassedChecks } from '@aleph/identity'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { LINK_READ_PATH, RELAY_FRAME_BYTES, relayFrames, type RelayServerMessage } from '@aleph/shared'
import { WebSocketServer, type RawData, type WebSocket } from './ws.js'
import type { RelayConfig } from './config.js'
import { answerLinkRead } from './link-read.js'
import type { RelayInstance, RoomContext } from './rooms.js'
import { startSession, type Hub, type Line, type Session } from './session.js'
import type { RelayStore } from './store.js'

export { answerBackUps, askForBackUp, copyDatabase, copyOf } from './backup.js'
export { readStandalone, relayAddressOf, relayConfigOf, type RelayConfig } from './config.js'
export { workspaceHolding } from './data-folder.js'
export type { RelayInstance } from './rooms.js'
export { openRelayStore, type RelayStore } from './store.js'

/** The path a device reaches the relay at, on whichever server holds it. */
export const RELAY_PATH = '/v1/relay'

interface Options {
  store: RelayStore
  /** The time now, in milliseconds. */
  clock: () => number
  log: (line: string) => void
  config: RelayConfig
  /** The address devices reach the relay at, which their hello names, such as `wss://relay.example/v1/relay`. */
  address: () => string
  /** The instance the relay runs inside, which says who holds a name there and which devices are removed. */
  instance?: RelayInstance
  /** The timer a half-received message is held on, for a test to drive; the runtime's own unless given. */
  wait?: Hub['wait']
}

export interface Relay {
  answers: (request: IncomingMessage, response: ServerResponse) => boolean
  close: () => Promise<void>
}

const timer: Hub['wait'] = (ms, then) => {
  const handle = setTimeout(then, ms)
  return () => {
    clearTimeout(handle)
  }
}

/** The text of a message as it arrived, or null for bytes. */
function textOf(data: RawData, isBinary: boolean): string | null {
  if (isBinary) return null
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8')
  return Buffer.from(data as ArrayBuffer).toString('utf8')
}

/**
 * Takes the WebSocket upgrade at `/v1/relay` on `server`, and answers any other upgrade with
 * a 404. `answers` takes the one plain request a relay has, a page's to read a node its link lets
 * people edit, and says false for any other, which is the caller's. `close` ends every connection;
 * the server and the store stay the caller's to close.
 */
export function attachRelay(server: Server, { store, clock, log, config, address, instance, wait = timer }: Options): Relay {
  const ctx: RoomContext = {
    store,
    config,
    clock,
    rosters: new Map(),
    passed: new PassedChecks(),
    wentBack: new Set(),
    ...(instance === undefined ? {} : { instance }),
  }
  const sessions = new Set<Session>()
  const send = (socket: WebSocket, message: RelayServerMessage): void => {
    if (socket.readyState !== 1) return
    // A message longer than a frame goes as parts, so a `pong` never waits behind more than one.
    for (const frame of relayFrames(JSON.stringify(message))) socket.send(frame)
  }
  const hub: Hub = {
    ctx,
    address,
    sessions: () => sessions,
    deliver(line, message) {
      if (config.delayMs === 0) line.send(message)
      else
        setTimeout(() => {
          line.send(message)
        }, config.delayMs)
    },
    log,
    wait,
  }
  // A device sends a longer message in parts too.
  const wss = new WebSocketServer({ noServer: true, maxPayload: RELAY_FRAME_BYTES })
  wss.on('connection', (socket: WebSocket) => {
    const line: Line = {
      send(message) {
        send(socket, message)
      },
      close(code, reason) {
        socket.close(code, reason)
      },
    }
    const session = startSession(hub, line)
    sessions.add(session)
    socket.on('message', (data, isBinary) => {
      try {
        session.receive(textOf(data, isBinary))
      } catch (error) {
        // why: a fault in one message is the relay's, and the connection and the others go on.
        log(`The relay failed on a message: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
        send(socket, { type: 'error', code: 'internal', message: 'The relay failed on this message.' })
      }
    })
    const ended = (): void => {
      session.end()
      sessions.delete(session)
    }
    socket.on('close', ended)
    socket.on('error', ended)
  })
  const upgrade = (request: Parameters<WebSocketServer['handleUpgrade']>[0], socket: Parameters<WebSocketServer['handleUpgrade']>[1], head: Buffer) => {
    const url = new URL(request.url ?? '/', 'http://relay')
    if (url.pathname !== RELAY_PATH) {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request)
    })
  }
  server.on('upgrade', upgrade)
  return {
    answers(request, response) {
      if (request.url !== `${RELAY_PATH}${LINK_READ_PATH}`) return false
      answerLinkRead({ ctx, address, log }, request, response)
      return true
    },
    close: () =>
      new Promise<void>((done) => {
        server.off('upgrade', upgrade)
        for (const socket of wss.clients) socket.terminate()
        wss.close(() => {
          done()
        })
      }),
  }
}
