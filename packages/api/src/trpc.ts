import { initTRPC } from '@trpc/server'
import type { Request, Response } from 'express'

/** Express's own `Request` and `Response` leave the body and the locals as `any`; the server reads neither, so they are `unknown`. */
export type ApiRequest = Request<Record<string, string>, unknown, unknown>
export type ApiResponse = Response<unknown, Record<string, unknown>>

export interface Context {
  req: ApiRequest
  res: ApiResponse
}

export function createContext({ req, res }: { req: ApiRequest; res: ApiResponse }): Context {
  return { req, res }
}

const t = initTRPC.context<Context>().create()

export const router = t.router
export const publicProcedure = t.procedure
