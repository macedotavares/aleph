import { initTRPC, TRPCError } from '@trpc/server'
import type { Request, Response } from 'express'

export interface Context {
  req: Request
  res: Response
}

export function createContext({ req, res }: { req: Request; res: Response }): Context {
  return { req, res }
}

const t = initTRPC.context<Context>().create()

export const router = t.router
export const publicProcedure = t.procedure

// Auth middleware stub — will validate Supabase JWT when auth is implemented
const authMiddleware = t.middleware(async ({ ctx, next }) => {
  const authHeader = ctx.req.headers['authorization']
  if (!authHeader?.startsWith('Bearer ')) {
    throw new TRPCError({ code: 'UNAUTHORIZED' })
  }
  return next({ ctx })
})

export const protectedProcedure = t.procedure.use(authMiddleware)
