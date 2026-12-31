// The connections you turn on (docs/plans/mcp-and-api.md): with the MCP on,
// the `aleph-mcp` command an AI app runs reaches the open workspace, its
// write lands in the window as a row that says where it came from, and the
// window's undo takes it back. The local API answers the same tools with the
// token, and refuses a call without it. Both are off until turned on. The
// app reads Aleph's guide at the start, and can make a search node the window
// shows (docs/plans/mcp-guide.md). Settings sets Aleph up in Claude Desktop's
// settings file with one press, in a stand-in folder the spec makes, never the
// real one, and says when Claude's command has called (docs/plans/claude-desktop-setup.md).
// The row names each state in a tag beside its label (backlog #2302): its ink
// centred on the label's line and its words readable on its fill, read from
// the pixels in both themes, on a 2× screen and a 1×.

import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { present, type ConnectionsState } from '@aleph/shared'
import { TOOLS } from '../electron/main/services/connection-tools.js'
import { gotoSection, launchWith } from './workspace.js'
import { centreBelow, elementInk, mainColour, textInk, type Rgb } from './ink.js'
import { drawer } from '../test-support/org-headings.js'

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

/** The MCP and the API turned on, as Settings turns them on; what Settings then shows. */
const turnOn = (page: Page): Promise<ConnectionsState> =>
  page.evaluate(() => (window as unknown as { aleph: { setConnections: (p: object) => Promise<ConnectionsState> } }).aleph.setConnections({ mcp: true, api: true }))

/** Runs the MCP's command with `messages`, as an app would (by default the script, run by Node), and gives back its replies by id. */
function mcp(
  env: Record<string, string>,
  messages: object[],
  run: { command: string; args: string[] } = { command: process.execPath, args: [SCRIPT] },
): Promise<Map<number, { result?: { content: Array<{ text: string }>; isError?: boolean; tools?: Array<{ name: string; title?: string }>; instructions?: string } }>> {
  return new Promise((resolve, reject) => {
    const child = spawn(run.command, run.args, { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'inherit'] })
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
    const off = await page.evaluate(() => (window as unknown as { aleph: { getConnections: () => Promise<ConnectionsState> } }).aleph.getConnections())
    expect(off.mcp).toBe(false)
    expect(off.api).toBe(false)

    const on = await turnOn(page)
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

    // Claude Desktop's agent mode names itself by its settings' entry: the row still says Claude (#2283).
    await mcp(env, [
      { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'local-agent-mode-aleph-dev', version: '1' } } },
      { method: 'notifications/initialized' },
      { id: 2, method: 'tools/call', params: { name: 'add_nodes', arguments: { parent: HOME, nodes: [{ text: 'Written in agent mode' }] } } },
    ])
    const agentRow = page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: 'Written in agent mode' }) })
    await expect(agentRow.locator('[title^="Created"]').first()).toHaveAttribute('title', /\nWritten by Claude\.$/)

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
    const on = await turnOn(page)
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

test('a formula an AI app adds shows its value in the window and in the app’s next read, and the window undoes it', async () => {
  const ws = await launchWith(SOURCE, { env: { ALEPH_API_PORT: String(await freePort()) } })
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const on = await turnOn(page)
    const env = (JSON.parse(on.mcpConfig) as { mcpServers: { aleph: { env: Record<string, string> } } }).mcpServers.aleph.env
    const call = async (name: string, args: object) => {
      const replies = await mcp(env, [
        { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', version: '1' } } },
        { method: 'notifications/initialized' },
        { id: 2, method: 'tools/call', params: { name, arguments: args } },
      ])
      expect(replies.get(2)?.result?.isError).toBeUndefined()
      return replies.get(2)?.result?.content[0]?.text ?? ''
    }
    const YOURS = 'cn000000-0000-4000-a000-000000000001'
    await call('add_nodes', { parent: YOURS, nodes: [{ text: '12' }, { text: '8' }] })
    const { made } = JSON.parse(await call('add_nodes', { parent: YOURS, nodes: [{ text: 'Total =sum(above)' }] })) as { made: Array<{ id: string }> }
    await expect.poll(async () => (JSON.parse(await call('read_node', { id: made[0]?.id })) as { value?: string }).value).toBe('20')

    // In the window: a formula at rest, under the node it sums, after its numbers.
    const yours = page
      .locator('.app-main .outline-item', { has: page.locator(':scope > .outline-item-row .block-editor-input', { hasText: 'A row of yours' }) })
      .first()
    const value = yours.locator('.outline-item-children .formula-rest .formula-value')
    if ((await value.count()) === 0) await yours.locator('.outline-item-toggle').first().click()
    await expect(value).toHaveText('20')

    // The window's undo takes it back.
    await page.locator('.block-editor-input', { hasText: 'A row of yours' }).click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(value).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a word an AI app changes in a node leaves the node’s links links in the window, and the window undoes it', async () => {
  const PRIYA = 'cn000000-0000-4000-a000-000000000002'
  const LUNCH = 'cn000000-0000-4000-a000-000000000003'
  const source = `${SOURCE}*** Priya
${drawer(PRIYA)}*** Lunch with [[id:${PRIYA}][Priya]] on Friday
${drawer(LUNCH)}`
  const ws = await launchWith(source, { env: { ALEPH_API_PORT: String(await freePort()) } })
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const on = await turnOn(page)
    const env = (JSON.parse(on.mcpConfig) as { mcpServers: { aleph: { env: Record<string, string> } } }).mcpServers.aleph.env
    const call = async (name: string, args: object) => {
      const replies = await mcp(env, [
        { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', version: '1' } } },
        { method: 'notifications/initialized' },
        { id: 2, method: 'tools/call', params: { name, arguments: args } },
      ])
      expect(replies.get(2)?.result?.isError).toBeUndefined()
      return replies.get(2)?.result?.content[0]?.text ?? ''
    }
    const read = async () => (JSON.parse(await call('read_node', { id: LUNCH })) as { text: string }).text
    const row = page.locator('.app-main .outline-item-row', { hasText: 'with Priya' })
    await expect(row).toHaveText(/Lunch with Priya on Friday/)
    await expect(row.locator(`.inline-link[data-link-id="${PRIYA}"]`)).toHaveText('Priya')

    const text = await read()
    expect(text).toBe(`Lunch with [[id:${PRIYA}][Priya]] on Friday`)
    await call('edit_node', { id: LUNCH, text: text.replace('Friday', 'Monday') })
    await expect(row).toHaveText(/Lunch with Priya on Monday/)
    await expect(row.locator(`.inline-link[data-link-id="${PRIYA}"]`)).toHaveText('Priya')
    // Sent back as it was read, it adds no step: the one undo takes the word back.
    await call('edit_node', { id: LUNCH, text: await read() })
    await page.locator('.block-editor-input', { hasText: 'A row of yours' }).click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(row).toHaveText(/Lunch with Priya on Friday/)
    await expect(row.locator(`.inline-link[data-link-id="${PRIYA}"]`)).toHaveText('Priya')
    expect(await read()).toBe(text)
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
  const set = (patch: object) => page.evaluate((p) => (window as unknown as { aleph: { setConnections: (p: object) => Promise<ConnectionsState> } }).aleph.setConnections(p), patch)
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

/** Claude Desktop's settings as a person might keep them: another server, and a setting of Claude's own. */
const CLAUDE_SETTINGS = `{
  "mcpServers": {
    "weather": {
      "command": "uvx",
      "args": ["weather-server"]
    }
  },
  "globalShortcut": "Alt+Space"
}
`

interface ClaudeEntry {
  command: string
  args: string[]
  env: Record<string, string>
}

test('Settings sets Aleph up in Claude Desktop with one press, says when Claude’s command called, and takes it out again, the rest of Claude’s file kept', async () => {
  const claude = mkdtempSync(join(tmpdir(), 'aleph-e2e-claude-'))
  const file = join(claude, 'claude_desktop_config.json')
  writeFileSync(file, CLAUDE_SETTINGS)
  const ws = await launchWith(SOURCE, { env: { ALEPH_API_PORT: String(await freePort()), ALEPH_CLAUDE_DESKTOP_DIR: claude } })
  const { page } = ws
  /** The window comes to the front, and the row reads Claude's file again. */
  const toFront = () => page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const shot = async (name: string) => {
    const path = process.env['E2E_SHOTS'] ? join(process.env['E2E_SHOTS'], name) : test.info().outputPath(name)
    await page.screenshot({ path })
  }
  try {
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Connections' }).click()
    const row = page.locator('.settings-item', { has: page.locator('.settings-item-label', { hasText: /^Claude Desktop$/ }) })
    // No row while the MCP is off and Claude's file holds no entry of this Aleph's.
    await expect(row).toHaveCount(0)
    await page.getByRole('switch', { name: 'Let AI apps connect' }).click()
    await expect(row).toContainText('Adds Aleph to Claude’s own settings file and keeps everything else in the file as it was.')
    await expect(page.getByText('Set up another app', { exact: true })).toBeVisible()
    await row.getByRole('button', { name: 'Set up', exact: true }).click()
    await expect(row).toContainText('Quit Claude and open it again, since closing its window leaves Claude running with the settings it had.')

    // In Claude's file: the entry under the dev channel's name, the rest as it was, the file as it was beside it.
    const written = JSON.parse(readFileSync(file, 'utf8')) as { mcpServers: Record<string, unknown>; globalShortcut: string }
    const entry = written.mcpServers['aleph-dev'] as ClaudeEntry
    expect(entry.args[0]).toMatch(/aleph-mcp\.cjs$/)
    expect(written.mcpServers['weather']).toEqual({ command: 'uvx', args: ['weather-server'] })
    expect(written.globalShortcut).toBe('Alt+Space')
    expect(readFileSync(`${file}.before-aleph`, 'utf8')).toBe(CLAUDE_SETTINGS)

    // Claude opens and starts its command as the entry says: Aleph's own binary, running the bundled script.
    const replies = await mcp(
      entry.env,
      [
        { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', version: '1' } } },
        { method: 'notifications/initialized' },
        { id: 2, method: 'tools/list' },
      ],
      { command: entry.command, args: entry.args },
    )
    expect((replies.get(2)?.result?.tools ?? []).length).toBeGreaterThan(10)
    await toFront()
    await expect(row).toContainText(/^Claude DesktopConnectedClaude is connected, and last reached Aleph at \d\d:\d\d\.$/)
    await shot('claude-desktop-connected.png')

    // Out of date: the token in the file isn't Aleph's. The trash icon's ink is centred on the Update button's capital, both themes.
    writeFileSync(file, readFileSync(file, 'utf8').replace(entry.env['ALEPH_TOKEN'] ?? '', 'an-old-token'))
    await toFront()
    const update = row.getByRole('button', { name: 'Update', exact: true })
    await expect(update).toBeVisible()
    const trash = row.getByRole('button', { name: 'Remove Aleph from Claude' })
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await page.waitForTimeout(200)
      const icon = await elementInk(page, trash.locator('svg'), 0)
      const cap = await textInk(page, update, 'U')
      const dy = (icon.top + icon.bottom) / 2 - (cap.top + cap.bottom) / 2
      console.log(`the trash icon against Update's capital, ${theme}: ${dy.toFixed(2)}px`)
      expect(Math.abs(dy), `${theme}: the trash icon against Update`).toBeLessThanOrEqual(0.75)
      await shot(`claude-desktop-out-of-date-${theme}.png`)
    }
    await page.evaluate(() => { document.documentElement.removeAttribute('data-theme') })
    await update.click()
    await expect(row).toContainText('Quit Claude and open it again')

    // The trash icon takes Aleph out: Claude's file as it was before Set up.
    await trash.click()
    await expect(row.getByRole('button', { name: 'Set up', exact: true })).toBeVisible()
    expect(readFileSync(file, 'utf8')).toBe(CLAUDE_SETTINGS)

    // A file Aleph can't read: a warning with Show in Finder, its icon centred on the label's capitals, both themes.
    writeFileSync(file, '{ "mcpServers": ')
    await toFront()
    await expect(row).toContainText('Aleph can’t read Claude’s settings file because its text isn’t valid JSON')
    await expect(row).toHaveClass(/is-warning/)
    await expect(row.getByRole('button', { name: /^Show in / })).toBeVisible()
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await page.waitForTimeout(200)
      const icon = await elementInk(page, row.locator('.settings-item-warning-icon'), 0)
      const cap = await textInk(page, row.locator('.settings-item-label'), 'D')
      const dy = (icon.top + icon.bottom) / 2 - (cap.top + cap.bottom) / 2
      console.log(`the warning icon against the label's capital, ${theme}: ${dy.toFixed(2)}px`)
      expect(Math.abs(dy), `${theme}: the warning icon against the label`).toBeLessThanOrEqual(0.75)
      await shot(`claude-desktop-unreadable-${theme}.png`)
    }
    expect(readFileSync(file, 'utf8')).toBe('{ "mcpServers": ')
  } finally {
    await ws.close()
    rmSync(claude, { recursive: true, force: true })
  }
})

/** WCAG's contrast between two colours, 1 to 21. */
function contrast(a: Rgb, b: Rgb): number {
  const luminance = ([r, g, bl]: Rgb): number => {
    const [x, y, z] = [r, g, bl].map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number]
    return 0.2126 * x + 0.7152 * y + 0.0722 * z
  }
  const [lighter, darker] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number]
  return (lighter + 0.05) / (darker + 0.05)
}

/** The colour `el`'s words are set in, as the canvas draws it, whatever form the style gives it. */
const textColour = (el: Locator): Promise<Rgb> =>
  el.evaluate((node) => {
    const g = new OffscreenCanvas(1, 1).getContext('2d')
    if (g === null) throw new Error('no 2d context')
    g.fillStyle = getComputedStyle(node).color
    g.fillRect(0, 0, 1, 1)
    const [r = 0, gr = 0, b = 0] = g.getImageData(0, 0, 1, 1).data
    return [r, gr, b] as const
  })

for (const scale of [2, 1]) {
  test(`the Claude Desktop row names its state in a tag of one of four tones, on a ${scale}× screen`, async () => {
    const claude = mkdtempSync(join(tmpdir(), 'aleph-e2e-claude-'))
    const file = join(claude, 'claude_desktop_config.json')
    writeFileSync(file, CLAUDE_SETTINGS)
    const ws = await launchWith(SOURCE, {
      env: { ALEPH_API_PORT: String(await freePort()), ALEPH_CLAUDE_DESKTOP_DIR: claude },
      switches: [`--force-device-scale-factor=${scale}`],
    })
    let page = ws.page
    const shots = process.env['E2E_SHOTS'] ?? test.info().outputDir
    mkdirSync(shots, { recursive: true })
    const row = () => page.locator('.settings-item', { has: page.locator('.settings-item-label', { hasText: /^Claude Desktop$/ }) })
    const tag = () => row().locator('.settings-status')
    const toFront = () => page.evaluate(() => window.dispatchEvent(new Event('focus')))
    /** Settings › Connections, the pane at its narrowest. */
    const openConnections = async () => {
      await gotoSection(page, 'Notebook')
      await page.keyboard.press('ControlOrMeta+,')
      await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Connections' }).click()
      await page.locator('.settings-pane').evaluate((el) => {
        ;(el as HTMLElement).style.width = '520px'
        ;(el as HTMLElement).style.height = '700px'
      })
      expect(await page.evaluate(() => window.devicePixelRatio)).toBe(scale)
    }
    /** The row says `label` in `tone`; then, in both themes, where the tag's ink stands and how its words read on its fill. */
    const says = async (label: string, tone: 'success' | 'warning' | 'danger' | 'muted') => {
      await expect(tag()).toHaveText(label)
      await expect(tag()).toHaveClass(new RegExp(`\\bchip--${tone}\\b`))
      await expect(tag()).toHaveCount(1)
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((t) => {
          document.documentElement.setAttribute('data-theme', t)
        }, theme)
        await page.mouse.move(0, 0)
        await page.waitForTimeout(250)
        const name = await textInk(page, row().locator('.settings-item-label'), 'D')
        const word = await textInk(page, tag(), label.charAt(0))
        const below = centreBelow(word, name)
        const box = present(await tag().boundingBox())
        const fill = await mainColour(page, { x: box.x + 2, y: box.y + 2, width: box.width - 4, height: box.height - 4 })
        const ratio = contrast(await textColour(tag()), fill)
        console.log(`"${label}" ${scale}× ${theme}: ${below.toFixed(2)}px below the label's centre, ${ratio.toFixed(2)}:1 on its fill`)
        expect(Math.abs(below), `${label}, ${theme}: the tag against the label's line`).toBeLessThanOrEqual(0.75)
        expect(ratio, `${label}, ${theme}: the tag's words on its fill`).toBeGreaterThanOrEqual(4.5)
        const slug = label.toLowerCase().replace(/[^a-z]+/g, '-')
        await page.locator('.settings-pane').screenshot({ path: join(shots, `2302-${slug}-${theme}-${scale}x.png`) })
      }
      await page.evaluate(() => {
        document.documentElement.removeAttribute('data-theme')
      })
    }
    try {
      await openConnections()
      await page.getByRole('switch', { name: 'Let AI apps connect' }).click()
      // Before Set up the button says it, so there is no tag.
      await expect(row().getByRole('button', { name: 'Set up', exact: true })).toBeVisible()
      await expect(tag()).toHaveCount(0)

      await row().getByRole('button', { name: 'Set up', exact: true }).click()
      await says('Restart Claude', 'warning')
      const written = JSON.parse(readFileSync(file, 'utf8')) as { mcpServers: Record<string, ClaudeEntry> }
      const entry = present(written.mcpServers['aleph-dev'])

      // Aleph opened again, Claude not heard from yet.
      page = await ws.relaunch()
      await openConnections()
      await says('Waiting for Claude', 'warning')

      // Claude's command calls, as the entry says.
      await mcp(entry.env, [{ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', version: '1' } } }], {
        command: entry.command,
        args: entry.args,
      })
      await toFront()
      await says('Connected', 'success')

      // The connection off, the entry still in Claude's file.
      await page.getByRole('switch', { name: 'Let AI apps connect' }).click()
      await says('Off', 'muted')
      await expect(page.locator('.settings-item', { hasText: 'Claude Desktop' }).first()).toContainText('Claude can’t reach it while AI apps are switched off')
      await page.getByRole('switch', { name: 'Let AI apps connect' }).click()

      const whole = readFileSync(file, 'utf8')
      writeFileSync(file, whole.replace(entry.env['ALEPH_TOKEN'] ?? '', 'an-old-token'))
      await toFront()
      await says('Needs update', 'warning')

      writeFileSync(file, CLAUDE_SETTINGS)
      await toFront()
      await says('Removed', 'warning')

      writeFileSync(file, '{ "mcpServers": ')
      await toFront()
      await says('Can’t open settings', 'danger')
      expect(readFileSync(file, 'utf8')).toBe('{ "mcpServers": ')
    } finally {
      await ws.close()
      rmSync(claude, { recursive: true, force: true })
    }
  })
}
