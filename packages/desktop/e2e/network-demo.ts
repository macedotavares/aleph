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
Things to try, a fifth round (what changed since the fourth is marked *):
  1. Bob: hide the sidebar. Alice: right-click "Notes on fermentation" in the Notebook, Share…, type @bob
     and share it. Bob's sidebar button gets a dot, and Alice reads "hasn't accepted yet".
     Bob: Network, Accept.
   * Bob places it by the title's menu, Move to…, or by dragging its row out of With me. There is no button
     for it, and the line that follows says where it landed.
   * Alice: Network, By me. Her node is a row like Bob's, with Share… at its end.
  2. Type in the node in both windows at once. Then right-click its title, History:
     who changed what, and Restore, which puts it back for both.
  3. Alice: share another node, Everyone else, "Anyone with the link can edit", Copy link.
   * Bob: paste it alone on an empty row. The row reads as Alice's node, says what it waits for, and the node
     takes its place. Paste another in the middle of a sentence: it reads as the node's name, and follows a rename.
   * Paste one in Network with no row chosen. "Links you opened" lists it while it waits, with Cancel.
     There is no Open a link… any more.
  4. * Alice: open Share… on "Walks to take" and pick "Everyone can view". Nothing is public until Done,
     and Cancel leaves it as it was. Press Done.
   * Alice: change the node. "Release changes…" stands at the end of its row and beside its title.
     It opens the Share window, which says what would go out.
  5. Bob: Network, Following, type @alice and follow.
   * She is the first thing under the field, before the list of nodes.
   * Leave Following open on Bob's side. Alice: release changes, make another node public, then stop sharing one.
     Bob's list follows within half a minute, or at once when you click his window.
     Under the pointer a node that went says "No longer public" until you move away.
     The button at the top right is View: sort, group by person, one person alone.
  6. Bob: in Following, right-click a node, Move to…. Alice: change it, and press Release changes.
     Bob's row looks for a release every five minutes, or at once with Check for changes in its menu.
     Then Alice stops sharing it, and Bob's row keeps the text.
  7. Alice: remove Bob from a node, or stop sharing it. Then share it with Bob again.
  With --three, Carla starts with nothing set up. In Network she pastes a public node's address, which opens it
  to read, or a link that can edit, which asks for a name. She can follow @alice too. Or press Share… there.

Not built yet: new rows, moves and deletes inside a node shared with people, and deleting one. Its tags,
properties, checkboxes and icon, and any row with a tag, stay with its owner (Miguel's answer 30 changes that,
and the Mac builds it). A node that is only public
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
