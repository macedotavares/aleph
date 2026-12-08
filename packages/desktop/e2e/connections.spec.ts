// The connections you turn on (docs/plans/mcp-and-api.md): with the MCP on,
// the `aleph-mcp` command an AI app runs reaches the open workspace, its
// write lands in the window as a row that says where it came from, and the
// window's undo takes it back. The local API answers the same tools with the
// token, and refuses a call without it. Both are off until turned on. The
// app reads Aleph's guide at the start, and can make a search node the window
// shows (docs/plans/mcp-guide.md).

import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { ConnectionsState } from '@aleph/shared'
import { TOOLS } from '../electron/main/services/connection-tools.js'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-11-16 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row of yours
${drawer('cn000000-0000-4000-a000-000000000001')}`

const HOME = '00000000-0000-0000-0000-000000000008'
const SCRIPT = join(import.meta.dirname, '..', 'resources', 'aleph-mcp.cjs')

/** A port nothing holds now; the test's app takes it as its API's, so the user's own Aleph on 7316 never meets it. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => { resolve(port) })
    })
  })
}

/** Runs the MCP's command with `messages`, as an app would, and gives back its replies by id. */
function mcp(
  env: Record<string, string>,
  messages: object[],
): Promise<Map<number, { result?: { content: Array<{ text: string }>; isError?: boolean; tools?: Array<{ name: string; title?: string }>; instructions?: string } }>> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'inherit'] })
    const replies = new Map()
    let buffer = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const reply = JSON.parse(buffer.slice(0, at)) as { id: number }
        buffer = buffer.slice(at + 1)
        replies.set(reply.id, reply)
        if (replies.size === messages.filter((m) => 'id' in m).length) {
          child.kill()
          resolve(replies)
        }
      }
    })
    child.on('error', reject)
    for (const m of messages) child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`)
  })
}

test('an AI app adds a node through the MCP, as itself, and the window undoes it; the API takes the token', async () => {
  const ws = await launchWith(SOURCE, { env: { ALEPH_API_PORT: String(await freePort()) } })
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const off = (await page.evaluate(() => (window as unknown as { aleph: { getConnections: () => Promise<ConnectionsState> } }).aleph.getConnections())) as ConnectionsState
    expect(off.mcp).toBe(false)
    expect(off.api).toBe(false)

    const on = (await page.evaluate(() => (window as unknown as { aleph: { setConnections: (p: object) => Promise<ConnectionsState> } }).aleph.setConnections({ mcp: true, api: true }))) as ConnectionsState
    const env = (JSON.parse(on.mcpConfig) as { mcpServers: { aleph: { env: Record<string, string> } } }).mcpServers.aleph.env
    expect(env['ALEPH_TOKEN']).toBe(on.token)

    const replies = await mcp(env, [
      { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', version: '1' } } },
      { method: 'notifications/initialized' },
      { id: 2, method: 'tools/list' },
      { id: 3, method: 'tools/call', params: { name: 'add_nodes', arguments: { parent: HOME, nodes: [{ text: 'Written by the app' }] } } },
    ])
    expect((replies.get(2)?.result?.tools ?? []).length).toBeGreaterThan(10)
    expect(replies.get(3)?.result?.isError).toBeUndefined()

    // In the window, as a row that says where it came from.
    const row = page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: 'Written by the app' }) })
    await expect(row).toHaveCount(1)
    await expect(row.locator('[title^="Created"]').first()).toHaveAttribute('title', /\nWritten by Claude\.$/)

    // The window's undo takes it back.
    await page.locator('.block-editor-input', { hasText: 'A row of yours' }).click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(row).toHaveCount(0)

    // The API: the same tools, with the token; none without it.
    const call = async (headers: Record<string, string>) => {
      const res = await fetch(`${on.apiUrl}/tools/search`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ query: 'yours' }) })
      return { status: res.status, body: await res.text() }
    }
    expect((await call({})).status).toBe(401)
    // A token that is not Aleph's is refused as a missing one is, by the API and by the MCP's socket.
    expect((await call({ Authorization: 'Bearer not-the-token' })).status).toBe(401)
    const refused = await mcp({ ...env, ALEPH_TOKEN: 'not-the-token' }, [
      { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', version: '1' } } },
      { method: 'notifications/initialized' },
      { id: 2, method: 'tools/call', params: { name: 'add_nodes', arguments: { parent: HOME, nodes: [{ text: 'Written with a wrong token' }] } } },
    ])
    expect(refused.get(2)?.result?.isError).toBe(true)
    expect(refused.get(2)?.result?.content[0]?.text).toContain("isn't Aleph's")
    await expect(page.locator('.block-editor-input', { hasText: 'Written with a wrong token' })).toHaveCount(0)
    const found = await call({ Authorization: `Bearer ${on.token}` })
    expect(found.status).toBe(200)
    expect(found.body).toContain('A row of yours')
  } finally {
    await ws.close()
  }
})

const TASKS_SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** TODO Repot the fern  :task:
${drawer('cn000000-0000-4000-a000-000000000002')}*** TODO Oil the hinges  :task:
${drawer('cn000000-0000-4000-a000-000000000003')}*** A row of yours
${drawer('cn000000-0000-4000-a000-000000000001')}`

test('an AI app reads the guide, makes a search node the window shows, and the window undoes it', async () => {
  const ws = await launchWith(TASKS_SOURCE, { env: { ALEPH_API_PORT: String(await freePort()) } })
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const on = (await page.evaluate(() => (window as unknown as { aleph: { setConnections: (p: object) => Promise<ConnectionsState> } }).aleph.setConnections({ mcp: true, api: true }))) as ConnectionsState
    const env = (JSON.parse(on.mcpConfig) as { mcpServers: { aleph: { env: Record<string, string> } } }).mcpServers.aleph.env

    const replies = await mcp(env, [
      { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', version: '1' } } },
      { method: 'notifications/initialized' },
      { id: 2, method: 'tools/list' },
      { id: 3, method: 'tools/call', params: { name: 'add_search_node', arguments: { parent: HOME, title: 'Open tasks', query: { kind: 'task', state: 'open' } } } },
    ])
    expect(replies.get(1)?.result?.instructions).toContain('The Calendar holds one day for each date')
    const tools = replies.get(2)?.result?.tools ?? []
    // Every tool Aleph defines, and no other: a tool added there joins this check.
    expect(tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name))
    expect(tools.find((t) => t.name === 'add_search_node')?.title).toBe('Add a search node')
    expect(replies.get(3)?.result?.isError).toBeUndefined()

    // In the window: the search node, with both tasks under it once it opens.
    const search = page
      .locator('.app-main .outline-item', { has: page.locator(':scope > .outline-item-row .block-editor-input', { hasText: /^Open tasks$/ }) })
      .first()
    await expect(search).toBeVisible()
    await search.locator('.outline-item-toggle').first().click()
    const results = search.locator('.outline-item-children .block-editor-input')
    await expect(results).toHaveCount(2)
    await expect(results.filter({ hasText: 'Repot the fern' })).toHaveCount(1)
    await expect(results.filter({ hasText: 'Oil the hinges' })).toHaveCount(1)

    // The window's undo takes it away.
    await page.locator('.block-editor-input', { hasText: 'A row of yours' }).click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(page.locator('.app-main .block-editor-input', { hasText: 'Open tasks' })).toHaveCount(0)

    // The API gives the guide too, with the token.
    const res = await fetch(`${on.apiUrl}/guide`, { headers: { Authorization: `Bearer ${on.token}` } })
    expect(res.status).toBe(200)
    expect(((await res.json()) as { guide: string }).guide).toContain('Calendar')
  } finally {
    await ws.close()
  }
})

test('the API on while another app holds its port says so in Settings, and serves once the port is free', async () => {
  const port = await freePort()
  const other = createServer()
  await new Promise<void>((resolve) => other.listen(port, '127.0.0.1', resolve))
  const ws = await launchWith(SOURCE, { env: { ALEPH_API_PORT: String(port) } })
  const { page } = ws
  const set = (patch: object) => page.evaluate((p) => (window as unknown as { aleph: { setConnections: (p: object) => Promise<ConnectionsState> } }).aleph.setConnections(p), patch) as Promise<ConnectionsState>
  try {
    await gotoSection(page, 'Notebook')
    const blocked = await set({ api: true })
    expect(blocked.api).toBe(true)
    expect(blocked.apiBlocked).toBe(true)

    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Connections' }).click()
    const line = `Another app on this Mac is using port ${port}, so scripts can’t connect. Quit that app or turn its API off, then turn this switch on again.`
    await expect(page.getByText(line)).toBeVisible()
    await expect(page.getByRole('switch', { name: 'Let scripts connect' })).not.toBeChecked()
    await expect(page.getByText('Address', { exact: true })).toHaveCount(0)
    for (const scheme of ['light', 'dark'] as const) {
      await page.evaluate((s) => { document.documentElement.setAttribute('data-theme', s) }, scheme)
      const shot = `connections-blocked-${scheme}.png`
      await page.screenshot({ path: process.env['E2E_SHOTS'] ? join(process.env['E2E_SHOTS'], shot) : test.info().outputPath(shot) })
    }

    // The other app lets go; switching on again serves.
    await new Promise<void>((resolve) => other.close(() => { resolve() }))
    await page.getByRole('switch', { name: 'Let scripts connect' }).click()
    await expect(page.getByRole('switch', { name: 'Let scripts connect' })).toBeChecked()
    await expect(page.getByText('Address', { exact: true })).toBeVisible()
    expect((await set({ api: true })).apiBlocked).toBe(false)
  } finally {
    other.close()
    await ws.close()
  }
})
