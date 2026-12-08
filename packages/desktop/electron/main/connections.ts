// The connections you turn on (docs/plans/mcp-and-api.md): the MCP, which AI
// apps reach through the small `aleph-mcp` command bundled with the app, and
// the local API, which scripts and apps on this Mac reach over HTTP on
// localhost. Both are off until turned on in Settings › Connections; turning
// one on is the approval rule §11 asks for, so its writes reach the graph
// directly, each a step in the windows' undo named for its app, recorded in
// the activity log, kept by History.
//
// The MCP's command passes each call to this process over a socket in app
// data, one JSON line a call, with the token Settings shows; the API takes
// the same token as a bearer. With no workspace open, a call says so.

import { createServer as createSocketServer, type Server } from 'node:net'
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WebContents } from 'electron'
import type { ConnectionsState } from '@aleph/shared'
import type { Ctx } from './services/context.js'
import type { PreferenceStore } from './preferences.js'
import { GUIDE, TOOLS, runTool, type ToolAnswer } from './services/connection-tools.js'
import { present } from '@aleph/shared'

/** The socket the MCP's command speaks to, and the tools and the guide it gives while Aleph is closed. */
export const SOCKET_FILE = 'connections.sock'
const TOOLS_FILE = 'connections-tools.json'
const GUIDE_FILE = 'connections-guide.txt'
/** The API's port on localhost. `ALEPH_API_PORT` stands in for it under test, as `ALEPH_PLACES_URL` does for the places' lookup. */
const API_PORT = 7316
function apiPort(): number {
  const own = Number(process.env['ALEPH_API_PORT'])
  return Number.isInteger(own) && own > 0 && own < 65536 ? own : API_PORT
}

/** The tools that only read; any other writes, and its step goes to the windows' undo. */
const READS = new Set(TOOLS.filter((t) => t.annotations.readOnlyHint).map((t) => t.name))

/** An error as an app reads it: a refusal's own words, without the kind the main process gives it. */
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).replace(/^InvalidInput: /, '')

export interface ConnectionsDeps {
  appDataDir: string
  preferences: PreferenceStore
  getCtx: () => Ctx | null
  /** The open windows, each sent a write's step for its undo. */
  windows: () => Array<{ webContents: Pick<WebContents, 'send'> }>
  /** The binary and the command's script, for the lines Settings shows. */
  exePath: string
  scriptPath: string
}

export class Connections {
  private socket: Server | null = null
  private http: HttpServer | null = null
  /** The API is on, and another app on this Mac holds its port. */
  private apiBlocked = false

  constructor(private readonly deps: ConnectionsDeps) {}

  private get socketPath(): string {
    return join(this.deps.appDataDir, SOCKET_FILE)
  }

  /** What Settings › Connections shows. */
  state(): ConnectionsState {
    const prefs = this.deps.preferences.get().connections
    const token = prefs.token ?? ''
    const mcpConfig = JSON.stringify(
      {
        mcpServers: {
          aleph: {
            command: this.deps.exePath,
            args: [this.deps.scriptPath],
            env: { ELECTRON_RUN_AS_NODE: '1', ALEPH_SOCKET: this.socketPath, ALEPH_TOKEN: token },
          },
        },
      },
      null,
      2,
    )
    return { mcp: prefs.mcp, api: prefs.api, apiBlocked: prefs.api && this.apiBlocked, token, apiUrl: `http://127.0.0.1:${apiPort()}`, mcpConfig }
  }

  /** Turns the connections on or off as asked, a token made at the first. */
  async set(patch: { mcp?: boolean; api?: boolean }): Promise<ConnectionsState> {
    const prefs = this.deps.preferences.get().connections
    const next = { ...prefs, ...patch }
    if (next.token === null && (next.mcp || next.api)) next.token = randomBytes(24).toString('hex')
    this.deps.preferences.set({ connections: next })
    await this.apply()
    return this.state()
  }

  /** A new token: every app set up with the old one has to take the new. */
  newToken(): ConnectionsState {
    const prefs = this.deps.preferences.get().connections
    this.deps.preferences.set({ connections: { ...prefs, token: randomBytes(24).toString('hex') } })
    return this.state()
  }

  /** Starts what is on and stops what is off. */
  async apply(): Promise<void> {
    const prefs = this.deps.preferences.get().connections
    if (prefs.mcp && this.socket === null) this.startSocket()
    if (!prefs.mcp && this.socket !== null) this.stopSocket()
    if (prefs.api && this.http === null) await this.startHttp()
    if (!prefs.api) {
      this.http?.close()
      this.http = null
      this.apiBlocked = false
    }
  }

  stop(): void {
    this.stopSocket()
    this.http?.close()
    this.http = null
  }

  private startSocket(): void {
    const path = this.socketPath
    // A socket left by a crash refuses the listen.
    if (existsSync(path)) rmSync(path, { force: true })
    // The tools the command lists, and the guide it gives, while Aleph is closed.
    writeFileSync(join(this.deps.appDataDir, TOOLS_FILE), JSON.stringify(TOOLS), 'utf8')
    writeFileSync(join(this.deps.appDataDir, GUIDE_FILE), GUIDE, 'utf8')
    const server = createSocketServer((conn) => {
      let buffer = ''
      conn.setEncoding('utf8')
      conn.on('data', (chunk: string) => {
        buffer += chunk
        for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
          const line = buffer.slice(0, at)
          buffer = buffer.slice(at + 1)
          if (line.trim() !== '') void this.answer(line).then((reply) => conn.write(`${reply}\n`))
        }
      })
      conn.on('error', () => conn.destroy())
    })
    server.on('error', (err) => {
      console.error('[connections] the MCP socket:', err)
    })
    server.listen(path)
    this.socket = server
  }

  private stopSocket(): void {
    this.socket?.close()
    this.socket = null
    if (existsSync(this.socketPath)) rmSync(this.socketPath, { force: true })
  }

  /** One line from the MCP's command, answered as one line. */
  private async answer(line: string): Promise<string> {
    let id: unknown = null
    try {
      const msg = JSON.parse(line) as { id?: unknown; token?: unknown; app?: unknown; method?: unknown; tool?: unknown; args?: unknown }
      id = msg.id ?? null
      if (!this.allowed(msg.token)) return JSON.stringify({ id, error: "The token isn't Aleph's: copy it again from Settings › Connections." })
      if (msg.method === 'list') return JSON.stringify({ id, result: TOOLS })
      if (msg.method === 'guide') return JSON.stringify({ id, result: GUIDE })
      const app = typeof msg.app === 'string' && msg.app.trim() !== '' ? msg.app.trim() : 'An app'
      const answer = await this.call(app, typeof msg.tool === 'string' ? msg.tool : '', (msg.args ?? {}) as Record<string, unknown>)
      return JSON.stringify({ id, result: answer.text })
    } catch (err) {
      // why: the error goes back to the app that asked, as its answer.
      return JSON.stringify({ id, error: errorText(err) })
    }
  }

  private allowed(token: unknown): boolean {
    const own = this.deps.preferences.get().connections.token
    return own !== null && typeof token === 'string' && token === own
  }

  /** A tool run for an app; a write's step goes to every window's undo, and to the activity log. */
  async call(app: string, tool: string, args: Record<string, unknown>): Promise<ToolAnswer> {
    const open = this.deps.getCtx()
    if (open === null) throw new Error('No workspace is open in Aleph.')
    const run = async (): Promise<ToolAnswer> => {
      // The index as it is at the call's turn: a reload may have built another meanwhile.
      const ctx = this.deps.getCtx()
      if (ctx === null) throw new Error('No workspace is open in Aleph.')
      const writes = !READS.has(tool)
      const logged = writes ? (ctx.activity?.beforeCall(ctx.db, 'apply_connection_ops', { app, tool, ...args }) ?? null) : null
      const answer = await runTool(ctx, app, tool, args)
      logged?.(answer.text)
      return answer
    }
    // Its turn in the workspace's line (EA15b part 3, `services/write-line.ts`):
    // after a large write of yours that runs now, so it reads none half made.
    const answer = await (open.line === undefined ? run() : open.line.turn(run))
    if (answer.step !== undefined) for (const win of this.deps.windows()) win.webContents.send('aleph:connection-step', answer.step)
    return answer
  }

  /** Resolves once the listen has answered: a port another app holds is recorded, and Settings says so. */
  private startHttp(): Promise<void> {
    const server = createHttpServer((req, res) => {
      const reply = (status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(body))
      }
      const auth = req.headers['authorization']
      if (!this.allowed(typeof auth === 'string' ? auth.replace(/^Bearer\s+/i, '') : null)) {
        reply(401, { error: 'A bearer token from Settings › Connections is needed.' })
        return
      }
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (req.method === 'GET' && url.pathname === '/tools') {
        reply(200, TOOLS)
        return
      }
      if (req.method === 'GET' && url.pathname === '/guide') {
        reply(200, { guide: GUIDE })
        return
      }
      const match = /^\/tools\/([a-z_]+)$/.exec(url.pathname)
      if (req.method !== 'POST' || match === null) {
        reply(404, { error: 'POST /tools/<name>, GET /tools or GET /guide.' })
        return
      }
      let body = ''
      req.setEncoding('utf8')
      req.on('data', (chunk: string) => (body += chunk))
      req.on('end', () => {
        const app = typeof req.headers['x-aleph-app'] === 'string' ? req.headers['x-aleph-app'] : 'A script'
        let args: Record<string, unknown>
        try {
          args = body.trim() === '' ? {} : (JSON.parse(body) as Record<string, unknown>)
        } catch {
          // why: a body that isn't JSON is the caller's mistake, answered with a 400.
          reply(400, { error: 'The body is no JSON.' })
          return
        }
        this.call(app, present(match[1]), args).then(
          (answer) => {
            reply(200, { text: answer.text })
          },
          (err: unknown) => {
            reply(400, { error: errorText(err) })
          },
        )
      })
    })
    return new Promise((resolve) => {
      server.once('listening', () => {
        this.http = server
        this.apiBlocked = false
        resolve()
      })
      server.on('error', (err: NodeJS.ErrnoException) => {
        console.error('[connections] the local API:', err)
        if (this.http === server) this.http = null
        this.apiBlocked = err.code === 'EADDRINUSE'
        resolve()
      })
      // Localhost alone: nothing off this Mac reaches it.
      server.listen(apiPort(), '127.0.0.1')
    })
  }
}
