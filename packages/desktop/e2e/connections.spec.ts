// The connections you turn on (docs/plans/mcp-and-api.md): with the MCP on,
// the `aleph-mcp` command an AI app runs reaches the open workspace, its
// write lands in the window as a row that says where it came from, and the
// window's undo takes it back. The local API answers the same tools with the
// token, and refuses a call without it. Both are off until turned on.

import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { ConnectionsState } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-11-16 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row of yours
${drawer('cn000000-0000-4000-a000-000000000001')}`

const HOME = '00000000-0000-0000-0000-000000000008'
const SCRIPT = join(import.meta.dirname, '..', 'resources', 'aleph-mcp.cjs')

/** Runs the MCP's command with `messages`, as an app would, and gives back its replies by id. */
function mcp(env: Record<string, string>, messages: object[]): Promise<Map<number, { result?: { content: Array<{ text: string }>; isError?: boolean; tools?: unknown[] } }>> {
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

test('an AI app adds rows through the MCP, as itself, and the window undoes them; the API takes the token', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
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
      { id: 3, method: 'tools/call', params: { name: 'add_rows', arguments: { parent: HOME, rows: [{ text: 'Written by the app' }] } } },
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
    await page.keyboard.press('Meta+z')
    await expect(row).toHaveCount(0)

    // The API: the same tools, with the token; none without it.
    const call = async (headers: Record<string, string>) => {
      const res = await fetch(`${on.apiUrl}/tools/search`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ query: 'yours' }) })
      return { status: res.status, body: await res.text() }
    }
    expect((await call({})).status).toBe(401)
    const found = await call({ Authorization: `Bearer ${on.token}` })
    expect(found.status).toBe(200)
    expect(found.body).toContain('A row of yours')
  } finally {
    await ws.close()
  }
})
