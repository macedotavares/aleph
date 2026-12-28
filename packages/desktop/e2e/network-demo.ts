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

const TRY = `
Things to try:
  1. Alice: right-click "Notes on fermentation" in the Notebook, Share…, type @bob and share it.
     Bob: Network, Accept, then Add to outline… under the title.
  2. Type in the node in both windows at once. Then right-click its title, History:
     who changed what, and Restore, which puts it back for both.
  3. Alice: Share…, Everyone else, "Anyone with the link can edit", copy the link.
     Bob: paste it alone on an empty row, and in the middle of a sentence.
  4. Alice: share "Walks to take" with "Everyone can view", and open its page.
     Bob: Network, Following, type @alice and follow.
  5. Alice: remove Bob from a node, or stop sharing it. Then share it with Bob again.
  6. Bob: in Following, Add to outline… on "Walks to take". Alice: change it, and press Release changes.
     Bob's row looks for a release every five minutes, or at once with Check for changes in its menu.
     Then Alice stops sharing it, and Bob's row keeps the text.
  7. Bob: block Alice from a request in Network, then unblock her from the list at the bottom.
  With --three, Carla starts with nothing set up. In Network, Open a link…, a public node's address opens
  it to read, and a link that can edit asks for a name. She can follow @alice too. Or press Share… there.

Not built yet: new rows, moves and deletes inside a node shared with people, and deleting one. Its tags,
properties, checkboxes and icon, and any row with a tag, stay with its owner. A node that is only public
is yours to change as ever.
`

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
  console.log(`Ready.\n${net.people.map((person) => `  ${person.name}  @${person.handle}`).join('\n')}\n${TRY}\nCtrl+C closes everything.`)
  await Promise.race(net.people.map((person) => person.app.waitForEvent('close', { timeout: 0 })))
  await stop(0)
} catch (error) {
  console.error(error)
  await stop(1)
}
