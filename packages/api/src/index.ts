import express from 'express'
import { createExpressMiddleware } from '@trpc/server/adapters/express'
import { appRouter } from './routers/_app.js'
import { createContext, type ApiRequest, type ApiResponse } from './trpc.js'
import { config } from './config.js'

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

app.listen(config.port, () => {
  console.log(`Aleph API running on http://localhost:${config.port}`)
})
