// The multiplayer spike's demo: the relay and two Aleph Server copies, each on its own scratch workspace holding
// "Trip plan", the shared node. Run with `tsx` from `packages/desktop`, with `E2E_APP` naming the Server build's binary:
//   E2E_APP=<release-server>/mac-arm64/Aleph.app/Contents/MacOS/Aleph node --import tsx e2e/shared-demo.ts
// The windows are visible and side by side. `--hidden` keeps them off the screen (for a check made at night).
// It prints the pids and waits; Ctrl+C (SIGINT) or SIGTERM stops the two copies and the relay by pid and removes
// every temporary folder it made.
import { rmSync } from 'node:fs'
import { launchWith, quitApp, type Workspace } from './workspace.js'
import { startRelay, TRIP, TRIP_TREE, type Relay } from './shared-node-support.js'

const hidden = process.argv.includes('--hidden')
const opened: Workspace[] = []
let relay: Relay | null = null
let stopping = false

/** End a copy's process by its pid when the graceful quit leaves it running. */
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
    // Cmd+Q's way, so the copy writes its files before it goes; the folder is ours to remove either way.
    await Promise.race([quitApp(ws.app).catch(() => undefined), new Promise((done) => setTimeout(done, 15_000))])
    if (pid !== undefined) {
      try {
        process.kill(pid, 'SIGKILL')
      } catch {
        // why: it quit already.
      }
    }
    rmSync(ws.dir, { recursive: true, force: true })
  }
  await relay?.stop()
  console.log('[demo] stopped, every folder removed')
  process.exit(0)
}

/** Playwright adds its own SIGINT handler at every launch, and it ends the process before the folders are removed: ours replaces it. */
function takeSignals(): void {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.removeAllListeners(signal)
    process.on(signal, () => {
      void stop()
    })
  }
}
takeSignals()

try {
  relay = await startRelay()
  console.log(`[demo] relay on ${relay.url}: pid ${relay.pid() ?? '?'}`)
  for (let i = 0; i < 2; i++) {
    const ws = await launchWith(TRIP_TREE, {
      checkChanges: false,
      env: { ALEPH_SHARED_NODE: TRIP, ALEPH_RELAY_URL: relay.url, ALEPH_BACKGROUND: hidden ? '1' : '0' },
    })
    opened.push(ws)
    takeSignals()
    // Left half, then right half of the main display.
    await ws.app.evaluate(
      ({ screen, BrowserWindow }, [index]) => {
        const area = screen.getPrimaryDisplay().workArea
        const half = Math.floor(area.width / 2)
        BrowserWindow.getAllWindows()[0]?.setBounds({ x: area.x + (index ?? 0) * half, y: area.y, width: half, height: area.height })
      },
      [i],
    )
    console.log(`[demo] ${i === 0 ? 'left' : 'right'} window: pid ${pidOf(ws) ?? '?'}, workspace ${ws.dir}`)
  }
  console.log(`[demo] ready: ${opened.length} copies. Ctrl+C stops them and the relay.`)
  await new Promise<never>(() => undefined)
} catch (e) {
  console.error('[demo] failed to start:', e)
  stopping = false
  await stop()
}
