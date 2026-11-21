// A rename's catch-up, a holder a step, beside an edit made outside Aleph (EA15b part 2e, F10).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { writeFolderText } from './org-sync/test-support.js'
import { updateBlock } from './services/blocks.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
// A holder a step, so a catch-up of a few dozen holders takes many steps.
vi.mock('./org-sync/org-writer.js', async importOriginal => {
  const real = await importOriginal<typeof import('./org-sync/org-writer.js')>()
  return {
    ...real,
    OrgWriter: class extends real.OrgWriter {
      constructor(db: ConstructorParameters<typeof real.OrgWriter>[0], whole?: string | null, base?: (path: string) => string | null, held?: number) {
        super(db, whole, base, held, { costs: { ...real.STEP_COSTS, maxHolders: 1 } })
      }
    },
  }
})

const GIT = fileURLToPath(new URL('../../node_modules/dugite/git/bin/git', import.meta.url))
const NODE = 'cb000000-0000-4000-a000-000000000001'
const FIELD = 'cb000000-0000-4000-a000-000000000002'
const OTHER = 'cb000000-0000-4000-a000-000000000004'
const page = (m: number, n: number) => `cb000000-0000-4000-a${String(m).padStart(3, '0')}-${String(n).padStart(12, '0')}`
const drawer = (id: string, created: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${created}\n${extra}:END:\n`
const AT = '[2026-01-05 Mon 09:00]'
const MONTHS = 6
const PER = 12
const FILES = Array.from({ length: MONTHS }, (_, m) => `library/2026-0${m + 1}.org`)

/** The node on Home, a row beside it, and `months` months of Library pages, `per` a month, each naming the node. */
function source(months = MONTHS, per = PER): string {
  const value = `:fase: [[id:${NODE}][Phase 1]]\n`
  let text = `* Root\n${drawer(ROOT_BLOCK_ID, AT)}** Home\n${drawer(HOME_BLOCK_ID, AT)}`
  text += `*** Phase 1\n${drawer(NODE, '[2025-12-01 Mon 09:00]')}*** Another row\n${drawer(OTHER, AT)}`
  text += `** Library\n${drawer(LIBRARY_BLOCK_ID, AT)}`
  for (let m = 1; m <= months; m++) for (let n = 0; n < per; n++) text += `*** Page ${m}.${n}\n${drawer(page(m, n), `[2026-0${m}-${String(n + 1).padStart(2, '0')} Thu 10:00]`, value)}`
  return text + `** Properties\n${drawer(PROPERTIES_BLOCK_ID, AT)}*** fase\n${drawer(FIELD, AT, ':TYPE: free\n')}`
}

let root: string
let session: WorkspaceSession | null = null
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-labels-steps-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  writeFolderText(join(root, 'workspace'), source())
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
})
afterEach(() => {
  session?.close()
  session = null
  vi.useRealTimers()
  rmSync(root, { recursive: true, force: true })
})
const folder = () => join(root, 'workspace')
const app = () => join(root, 'app')
function start(): WorkspaceSession {
  const s = createWorkspaceSession(app(), 'build-1', undefined, undefined, undefined, GIT)
  s.open({ path: join(folder(), 'home.org'), dir: folder(), status: 'ready' })
  session = s
  return s
}
async function settle(s: WorkspaceSession): Promise<void> {
  await vi.advanceTimersByTimeAsync(70_000)
  updateBlock(s.getCtx()!, OTHER, 'Another row, typed', null)
  await vi.advanceTimersByTimeAsync(1_500)
}
const read = (path: string) => readFileSync(join(folder(), path), 'utf8')
const labelsIn = (text: string) => [...text.matchAll(new RegExp(`^:fase: \\[\\[id:${NODE}\\]\\[([^\\]]*)\\]\\]$`, 'gmu'))].map(m => m[1]!)
/** How many holders the folder's files show with the new name. */
const written = () => FILES.reduce((n, path) => n + labelsIn(read(path)).filter(l => l === 'Phase 1 — Local').length, 0)
const behind = (s: WorkspaceSession) => s.getCtx()!.db.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get() as number
const divergence = () => existsSync(join(workspaceIndexDir(app(), folder()), 'org-write-divergence.log'))

describe("a rename's catch-up and an edit made outside Aleph (EA15b part 2e, F10)", () => {
  it("a step's save leaves an edit made outside Aleph moments before it in the file", async () => {
    const s = start()
    await settle(s)
    updateBlock(s.getCtx()!, NODE, 'Phase 1 — Local', null)
    await vi.advanceTimersByTimeAsync(1_000)
    // Three steps or so in: January is written a holder a step.
    await vi.advanceTimersByTimeAsync(70)
    expect(written()).toBeGreaterThan(0)
    expect(written()).toBeLessThan(12)
    const january = join(folder(), 'library/2026-01.org')
    writeFileSync(january, readFileSync(january, 'utf8').replace('* Page 1.9\n', '* Page 1.9, edited in Emacs\n'))
    // Under the watch's 300 ms: the next steps come first.
    await vi.advanceTimersByTimeAsync(60)
    expect(read('library/2026-01.org')).toContain('* Page 1.9, edited in Emacs\n')
    const db = s.getCtx()!.db
    expect(db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(page(1, 9))).toBe('Page 1.9, edited in Emacs')
    await vi.advanceTimersByTimeAsync(8_000)
    expect(written()).toBe(72)
    expect(behind(s)).toBe(0)
    expect(read('library/2026-01.org')).toContain('* Page 1.9, edited in Emacs\n')
    expect(new Set(db.prepare('SELECT value FROM block_property_values WHERE ref_block_id = ?').pluck().all(NODE))).toEqual(new Set(['']))
    expect(db.prepare("SELECT COUNT(*) FROM blocks WHERE content LIKE '%(conflict%'").pluck().get()).toBe(0)
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })
})
