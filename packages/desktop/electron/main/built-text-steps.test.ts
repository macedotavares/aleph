// A tag's rows built by steps in a session (docs/plans/built-text.md, D9,
// stage 3): once your writes have paused a second, a step at a time, each
// step's text reaching the files in the next save; a quit runs steps for part
// of its hold, and the next open settles what is left.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { contentToPlainText, present } from '@aleph/shared'
import { writeFolderText } from './org-sync/test-support.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { workspaceIndexDir, workspaceKey } from './workspace-index.js'
import { createGit } from './history/git.js'
import { HISTORY_REPO } from './history/workspace-history.js'
import { asWindow, sendChangeSet } from './ipc/graph-changed.js'
import { firstFormulaChild } from './services/field-formula.js'
import { updateBlock } from './services/block-edits.js'
import { setTagTextBy } from './services/tag-text.js'
import { buildsOwed } from './services/built-settle.js'
import type { Ctx } from './services/context.js'
import { ADA, giveFormula, KICKOFF, MEETING, MEETING_FORMULA, ORG, OTHER, person } from '../../test-support/built-text-workspace.js'
import { holderLabels } from '../../test-support/org-text.js'
import { GIT } from '../../test-support/session-waits.js'

// One window, whose change sets a case reads: the blocks each names.
const heard = vi.hoisted(() => ({ blocks: [] as string[] }))
vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: () => [
      {
        webContents: {
          send: (_channel: string, body: { blocks?: Array<string | { id: string }> }) => {
            for (const block of body.blocks ?? []) heard.blocks.push(typeof block === 'string' ? block : block.id)
          },
        },
      },
    ],
  },
}))

let root: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-built-text-steps-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  writeFolderText(join(root, 'workspace'), ORG)
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 16, 9, 0, 5))
})

afterEach(() => {
  session?.close()
  session = null
  vi.useRealTimers()
  rmSync(root, { recursive: true, force: true })
})

const folder = () => join(root, 'workspace')

function start(): WorkspaceSession {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, undefined, undefined, GIT)
  s.open({ path: join(folder(), 'home.org'), dir: folder(), status: 'ready' })
  session = s
  return s
}

const ctxOf = (s: WorkspaceSession): Ctx => present(s.getCtx())
const textOf = (s: WorkspaceSession, row: string) =>
  contentToPlainText(ctxOf(s).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(row) as string)
/** Every org file of the folder, read: a tagged row files itself in the Library. */
const files = () =>
  readdirSync(folder(), { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.org'))
    .map((path) => readFileSync(join(folder(), path), 'utf8'))
    .join('\n')
/** The heading the files give the row, its tags aligned as the writer aligns them. */
const headingIn = (text: string, row: string) => new RegExp(`^\\*+ (.*?)\\s+:meeting:\\n:PROPERTIES:\\n:ID: ${row}$`, 'mu').exec(text)?.[1]
/**
 * A write from a window: your gesture, which the steps wait a second past,
 * and its change set sent as the call ends (`./ipc/index.ts`), whose drain
 * arms the steps. The fake clock holds the microtask that would send it.
 */
function fromWindow(fn: () => void): void {
  asWindow(1, fn)
  sendChangeSet()
}
function editFormula(s: WorkspaceSession, formula: string): void {
  fromWindow(() => {
    updateBlock(ctxOf(s), firstFormulaChild(ctxOf(s).db, MEETING) ?? '', formula, null)
  })
}

const git = () => createGit(GIT, join(root, 'app', 'workspaces', workspaceKey(folder()), HISTORY_REPO))
const historyOf = (s: WorkspaceSession) => present(ctxOf(s).history)
const commits = () =>
  git()
    .runSync(['log', '--format=%H', 'main'])
    .split('\n')
    .filter((c) => c !== '')
/** The folder's org files in a version, read. */
function versionText(commit: string): string {
  const g = git()
  const paths = g
    .runSync(['ls-tree', '-r', '--name-only', commit])
    .split('\n')
    .filter((path) => path.endsWith('.org'))
  return paths.map((path) => g.runSync(['cat-file', 'blob', `${commit}:${path}`])).join('\n')
}
/** Each version holding the tag's formula with a row's heading not built from it. */
const halfBuilt = () =>
  commits().filter((commit) => {
    const text = versionText(commit)
    return text.includes('& THIS') && !/^(Meet|Call): /u.test(headingIn(text, KICKOFF) ?? '')
  })

describe('a tag’s rows built by steps in a session (D9)', () => {
  it('builds once your writes have paused a second, and the save writes the headings', async () => {
    const s = start()
    // The open's quiet stretch: the load's log settled, nothing to change yet.
    await vi.advanceTimersByTimeAsync(5_000)
    expect(buildsOwed(ctxOf(s).db)).toBe(false)
    fromWindow(() => {
      giveFormula(ctxOf(s), '="Meet: " & THIS')
    })
    await vi.advanceTimersByTimeAsync(500)
    // A second write, half a second on: the steps wait a second past it.
    editFormula(s, '="Call: " & THIS')
    await vi.advanceTimersByTimeAsync(800)
    expect(textOf(s, KICKOFF)).toBe('Kickoff')
    await vi.advanceTimersByTimeAsync(400)
    expect(textOf(s, KICKOFF)).toBe('Call: Kickoff')
    expect(textOf(s, OTHER)).toBe('Call: Review')
    expect(buildsOwed(ctxOf(s).db)).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(headingIn(files(), KICKOFF)).toBe('Call: Kickoff')
    expect(files()).toContain(':TEXT: Kickoff\n')
    // Every row the tag builds, the last a step built too.
    expect(headingIn(files(), OTHER)).toBe('Call: Review')
    expect(files()).toContain(':TEXT: Review\n')
    // And the idle check finds every file as a full render writes it: the
    // placement lines on Home follow the text built.
    await vi.advanceTimersByTimeAsync(70_000)
    expect(existsSync(join(workspaceIndexDir(join(root, 'app'), folder()), 'org-write-divergence.log'))).toBe(false)
    expect(files()).toContain(`[[id:${KICKOFF}][Call: Kickoff]]`)
  })

  it('builds at the quit what is left, before its save', async () => {
    const s = start()
    await vi.advanceTimersByTimeAsync(5_000)
    fromWindow(() => {
      giveFormula(ctxOf(s), '="Meet: " & THIS')
    })
    await vi.advanceTimersByTimeAsync(10)
    await s.quit(2_000)
    session = null
    expect(headingIn(files(), KICKOFF)).toBe('Meet: Kickoff')
  })

  it('settles at the next open what a close left logged', async () => {
    const s = start()
    await vi.advanceTimersByTimeAsync(5_000)
    fromWindow(() => {
      giveFormula(ctxOf(s), '="Meet: " & THIS')
    })
    await vi.advanceTimersByTimeAsync(10)
    s.close()
    session = null
    expect(headingIn(files(), KICKOFF)).toBe('Kickoff')
    const again = start()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(textOf(again, KICKOFF)).toBe('Meet: Kickoff')
    expect(headingIn(files(), KICKOFF)).toBe('Meet: Kickoff')
  })

  it('takes no version of History holding a formula whose rows are still to build', { timeout: 30_000 }, async () => {
    const s = start()
    await vi.advanceTimersByTimeAsync(5_000)
    await historyOf(s).settled()
    const before = commits().length
    // A row left as the formula is given cuts a version: the formula's save
    // lands first, with the rows still to build, and the cut waits for theirs.
    fromWindow(() => {
      giveFormula(ctxOf(s), '="Meet: " & THIS')
    })
    present(ctxOf(s).cutVersion)()
    await vi.advanceTimersByTimeAsync(1_100)
    await historyOf(s).settled()
    expect(commits()).toHaveLength(before)
    await vi.advanceTimersByTimeAsync(1_000)
    await historyOf(s).settled()
    expect(commits()).toHaveLength(before + 1)
    expect(halfBuilt()).toEqual([])
    // And opening History builds the rows first, a step a turn.
    editFormula(s, '="Call: " & THIS')
    const opened = present(ctxOf(s).settleVersion)()
    await vi.advanceTimersByTimeAsync(10)
    await opened
    expect(textOf(s, KICKOFF)).toBe('Call: Kickoff')
    expect(headingIn(versionText(present(commits()[0])), KICKOFF)).toBe('Call: Kickoff')
    expect(halfBuilt()).toEqual([])
  })

  // D9, case 2: a person a built row names is renamed. The row is built by
  // the steps once the writes pause, and the save that writes its new
  // heading writes the label of the person with it: no save writes the
  // heading with the old name beside the new label, or the other way round.
  it('builds a renamed person’s built holders once the writes pause, each save writing the heading and the label together', { timeout: 30_000 }, async () => {
    const s = start()
    await vi.advanceTimersByTimeAsync(5_000)
    fromWindow(() => {
      giveFormula(ctxOf(s), MEETING_FORMULA)
      person(ctxOf(s), KICKOFF, ADA, 'Ada Brook')
    })
    await vi.advanceTimersByTimeAsync(5_000)
    expect(headingIn(files(), KICKOFF)).toBe('Kickoff — Ada Brook')
    expect(holderLabels(files(), 'people', ADA)).toEqual(['Ada Brook'])
    heard.blocks = []
    fromWindow(() => {
      updateBlock(ctxOf(s), ADA, 'Ada Lane', null)
    })
    // The drain leaves the meeting row: typing a name rewrites no heading at each key.
    expect(textOf(s, KICKOFF)).toBe('Kickoff — Ada Brook')
    const seen = new Set<string>()
    for (let t = 0; t < 4_000; t += 10) {
      await vi.advanceTimersByTimeAsync(10)
      const text = files()
      seen.add(`${String(headingIn(text, KICKOFF))} | ${holderLabels(text, 'people', ADA).join(', ')}`)
    }
    expect([...seen]).toEqual(['Kickoff — Ada Brook | Ada Brook', 'Kickoff — Ada Lane | Ada Lane'])
    expect(textOf(s, KICKOFF)).toBe('Kickoff — Ada Lane')
    expect(heard.blocks).toContain(KICKOFF)
    expect(buildsOwed(ctxOf(s).db)).toBe(false)
  })
})

// Every save here goes through the thread pool (`ALEPH_SAVE_POOL_BYTES=0`),
// as a save over 1 MiB does and every save of the packaged app's specs does:
// the save lands some turns after it starts, and the steps' writes in those
// turns are the next save's.
describe('a tag’s rows built by steps while a save flies (D9)', () => {
  let pool: string | undefined
  beforeEach(() => {
    pool = process.env['ALEPH_SAVE_POOL_BYTES']
    process.env['ALEPH_SAVE_POOL_BYTES'] = '0'
  })
  afterEach(() => {
    if (pool === undefined) delete process.env['ALEPH_SAVE_POOL_BYTES']
    else process.env['ALEPH_SAVE_POOL_BYTES'] = pool
  })
  /** Real time for the pool, fake time moving a little with each look. */
  const landed = (check: () => void) => vi.waitFor(check, { interval: 5, timeout: 4_000 })

  it('writes every row Text · Formula and its typed formula build, the steps landing while the formula’s save flies (stage 4)', async () => {
    // The tag as a window finds it before Text · Formula: no key, no row built.
    writeFolderText(folder(), ORG.replace(new RegExp(`(:ID: ${MEETING}\\n:CREATED: [^\\n]*\\n):TEXT_BY: formula\\n`, 'u'), '$1'))
    const s = start()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(ctxOf(s).db.prepare('SELECT COUNT(*) FROM tag_text_formulas WHERE tag_id = ?').pluck().get(MEETING)).toBe(0)
    fromWindow(() => {
      setTagTextBy(ctxOf(s), MEETING, 'formula')
    })
    vi.advanceTimersByTime(300)
    // The formula typed a key at a time, as the editor saves it.
    for (const typed of ['="', '="Meet: "', '="Meet: " & ', '="Meet: " & THIS']) {
      editFormula(s, typed)
      vi.advanceTimersByTime(300)
    }
    // A second past the last key the save starts, and flies; the steps build in the same turn.
    vi.advanceTimersByTime(700)
    expect(textOf(s, KICKOFF)).toBe('Meet: Kickoff')
    expect(textOf(s, OTHER)).toBe('Meet: Review')
    await landed(() => {
      expect(headingIn(files(), KICKOFF)).toBe('Meet: Kickoff')
      expect(headingIn(files(), OTHER)).toBe('Meet: Review')
    })
    expect(files()).toContain(':TEXT: Review\n')
  })
})
