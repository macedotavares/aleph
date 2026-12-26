// The packaged app's security settings (docs/plans/code-health.md, CH1 step 8
// and decision 6; docs/quality/security-findings.md, S4 and S8): what the build
// the user runs holds, read from the build itself. The windows run with Node
// off, context isolation and the sandbox on; the page has no `require`,
// `process`, `module` or `ipcRenderer`; the page's Content-Security-Policy holds
// its directives; the app loads from its `app.asar`; and the binary's fuses
// (Electron's switches, burned in at package time) are no weaker than they were
// the day this spec was written.
//
// The fuses and the policy are held as a ratchet. Each fuse has the state the
// app wants and the state it holds today, and passes in either. When the fix
// of S4 (`electronFuses` in electron-builder.yml) turns a fuse to the state the
// app wants, this spec fails once, naming the fuse: its `today` is set to its
// `wanted` state in the same commit, and the fuse cannot go back unseen (a
// fuse in a state weaker than its `today` fails). The policy's `connect-src`
// may name the four sources the app needs and no others: it names no websocket
// source (S8, fixed 2026-12-08: the production build drops the `ws:` that
// index.html keeps for the development server's reload).
//
// Run against a build kept in the scratchpad (docs/testing.md, The user's Aleph).

import { existsSync } from 'node:fs'
// Loads Electron's own types, which type what `app.evaluate` hands its callback.
import type {} from 'electron'
import { expect, test } from '@playwright/test'
import { FuseV1Options, getCurrentFuseWire } from '@electron/fuses'
import { launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Notes
${drawer('pa100000-0000-4000-a000-000000000001')}`

/** The web preferences a window was made with. Electron has the method (since 12) and its typings leave it out. */
interface WebContentsWithPrefs extends Electron.WebContents {
  getLastWebPreferences(): Electron.WebPreferences
}

/** A fuse's state in the binary's wire, as @electron/fuses reads it (its `FuseState` is not exported). */
const ENABLE = 49
const DISABLE = 48

/** A fuse: the state the app wants, and the state it holds today. A fuse passes in either. */
interface Fuse {
  name: string
  index: FuseV1Options
  wanted: boolean
  today: boolean
  /** Why today's state stays, where it does. */
  why?: string
}

const FUSES: Fuse[] = [
  {
    name: 'RunAsNode',
    index: FuseV1Options.RunAsNode,
    wanted: false,
    today: true,
    why: "the MCP's command runs Aleph's binary with ELECTRON_RUN_AS_NODE (connections.ts)",
  },
  { name: 'EnableCookieEncryption', index: FuseV1Options.EnableCookieEncryption, wanted: true, today: true },
  { name: 'EnableNodeOptionsEnvironmentVariable', index: FuseV1Options.EnableNodeOptionsEnvironmentVariable, wanted: false, today: false },
  { name: 'EnableNodeCliInspectArguments', index: FuseV1Options.EnableNodeCliInspectArguments, wanted: false, today: true },
  { name: 'EnableEmbeddedAsarIntegrityValidation', index: FuseV1Options.EnableEmbeddedAsarIntegrityValidation, wanted: true, today: true },
  { name: 'OnlyLoadAppFromAsar', index: FuseV1Options.OnlyLoadAppFromAsar, wanted: true, today: true },
  { name: 'LoadBrowserProcessSpecificV8Snapshot', index: FuseV1Options.LoadBrowserProcessSpecificV8Snapshot, wanted: false, today: false },
  {
    name: 'GrantFileProtocolExtraPrivileges',
    index: FuseV1Options.GrantFileProtocolExtraPrivileges,
    wanted: false,
    today: true,
    why: "the app's own page loads from a file: address",
  },
]

/** `connect-src` may name these and no others: the packaged policy names no websocket source (S8). */
const CONNECT_SOURCES = ["'self'", 'aleph-asset:', 'aleph-map:']

function directives(policy: string): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const part of policy.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/)
    if (name !== undefined && name !== '') out.set(name, sources)
  }
  return out
}

test('the windows run with Node off, context isolation and the sandbox on', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const all = await ws.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((w) => (w.webContents as WebContentsWithPrefs).getLastWebPreferences()),
    )
    expect(all.length).toBeGreaterThan(0)
    for (const prefs of all) {
      expect(prefs.nodeIntegration ?? false).toBe(false)
      expect(prefs.contextIsolation ?? true).toBe(true)
      expect(prefs.sandbox ?? true).toBe(true)
      expect(prefs.webSecurity ?? true).toBe(true)
      expect(prefs.webviewTag ?? false).toBe(false)
      expect(prefs.allowRunningInsecureContent ?? false).toBe(false)
      expect(prefs.nodeIntegrationInWorker ?? false).toBe(false)
      expect(prefs.nodeIntegrationInSubFrames ?? false).toBe(false)
    }
  } finally {
    await ws.close()
  }
})

test("the page reaches no Node, and no way to Electron's own channels", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const seen = await ws.page.evaluate(() => {
      const kind = (name: string): string => typeof Reflect.get(window, name)
      return {
        require: kind('require'),
        module: kind('module'),
        process: kind('process'),
        ipcRenderer: kind('ipcRenderer'),
        global: kind('global'),
        buffer: kind('Buffer'),
      }
    })
    expect(seen).toEqual({
      require: 'undefined',
      module: 'undefined',
      process: 'undefined',
      ipcRenderer: 'undefined',
      global: 'undefined',
      buffer: 'undefined',
    })
  } finally {
    await ws.close()
  }
})

test("the page's Content-Security-Policy holds its directives", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const policy = await ws.page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? '')
    expect(policy, 'the page carries a policy').not.toBe('')
    const d = directives(policy)
    expect(d.get('default-src')).toEqual(["'self'"])
    // Scripts come from the app alone: no inline script, no eval, no remote host. WebAssembly may
    // compile, for a shared node's copy beside the row editors (docs/plans/shared-node.md, D13).
    expect(d.get('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"])
    expect(d.get('object-src')).toEqual(["'none'"])
    expect(d.get('base-uri')).toEqual(["'none'"])
    expect(d.get('form-action')).toEqual(["'none'"])
    for (const [name, sources] of d) {
      expect(sources, `${name} names no wildcard`).not.toContain('*')
      if (name !== 'style-src') expect(sources, `${name} allows no inline code`).not.toContain("'unsafe-inline'")
      expect(sources, `${name} allows no eval`).not.toContain("'unsafe-eval'")
      expect(
        sources.filter((s) => s.startsWith('http:')),
        `${name} names no http: source`,
      ).toEqual([])
    }
    // A frame holds a video player of two named hosts.
    expect(d.get('frame-src')).toEqual(['https://www.youtube-nocookie.com', 'https://player.vimeo.com'])
    // The sources a connection may be made to: today's, and no new one.
    const extra = (d.get('connect-src') ?? []).filter((s) => !CONNECT_SOURCES.includes(s))
    expect(extra, 'connect-src names a source it did not name when this spec was written').toEqual([])
  } finally {
    await ws.close()
  }
})

test('the app loads from its app.asar, and the binary holds its fuses no weaker than they were', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { exe, appPath } = await ws.app.evaluate(({ app }) => ({ exe: app.getPath('exe'), appPath: app.getAppPath() }))
    expect(appPath.endsWith('app.asar'), `the app loads from ${appPath}`).toBe(true)
    expect(existsSync(exe)).toBe(true)
    const wire = await getCurrentFuseWire(exe)
    const weaker: string[] = []
    const behind: string[] = []
    const gained: string[] = []
    for (const fuse of FUSES) {
      const state = Number(wire[fuse.index])
      expect(state === ENABLE || state === DISABLE, `${fuse.name} has a state (${String(state)})`).toBe(true)
      const on = state === ENABLE
      if (on !== fuse.wanted && on !== fuse.today) weaker.push(`${fuse.name} is ${on ? 'on' : 'off'}`)
      if (on === fuse.wanted && fuse.today !== fuse.wanted) gained.push(fuse.name)
      if (on !== fuse.wanted) behind.push(`${fuse.name}${fuse.why === undefined ? '' : ` (${fuse.why})`}`)
    }
    expect(weaker, 'a fuse is in a state weaker than the one it held on the day this spec was written').toEqual([])
    // A fuse that has reached the state the app wants is recorded as held, so it cannot go back unseen.
    expect(gained, "a fuse is now in the state the app wants: set its `today` to its `wanted` state in this spec's table").toEqual([])
    // What S4's fix has still to turn: printed, so a run says how far it is.
    console.log(`fuses still at today's state: ${behind.join('; ') || 'none'}`)
  } finally {
    await ws.close()
  }
})
