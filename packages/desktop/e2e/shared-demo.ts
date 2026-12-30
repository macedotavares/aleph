// The shared node's demo (docs/plans/shared-node.md, step 10): the relay and two copies of a Server build, each on a
// scratch workspace of its own with an identity made, its sheet checked and a handle taken. Ana's holds "Trip plan", which nobody
// shares yet; Bea's holds a node of her own. The author's steps start from here: Ana shares, Bea joins.
// Run from `packages/desktop`, with `E2E_APP` naming the build's binary:
//   env -u ELECTRON_RUN_AS_NODE E2E_APP=<scratch>/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node --import tsx e2e/shared-demo.ts
// The windows are visible, Ana's on the left half of the main display and Bea's on the right. `--hidden` keeps them
// off the screen (for a check of the script itself). The windows use the Mac's clipboard, since a person copies the
// invitation link in one and pastes it in the other. It prints the pids and waits; Ctrl+C (SIGINT), SIGTERM or SIGHUP
// stops the two copies and the relay by pid and removes every temporary folder it made.
import { rmSync } from 'node:fs'
import { launchWith, quitApp, type Workspace } from './workspace.js'
import { ANA_TREE, BEA_TREE, makeIdentity, sharingEnv, startRelay, takeHandle, type Relay } from './shared-node-support.js'

const hidden = process.argv.includes('--hidden')
const opened: Workspace[] = []
let relay: Relay | null = null
let stopping = false

/** A copy's process id, or undefined once it has gone. */
const pidOf = (ws: Workspace): number | undefined => {
  try {
    return ws.app.process().pid
  } catch {
    return undefined
  }
}

async function stop(): Promise<void> {
  if (stopping) return
  stopping = true
  console.log('[demo] stopping')
  for (const ws of opened) {
    const pid = pidOf(ws)
    // Cmd+Q's way, so the copy writes its files before it goes; the folder is the demo's to remove either way.
    await Promise.race([quitApp(ws.app).catch(() => undefined), new Promise((done) => setTimeout(done, 15_000))])
    if (pid !== undefined) {
      try {
        process.kill(pid, 'SIGKILL')
      } catch {
        // why: it quit already.
      }
    }
    // The workspace's folder holds the copy's app data too (`launchWith`).
    rmSync(ws.dir, { recursive: true, force: true })
  }
  await relay?.stop()
  console.log('[demo] stopped, every folder removed')
  process.exit(0)
}

/** Playwright adds its own signal handlers at every launch, and they end the process before the folders are removed: the demo's replace them. */
function takeSignals(): void {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.removeAllListeners(signal)
    process.on(signal, () => {
      void stop()
    })
  }
}
takeSignals()

const PEOPLE = [
  { who: 'Ana', tree: ANA_TREE, side: 'left' },
  { who: 'Bea', tree: BEA_TREE, side: 'right' },
] as const

try {
  relay = await startRelay()
  console.log(`[demo] relay on ${relay.url}: pid ${relay.pid() ?? '?'}, its data in ${relay.dir}`)
  for (const [index, person] of PEOPLE.entries()) {
    const ws = await launchWith(person.tree, { checkChanges: false, env: { ...sharingEnv(relay), ALEPH_BACKGROUND: hidden ? '1' : '0' } })
    opened.push(ws)
    takeSignals()
    await ws.app.evaluate(({ screen, BrowserWindow }, at) => {
      const area = screen.getPrimaryDisplay().workArea
      const half = Math.floor(area.width / 2)
      BrowserWindow.getAllWindows()[0]?.setBounds({ x: area.x + at * half, y: area.y, width: half, height: area.height })
    }, index)
    await makeIdentity(ws.page, 'system')
    await takeHandle(ws.page, relay, person.who.toLowerCase())
    console.log(`[demo] ${person.who}'s window, on the ${person.side}: pid ${pidOf(ws) ?? '?'}, workspace ${ws.dir}`)
  }
  console.log('[demo] ready: two copies with their identities made. Ctrl+C stops them and the relay.')
  await new Promise<never>(() => undefined)
} catch (e) {
  console.error('[demo] failed to start:', e)
  stopping = false
  await stop()
}
