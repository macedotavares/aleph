import express from 'express'
import { createExpressMiddleware } from '@trpc/server/adapters/express'
import { appRouter } from './routers/_app.js'
import { createContext, type ApiRequest, type ApiResponse } from './trpc.js'
import { config } from './config.js'
import { relayRoutes } from './routers/relay.js'
import { openRelayLog } from './services/relay-log.js'
import type { AddressInfo } from 'node:net'

const app = express()

app.use(express.json())

app.use(
  '/trpc',
  createExpressMiddleware({
    router: appRouter,
    createContext,
  }),
)

app.get('/health', (_req: ApiRequest, res: ApiResponse) => {
  res.json({ ok: true })
})

if (config.relayDir !== null) app.use('/relay', relayRoutes(openRelayLog(config.relayDir)))

const server = app.listen(config.port, () => {
  // `PORT=0` lets the system choose, so the line names the port the server actually got.
  const { port } = server.address() as AddressInfo
  console.log(`Aleph API running on http://localhost:${port}`)
})
