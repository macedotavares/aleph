// The network prototype to try by hand (docs/plans/network.md): an instance on
// this computer and two people's copies of Aleph beside each other, Alice's on
// the left and Bob's on the right, each with a name, a handle and a workspace
// of their own. `--three` opens Carla's as well, who has nothing set up yet:
// their first Share… asks for a name, a handle and the recovery sheet. From
// `packages/desktop`:
//
//   pnpm demo:network
//
// It builds the app first and packages nothing, and no copy touches the
// Aleph the user has open or their workspace. Ctrl+C closes the copies, stops
// the instance and removes the folders it made. `--hidden` keeps the windows
// off the screen, for a check of this script.

import { openNetwork, type Network } from './network-support.js'

const has = (flag: string): boolean => process.argv.includes(flag)
let net: Network | null = null
let stopping = false

async function stop(code: number): Promise<void> {
  if (stopping) return
  stopping = true
  console.log('\nClosing…')
  await net?.stop()
  process.exit(code)
}

/** Playwright's own handlers end the process before the folders are removed: these replace them after each launch. */
function takeSignals(): void {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.removeAllListeners(signal)
    process.on(signal, () => void stop(0))
  }
}

takeSignals()
try {
  net = await openNetwork({ hidden: has('--hidden'), count: has('--three') ? 3 : 2 })
  takeSignals()
  console.log(`Ready.\n${net.people.map((person) => `  ${person.name}  @${person.handle}`).join('\n')}\nCtrl+C closes everything.`)
  await Promise.race(net.people.map((person) => person.app.waitForEvent('close', { timeout: 0 })))
  await stop(0)
} catch (error) {
  console.error(error)
  await stop(1)
}
