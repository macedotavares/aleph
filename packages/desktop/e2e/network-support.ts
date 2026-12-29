// The network prototype's people (docs/plans/network.md): one instance on
// this computer, which gives handles and runs the relay, and a copy of the
// app for each person, with their identity made, their sheet checked, their
// name set and their handle claimed. `network-demo.ts` opens them for a
// person to use; the `network-*.spec.ts` files click through the flows,
// and `pnpm check:network` runs them.
//
// The copies run from `packages/desktop/out`, which `electron-vite build`
// makes in seconds, so nothing is packaged. Every name and row is invented.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright'
import { drawer, heading } from '../test-support/org-headings.js'
import { startScratchInstance, type ScratchInstance } from '../test-support/scratch-instance.js'
import { writeWorkspaceText } from './workspace.js'

const DESKTOP = resolve(import.meta.dirname, '..')
const PASSPHRASE = 'correct horse staple'

export const FERMENT = '7c000000-0000-4000-8000-000000000001'
export const KIMCHI = '7c000000-0000-4000-8000-000000000002'
const id = (n: number): string => `7c000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const HOME = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}`

/** A node with every kind of row a public page draws. */
const WALKS = [
  heading(3, 'Walks to take  :outdoors:', id(16), ':ICON: 🥾\n:from: the old station\n:when: <2027-04-10 Sat>\n:kilometres: 14\n:dogs: true\n'),
  heading(4, 'The river path to the mill', id(17)),
  heading(5, 'DONE Look up the ferry times', id(18)),
  heading(5, 'TODO Borrow a map of the valley', id(19)),
  heading(5, `Take a jar of [[id:${KIMCHI}][Kimchi]] for lunch`, id(26)),
  heading(4, 'The ridge, from [[https://example.org/ridge][the car park at the top]]  :steep:', id(20)),
  heading(5, 'Go *left* at the third gate', id(24)),
  heading(4, 'There is no bad weather, only the wrong coat', id(25), ':KIND: quote\n'),
].join('')

/** The properties of her nodes, one of each type. */
const PROPERTIES = [
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005'),
  heading(3, 'from', id(41), ':TYPE: free\n'),
  heading(3, 'when', id(42), ':TYPE: date\n:MULTI: false\n'),
  heading(3, 'kilometres', id(43), ':TYPE: number\n:MULTI: false\n'),
  heading(3, 'dogs', id(44), ':TYPE: boolean\n:MULTI: false\n'),
].join('')

const ALICE = `${HOME}${heading(3, 'Notes on fermentation', FERMENT)}${heading(4, 'Salt: two parts in a hundred, by weight', id(11))}${heading(
  4,
  'Kimchi',
  KIMCHI,
)}${heading(5, 'Napa cabbage, cut in quarters', id(12))}${heading(5, 'Five days on the counter', id(13))}${heading(4, 'Sourdough', id(14))}${heading(
  5,
  'Feed the starter the night before',
  id(15),
)}${WALKS}${PROPERTIES}`

const BOB = `${HOME}${heading(3, 'Garden jobs', id(21))}${heading(4, 'Prune the fig', id(22))}${heading(3, 'Recipes to try', id(23))}`

const CARLA = `${HOME}${heading(3, 'Reading list', id(31))}${heading(4, 'Borrowed Weather', id(32))}`

export interface Person {
  name: string
  handle: string
  app: ElectronApplication
  pid: number | undefined
  page: Page
  /** The workspace, and the folder it and the app's data are in. */
  dir: string
  root: string
  /** What the app printed. */
  lines: string[]
}

const PEOPLE: Array<{ name: string; handle: string; org: string; fresh?: boolean }> = [
  { name: 'Alice Moreau', handle: 'alice', org: ALICE },
  { name: 'Bob Tan', handle: 'bob', org: BOB },
  // Nothing of theirs is set up, so their first Share… goes through every step.
  { name: 'Carla Reis', handle: 'carla', org: CARLA, fresh: true },
]

/** Runs in a copy's main process: `shell.openExternal` records the address and opens nothing. */
function keepOffTheBrowser({ shell }: typeof import('electron')): void {
  const opened: string[] = []
  ;(globalThis as { __opened?: string[] }).__opened = opened
  shell.openExternal = (url: string): Promise<void> => {
    opened.push(url)
    return Promise.resolve()
  }
}

/** The web addresses a hidden copy was asked to open, in order. */
export const openedBy = (person: Person): Promise<string[]> => person.app.evaluate(() => [...((globalThis as { __opened?: string[] }).__opened ?? [])])

async function open(person: (typeof PEOPLE)[number], instance: ScratchInstance, hidden: boolean, scale: number): Promise<Person> {
  // The workspace is named after its person, as the sidebar shows it, and the app's own data stands beside it.
  const root = mkdtempSync(join(tmpdir(), `aleph-${person.handle}-`))
  const dir = join(root, person.name.split(' ')[0] ?? person.handle)
  const data = join(root, 'userdata')
  mkdirSync(dir)
  mkdirSync(data, { recursive: true })
  writeWorkspaceText(dir, person.org)
  writeFileSync(join(data, 'config.json'), JSON.stringify({ workspaceDir: dir }), 'utf8')
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    ALEPH_BACKGROUND: hidden ? '1' : '0',
    ALEPH_UPDATES: '0',
    ALEPH_IDENTITY: '1',
    // A Mac's own key store, a mock one here, asks someone new for nothing but their name.
    ...(person.fresh === true && process.platform === 'darwin' ? {} : { ALEPH_KEY_STORE: 'passphrase' }),
    ALEPH_INSTANCE: instance.domain,
    ALEPH_RELAY_URL: `ws://${instance.domain}/v1/relay`,
    ALEPH_CLAUDE_DESKTOP_DIR: join(dir, 'no-claude-desktop'),
  }
  delete env['ELECTRON_RUN_AS_NODE']
  const app = await electron.launch({
    executablePath: String(createRequire(import.meta.url)('electron')),
    args: [
      DESKTOP,
      `--user-data-dir=${data}`,
      ...(scale === 1 ? [] : [`--force-device-scale-factor=${String(scale)}`]),
      ...(process.platform === 'linux' ? ['--no-sandbox'] : ['--use-mock-keychain']),
    ],
    env,
  })
  // A hidden copy has nobody to look at a browser, so a web address it opens never reaches the person's own:
  // the main process keeps it in `__opened` for a spec to read, as main's `workspace.ts` answers every launch.
  if (hidden) await app.evaluate(keepOffTheBrowser)
  // Read now: once the app has quit, as Ctrl+C makes it, Playwright no longer answers for its process.
  const child = app.process()
  const lines: string[] = []
  for (const stream of [child.stdout, child.stderr]) stream?.on('data', (text: Buffer) => lines.push(text.toString().trim()))
  const page = await app.firstWindow()
  page.on('console', (message) => {
    if (message.type() === 'error') lines.push(`window: ${message.text()}`)
  })
  page.on('pageerror', (error) => lines.push(`window: ${error.message}`))
  await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
  if (person.fresh === true) return { name: person.name, handle: person.handle, app, pid: child.pid, page, dir, root, lines }
  const made = await page.evaluate(
    async ({ passphrase, name, handle, domain }) => {
      const { aleph } = window
      const created = await aleph.identityCreate(passphrase)
      if (!created.ok) return `identity: ${created.reason}`
      const challenge = await aleph.identityChallenge()
      if (!challenge.ok) return `challenge: ${challenge.reason}`
      const checked = await aleph.identityConfirmSheet(challenge.ask.map((n) => created.words[n - 1] ?? ''))
      if (!checked.ok) return `sheet: ${checked.reason}`
      const named = await aleph.sharingSetName(name)
      if (!named.ok) return `name: ${named.reason}`
      const claimed = await aleph.publishedClaim(domain, handle)
      return claimed.ok ? null : `handle: ${claimed.reason}`
    },
    { passphrase: PASSPHRASE, name: person.name, handle: person.handle, domain: instance.domain },
  )
  if (made !== null) throw new Error(`${person.name} could not be set up (${made}):\n${lines.join('\n')}`)
  return { name: person.name, handle: person.handle, app, pid: child.pid, page, dir, root, lines }
}

export interface Network {
  instance: ScratchInstance
  people: Person[]
  stop: () => Promise<void>
}

/** The instance and the first `count` people, side by side when they show; `scale` draws them larger, for a film. */
export async function openNetwork({ hidden, count = 2, scale = 1 }: { hidden: boolean; count?: number; scale?: number }): Promise<Network> {
  const instance = await startScratchInstance({ registration: 'open', relay: true })
  const people: Person[] = []
  const stop = async (): Promise<void> => {
    for (const person of people) {
      await Promise.race([person.app.close().catch(() => undefined), new Promise((done) => setTimeout(done, 8000))])
      try {
        if (person.pid !== undefined) process.kill(person.pid, 'SIGKILL')
      } catch {
        // why: it quit already.
      }
      rmSync(person.root, { recursive: true, force: true })
    }
    await instance.stop()
  }
  try {
    people.push(...(await Promise.all(PEOPLE.slice(0, count).map((person) => open(person, instance, hidden, scale)))))
  } catch (error) {
    await stop()
    throw error
  }
  for (const [at, person] of people.entries()) {
    await person.app.evaluate(
      ({ screen, BrowserWindow }, { at, of }) => {
        const area = screen.getPrimaryDisplay().workArea
        const width = Math.floor(area.width / of)
        BrowserWindow.getAllWindows()[0]?.setBounds({ x: area.x + at * width, y: area.y, width, height: area.height })
      },
      { at, of: people.length },
    )
  }
  return { instance, people, stop }
}
