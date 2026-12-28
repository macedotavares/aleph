// The types of `ws.js`: the part of `ws` 8.23.1 the relay uses, typed here because the package
// ships no types of its own and the relay takes no second dependency for them
// (docs/dependencies.md). A declaration beside a file of the relay's own, and not an ambient
// `declare module 'ws'`, so that every program that compiles the relay (the instance's among
// them) reads it. Each member below is as `ws`'s own documentation (doc/ws.md) describes it.

import type { EventEmitter } from 'node:events'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'

/** What a message arrives as: one buffer, a list of fragments, or an array buffer. */
export type RawData = Buffer | ArrayBuffer | Buffer[]

export declare class WebSocket extends EventEmitter {
  static readonly OPEN: 1
  readonly readyState: 0 | 1 | 2 | 3
  /** The bytes queued by `send` and not yet handed to the socket. */
  readonly bufferedAmount: number
  send(data: string, callback?: (error?: Error) => void): void
  close(code?: number, reason?: string): void
  terminate(): void
  on(event: 'message', listener: (data: RawData, isBinary: boolean) => void): this
  on(event: 'close', listener: (code: number, reason: Buffer) => void): this
  on(event: 'error', listener: (error: Error) => void): this
}

export interface ServerOptions {
  /** The upgrade is handed over by `handleUpgrade`, from a server the caller runs. */
  noServer: true
  /** The largest message taken, in bytes; a larger one closes the connection with 1009. */
  maxPayload: number
}

export declare class WebSocketServer extends EventEmitter {
  constructor(options: ServerOptions)
  readonly clients: Set<WebSocket>
  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer, callback: (socket: WebSocket, request: IncomingMessage) => void): void
  close(callback?: (error?: Error) => void): void
}
