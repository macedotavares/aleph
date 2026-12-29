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
Things to try, a sixth round. Every step is something that changed since the fifth.
Inside a node shared with people only the text of its rows can change, for everyone: adding, moving and deleting
rows there is the next thing to be built (backlog #2163).
  1. Alice: Share… on "Walks to take", Everyone can view, Done. Then the same on "Notes on fermentation".
     Bob: open Network. It has two lists now, Shared and Public. Choose Public.
     With nobody followed yet, the field is right there: type @alice and follow.
  2. Bob: over each row stand whose it is and when it was released, with New on what he hasn't seen.
     Following (1), at the right, opens the people he follows. Unfollow is there, and on a row's menu.
     Go to the Calendar and back, with the sidebar and with Back: Network opens on Public again.
  3. Bob: double-click the bullet of "Walks to take". It opens as a page, with the properties in the app's own
     table. A property's bullet, and a value's, open pages too. Try the side pane and a new tab.
     Inside, the path reads Network's icon, Alice Moreau, then the node, wherever he opened it from.
     Type in it: nothing happens, and no caret shows.
  4. Bob: put "Walks to take" in the Notebook (Move to… in its row's menu) and open the row.
     It reads as a row of his own, with a small sign of whose it is at the end. Its tags follow the text,
     its properties are the same table, and each row under it opens a page. Its menu has Open on the web.
  5. Alice: make the text of "Walks to take" longer. Release changes… follows its last word. Press it.
     Make her window narrow, here, in Network and on the node's own page: a text keeps the whole width of its row,
     and a title its line, with the words about the node under it.
     Bob: the row takes the change within five minutes, or at once with Check for changes in its menu.
  6. Alice: right-click any node, Copy link. There is one now, and what it says afterwards tells who it opens for.
     Try a node that is only yours, one shared with @bob, one anyone with the link can edit, and a public one.
  7. Alice: Share… on another node, "Anyone with the link can edit", Done. Before anyone has joined, its row
     carries a link sign, and so does the path of any page inside it.
  8. Alice: Network, Shared. Over each row in By me: who can open it, whether readers have the latest, and Share….
     Share a node with @bob alone: no line over it, since the Share window says who has it.
     Bob: accept it, and look at With me. Then Alice stops sharing it: Bob's row says so once.
  With --three, Carla starts with nothing set up. Her Public list asks whom to follow, and a link that can edit,
  pasted there or on an empty row, asks for a name.

Not in this round: sharing and choosing who can open a node with one press (backlog #2182), and copying a public
node with its tags' setup.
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
