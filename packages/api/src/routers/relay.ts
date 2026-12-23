// The relay's two Express routes (spike #1607, D10): post a change, and hold a request until the next one.
// They route and hold no logic of their own: the log is `services/relay-log.ts`.

import express, { Router, type NextFunction, type Request, type Response } from 'express'
import { isRoomName, type RelayLog } from '../services/relay-log.js'

/** A held GET answers 204 after this long, and the client asks again. */
const RELAY_HOLD_MS = 25_000

type PostRequest = Request<{ room: string }, unknown, unknown>
type GetRequest = Request<{ room: string }, unknown, unknown, { after?: string }>

export function relayRoutes(log: RelayLog, holdMs: number = RELAY_HOLD_MS): Router {
  const routes = Router()

  routes.post('/:room', express.raw({ type: 'application/octet-stream', limit: '8mb' }), (req: PostRequest, res: Response) => {
    const { room } = req.params
    if (!isRoomName(room)) {
      res.status(400).json({ error: 'Invalid room name' })
      return
    }
    const body: unknown = req.body
    if (!Buffer.isBuffer(body) || body.length === 0) {
      res.status(400).json({ error: 'Expected a non-empty application/octet-stream body' })
      return
    }
    res.json({ seq: log.append(room, body) })
  })

  routes.get('/:room', (req: GetRequest, res: Response, next: NextFunction) => {
    const { room } = req.params
    const after = req.query.after === undefined ? 0 : Number(req.query.after)
    if (!isRoomName(room) || !Number.isInteger(after) || after < 0) {
      res.status(400).json({ error: 'Invalid room name or after' })
      return
    }
    // A client that goes away ends its wait, so a dropped connection leaves nothing held.
    const gone = new AbortController()
    res.on('close', () => {
      gone.abort()
    })
    log
      .wait(room, after, holdMs, gone.signal)
      .then((record) => {
        if (res.destroyed) return
        if (!record) {
          res.status(204).end()
          return
        }
        res
          .status(200)
          .set({ 'content-type': 'application/octet-stream', 'x-relay-seq': String(record.seq) })
          .send(Buffer.from(record.update))
      })
      .catch(next)
  })

  return routes
}
