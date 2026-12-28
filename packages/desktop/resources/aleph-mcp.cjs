#!/usr/bin/env node
// aleph-mcp: the command an MCP app runs to reach Aleph (docs/plans/mcp-and-api.md).
//
// It speaks the Model Context Protocol on stdin and stdout, one JSON-RPC
// message a line, and passes each tool call to the running Aleph over the
// socket Settings › Connections names, with its token. Aleph runs the tool
// and answers; with Aleph closed, or the MCP off, a call says so. Bundled
// with the app and run by its own binary as Node (ELECTRON_RUN_AS_NODE=1),
// so nothing else needs installing. No dependencies.
//
// At the start it gives the app Aleph's guide, how a workspace is organised
// (`GUIDE` in connection-tools.ts), as the MCP's instructions. With
// ALEPH_MCP_LOG set to a file, it adds one JSON line there for each message it
// answers (docs/plans/mcp-guide.md, the check `pnpm mcp-eval` scores).

'use strict'

const net = require('node:net')
const fs = require('node:fs')
const path = require('node:path')
const readline = require('node:readline')

const SOCKET = process.env.ALEPH_SOCKET || ''
const TOKEN = process.env.ALEPH_TOKEN || ''
// Where Aleph leaves its tools and its guide: beside the socket, unless the entry names the folder (a pipe on Windows has none).
const FILES = process.env.ALEPH_FILES || path.dirname(SOCKET)
const PROTOCOL = '2025-06-18'
const LOG = process.env.ALEPH_MCP_LOG || ''
const FALLBACK = 'Aleph is an outliner. Every node has an id; read_node shows a node with its child nodes, search finds nodes by their words. Writes reach the workspace at once, each a step its owner can undo in Aleph.'

// The app's name as a row it writes will say it ("Written by Claude").
const NAMES = { 'claude-ai': 'Claude', 'claude-code': 'Claude Code', cursor: 'Cursor', 'cursor-vscode': 'Cursor', windsurf: 'Windsurf', zed: 'Zed' }
let app = 'An app'

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`)
}

/** One call to Aleph over its socket, answered by its one line. */
function ask(request) {
  return new Promise((resolve, reject) => {
    if (SOCKET === '') return reject(new Error('Aleph’s socket isn’t set: copy the lines from Settings › Connections again.'))
    const conn = net.createConnection(SOCKET)
    let buffer = ''
    conn.setEncoding('utf8')
    conn.on('connect', () => conn.write(`${JSON.stringify({ id: 1, token: TOKEN, app, ...request })}\n`))
    conn.on('data', (chunk) => {
      buffer += chunk
      const at = buffer.indexOf('\n')
      if (at < 0) return
      conn.end()
      try {
        const reply = JSON.parse(buffer.slice(0, at))
        if (reply.error !== undefined) reject(new Error(reply.error))
        else resolve(reply.result)
      } catch (err) {
        reject(err)
      }
    })
    conn.on('error', () => reject(new Error('Aleph must be open, with Settings › Connections › MCP on, for this.')))
  })
}

/** One line in the log, when there is one; a failed write is left alone. */
function log(entry) {
  if (LOG === '') return
  try {
    fs.appendFileSync(LOG, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`)
  } catch {
    // The log is for a check; the app's call goes on without it.
  }
}

/** The guide: Aleph's own, the one it left in its folder when Aleph is closed, or one sentence. */
async function guide() {
  try {
    return String(await ask({ method: 'guide' }))
  } catch {
    try {
      return fs.readFileSync(path.join(FILES, 'connections-guide.txt'), 'utf8')
    } catch {
      return FALLBACK
    }
  }
}

/** The tools: Aleph's own list, or the one it left in its folder when Aleph is closed. */
async function tools() {
  try {
    return await ask({ method: 'list' })
  } catch {
    try {
      return JSON.parse(fs.readFileSync(path.join(FILES, 'connections-tools.json'), 'utf8'))
    } catch {
      return []
    }
  }
}

async function handle(message) {
  const { id, method, params } = message
  const entry = { method, ...(method === 'initialize' ? {} : { client: app }) }
  const reply = (result) => {
    send({ jsonrpc: '2.0', id, result })
    const text = result && Array.isArray(result.content) ? result.content.map((c) => c.text).join('\n') : JSON.stringify(result)
    log({ ...entry, ...(result && result.isError ? { isError: true } : {}), reply: String(text).slice(0, 2000) })
  }
  const fail = (code, text) => {
    send({ jsonrpc: '2.0', id, error: { code, message: text } })
    log({ ...entry, isError: true, reply: text })
  }
  switch (method) {
    case 'initialize': {
      const client = (params && params.clientInfo) || {}
      app = NAMES[client.name] || client.title || client.name || app
      entry.client = app
      return reply({
        protocolVersion: (params && params.protocolVersion) || PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: 'aleph', version: '1.0.0' },
        instructions: await guide(),
      })
    }
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return undefined
    case 'ping':
      return reply({})
    case 'tools/list':
      return reply({ tools: await tools() })
    case 'tools/call': {
      entry.tool = params && params.name
      entry.args = (params && params.arguments) || {}
      try {
        const text = await ask({ method: 'call', tool: params && params.name, args: (params && params.arguments) || {} })
        return reply({ content: [{ type: 'text', text: String(text) }] })
      } catch (err) {
        return reply({ content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }], isError: true })
      }
    }
    default:
      if (id !== undefined) return fail(-32601, `No method ${method}`)
      return undefined
  }
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  if (line.trim() === '') return
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
  }
  void handle(message)
})
