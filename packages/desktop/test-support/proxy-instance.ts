// A server between a test and a scratch instance (the N5 plan's step 4): it
// forwards each GET, counts the requests by path, and lets the test change an
// answer on its way, as an instance that lies would. The documents the
// instance signed name the instance's own domain, which differs from the
// proxy's.

import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { startScratchInstance, type ScratchInstance, type ScratchOptions } from './scratch-instance.js'

/** Answers what goes on in place of `json`, the answer to a GET of `path`. */
type Tamper = (path: string, json: unknown) => unknown

/** An answer the proxy gives in place of the instance's, with its status. */
export interface Replayed {
  status: number
  json: unknown
}

export interface ProxyInstance {
  domain: string
  origin: string
  /** How many requests each path had, without its query. A test clears it to count again. */
  counts: Map<string, number>
  /** Changes each JSON answer from now on, or null to pass them on as they are. */
  tamper: Tamper | null
  /**
   * Answers given for a path, without its query, in place of asking the
   * instance, as an instance that still serves what it held back would. A test
   * fills it with an answer it saw earlier.
   */
  replay: Map<string, Replayed>
  /** How long each request waits before it is forwarded, for a test that acts while a read is on its way. */
  delayMs: number
  stop(): Promise<void>
}

/** The answer's text, changed by `tamper` when it is JSON. */
function changed(text: string, type: string, path: string, tamper: Tamper | null): string {
  return tamper === null || !type.includes('json') ? text : JSON.stringify(tamper(path, JSON.parse(text)))
}

async function forward(request: IncomingMessage, response: ServerResponse, to: string, proxy: ProxyInstance): Promise<void> {
  if (request.method !== 'GET') {
    response.writeHead(405).end()
    return
  }
  const url = request.url ?? '/'
  const path = new URL(url, proxy.origin).pathname
  proxy.counts.set(path, (proxy.counts.get(path) ?? 0) + 1)
  if (proxy.delayMs > 0) await new Promise((done) => setTimeout(done, proxy.delayMs))
  const replayed = proxy.replay.get(path)
  if (replayed !== undefined) {
    response.writeHead(replayed.status, { 'content-type': 'application/json' }).end(JSON.stringify(replayed.json))
    return
  }
  const answer = await fetch(`${to}${url}`, { redirect: 'manual', headers: { accept: request.headers.accept ?? '*/*' } })
  const type = answer.headers.get('content-type') ?? ''
  const location = answer.headers.get('location')
  const body = changed(await answer.text(), type, path, proxy.tamper)
  response.writeHead(answer.status, { 'content-type': type, ...(location === null ? {} : { location }) }).end(body)
}

/** A proxy of `instance` on a free port of this computer. Its caller stops it, with `stop`. */
export async function startProxyInstance(instance: Pick<ScratchInstance, 'origin'>): Promise<ProxyInstance> {
  const server = createServer((request, response) => {
    // why: an instance that is halted answers nothing, so the proxy drops the connection and its caller reads `unreachable`.
    forward(request, response, instance.origin, proxy).catch(() => response.destroy())
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  const proxy: ProxyInstance = {
    domain: `localhost:${port}`,
    origin: `http://localhost:${port}`,
    counts: new Map(),
    tamper: null,
    replay: new Map(),
    delayMs: 0,
    async stop(): Promise<void> {
      if (!server.listening) return
      const closed = once(server, 'close')
      server.close()
      server.closeAllConnections()
      await closed
    },
  }
  return proxy
}

/**
 * A scratch instance served at the domain of a proxy in front of it, so the
 * claims, cards and pages it holds name the address a reader asks: the proxy
 * starts first on its free port, and the instance then takes the proxy's
 * domain. Writes go to the instance itself (its `origin`), since the proxy
 * forwards only reads. Its caller stops both.
 */
export async function startProxiedInstance(options: ScratchOptions = {}): Promise<{ instance: ScratchInstance; proxy: ProxyInstance }> {
  // The proxy reads where to forward at each request, so the instance can start after it.
  const target = { origin: '' }
  const proxy = await startProxyInstance(target)
  try {
    const instance = await startScratchInstance({ ...options, domain: proxy.domain })
    target.origin = instance.origin
    return { instance, proxy }
  } catch (error) {
    await proxy.stop()
    throw error
  }
}
