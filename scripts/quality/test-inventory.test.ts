// The test inventory's rules (docs/plans/test-audit.md, step 2), held with small
// made-up files: what counts as a title, a fixed wait, a mock of Electron or of
// Aleph's own code, a channel's kind, a class name the renderer lost, a source
// file only tests import.
import { describe, expect, it } from 'vitest'
import {
  analyseTest,
  areaOf,
  buildInventory,
  calledNames,
  commitDates,
  namespaceImports,
  parseChannels,
  rendererHolds,
  rendererTokens,
  resolveImport,
  selectorClasses,
} from './test-inventory-lib'

describe('areaOf', () => {
  it('sorts a path into the audit’s areas', () => {
    expect(areaOf('packages/org/src/merge.test.ts')).toBe('org')
    expect(areaOf('packages/shared/src/x.test.ts')).toBe('shared')
    expect(areaOf('packages/desktop/electron/main/a.test.ts')).toBe('main')
    expect(areaOf('packages/desktop/test-support/b.test.ts')).toBe('main')
    expect(areaOf('packages/desktop/src/c.test.tsx')).toBe('renderer')
    expect(areaOf('packages/desktop/e2e/d.spec.ts')).toBe('e2e')
    expect(areaOf('scripts/quality/e.test.ts')).toBe('quality')
    expect(areaOf('packages/api/src/f.test.ts')).toBe('other')
  })
})

const UNIT = `
import { describe, it, expect, vi } from 'vitest'
import { a } from './a'
import * as b from '../b.js'
vi.mock('electron', () => ({}))
vi.mock('./a')
vi.mock('lodash')
describe('outer', () => {
  describe(\`inner \${1}\`, () => {
    it('does one thing', () => { setTimeout(() => {}, 5) })
    it.each([1, 2])('each %s', () => {})
    it.skip('skipped', () => {})
  })
  it('walks', () => { walkOps(1) })
  beforeEach(() => { vi.useFakeTimers() })
})
`

describe('analyseTest', () => {
  const f = analyseTest('x.test.ts', UNIT)
  it('joins describe titles to each test title', () => {
    expect(f.titles).toEqual(['outer > inner ${1} > does one thing', 'outer > inner ${1} > each %s', 'outer > inner ${1} > skipped', 'outer > walks'])
  })
  it('sorts mocks into Electron, Aleph’s own and packages', () => {
    expect(f.mocks.map((m) => [m.module, m.kind])).toEqual([
      ['electron', 'electron'],
      ['./a', 'own'],
      ['lodash', 'package'],
    ])
  })
  it('counts fixed waits, walks and fake clocks', () => {
    expect(f.fixedWaits).toBe(1)
    expect(f.walk).toBe(true)
    expect(f.fakeClock).toBe(true)
    expect(f.imports).toEqual(['vitest', './a', '../b.js'])
  })
  it('reads a Playwright spec: waitForTimeout is a wait, test.setTimeout a raised limit, a step is no test', () => {
    const spec = analyseTest(
      'x.spec.ts',
      `test.describe('group', () => {
         test.describe.configure({ mode: 'serial' })
         test.setTimeout(60000)
         test('opens', async ({ page }) => { await page.waitForTimeout(300); await test.step('inner', async () => {}) })
         test.skip(true, 'reason')
       })`,
    )
    expect(spec.titles).toEqual(['group > opens'])
    expect(spec.fixedWaits).toBe(1)
    expect(spec.raisedLimits).toBe(1)
  })
})

describe('resolveImport', () => {
  const known = new Set(['packages/a/src/x.ts', 'packages/a/src/dir/index.ts', 'packages/shared/src/index.ts', 'packages/a/src/view.tsx'])
  it('resolves relative paths, .js endings, folders and the @aleph packages', () => {
    expect(resolveImport('packages/a/src/t.test.ts', './x', known)).toBe('packages/a/src/x.ts')
    expect(resolveImport('packages/a/src/t.test.ts', './x.js', known)).toBe('packages/a/src/x.ts')
    expect(resolveImport('packages/a/src/sub/t.test.ts', '../dir', known)).toBe('packages/a/src/dir/index.ts')
    expect(resolveImport('packages/a/src/t.test.ts', './view', known)).toBe('packages/a/src/view.tsx')
    expect(resolveImport('packages/a/src/t.test.ts', '@aleph/shared', known)).toBe('packages/shared/src/index.ts')
  })
  it('gives null for a package outside the repo and for a missing file', () => {
    expect(resolveImport('packages/a/src/t.test.ts', 'vitest', known)).toBeNull()
    expect(resolveImport('packages/a/src/t.test.ts', './missing', known)).toBeNull()
  })
})

const ACTIVITY = `
export const CHANNELS: Record<string, ChannelUse> = {
  get_block: READ,
  settle_labels: UPKEEP,
  create_block: { target: () => ({}) },
  update_block: on('id'),
}`
const REGISTRY = `
import * as blocks from '../services/blocks.js'
import * as labels from '../services/labels.js'
const h = {
  get_block: (c, x) => blocks.getBlock(c, a(x, 'id')),
  settle_labels: (c) => labels.settle(c),
  create_block: (c, x) => { const y = pick(x); return blocks.createBlock(c, y) },
  update_block: (c) => c.direct(),
}`

describe('parseChannels', () => {
  it('reads each channel’s kind and its first service call', () => {
    expect(parseChannels(ACTIVITY, REGISTRY)).toEqual([
      { name: 'create_block', kind: 'write', service: 'blocks.createBlock', namespace: 'blocks' },
      { name: 'get_block', kind: 'read', service: 'blocks.getBlock', namespace: 'blocks' },
      { name: 'settle_labels', kind: 'upkeep', service: 'labels.settle', namespace: 'labels' },
      { name: 'update_block', kind: 'write', service: 'c.direct', namespace: 'c' },
    ])
  })
  it('reads namespace imports', () => {
    expect([...namespaceImports(REGISTRY)]).toEqual([
      ['blocks', '../services/blocks.js'],
      ['labels', '../services/labels.js'],
    ])
  })
  it('counts a channel as called only where a call passes it first', () => {
    const names = calledNames(`const LIST = new Set(['listed_only']); invoke<T>('called_one', {}); other('called_two')`)
    expect([...names].sort()).toEqual(['called_one', 'called_two'])
  })
})

describe('class selectors', () => {
  it('takes classes from selector-shaped literals and ignores file names and sentences', () => {
    expect(selectorClasses(['.chip-new > .label', 'file.txt', 'a sentence. With a dot', '[class*="row-mark"]', 'div.card:hover', '../a.org'])).toEqual([
      'card',
      'chip-new',
      'label',
      'row-mark',
    ])
  })
  it('reads no file extension alone as a class', () => {
    expect(selectorClasses(['.webp', '.html', '.org', '.PDF', '.row-mark'])).toEqual(['row-mark'])
  })
  it('finds a class still held, held by a built prefix, or gone', () => {
    const held = rendererTokens(['.chip-new { color: red }', 'className={`badge-${kind}`}', 'const x = "plain"'])
    expect(rendererHolds('chip-new', held)).toBe(true)
    expect(rendererHolds('badge-warn', held)).toBe(true)
    expect(rendererHolds('chip-old', held)).toBe(false)
  })
})

describe('commitDates', () => {
  it('takes the newest commit as last and the oldest as first', () => {
    const log = '@@c3\t2026-03-01\nfoo.ts\nbar.ts\n\n@@c2\t2026-02-01\nfoo.ts\n\n@@c1\t2026-01-01\nfoo.ts\n'
    const d = commitDates(log)
    expect(d.get('foo.ts')).toEqual({ first: 'c1 2026-01-01', last: 'c3 2026-03-01' })
    expect(d.get('bar.ts')).toEqual({ first: 'c3 2026-03-01', last: 'c3 2026-03-01' })
  })
})

describe('buildInventory', () => {
  const files = new Map([
    ['packages/org/src/lib.ts', 'export const x = 1'],
    ['packages/org/src/used.ts', 'import { x } from "./lib"; export const y = x'],
    ['packages/org/src/lib.test.ts', "import { x } from './lib'\nit('x', () => { expect(x).toBe(1) })\n"],
    ['packages/desktop/e2e/a.spec.ts', "test('opens', async () => { await page.locator('.gone-class').click(); await invoke('get_block') })"],
    ['packages/desktop/e2e/helper.ts', "import { x } from '../../org/src/lib'"],
  ])
  const inv = buildInventory({
    files,
    rendererFiles: new Map([['packages/desktop/src/a.css', '.here { }']]),
    gitLog: '@@h1\t2026-01-01\npackages/org/src/lib.test.ts\n',
    suppressions: { 'packages/org/src/lib.test.ts': { 'no-console': { count: 2 } } },
    activityChannelsText: ACTIVITY,
    registryText: REGISTRY,
    ipcText: "invoke('get_block')",
  })
  it('counts files by area and carries lint, dates and titles', () => {
    expect(inv.counts.org).toBe(1)
    expect(inv.counts.e2e).toBe(1)
    expect(inv.testFiles['packages/org/src/lib.test.ts']).toMatchObject({
      tests: 1,
      frozenLintTotal: 2,
      firstCommit: 'h1 2026-01-01',
      imports: ['packages/org/src/lib.ts'],
    })
  })
  it('says a source file only tests import is only tests’', () => {
    expect(inv.sourceFiles['packages/org/src/lib.ts']).toEqual({ tests: ['packages/org/src/lib.test.ts'], otherImporters: 1, onlyTests: false })
  })
  it('joins a channel to the specs that name it and to the window’s call', () => {
    const c = inv.channels.find((x) => x.name === 'get_block')
    expect(c).toMatchObject({ specs: ['packages/desktop/e2e/a.spec.ts'], tests: [], calledByIpc: true, service: 'blocks.getBlock' })
    expect(inv.channels.find((x) => x.name === 'create_block')?.calledByIpc).toBe(false)
  })
  it('lists a class the specs look for and the renderer lacks', () => {
    expect(inv.classSelectors).toEqual({ looked: 1, missing: [{ class: 'gone-class', specs: ['packages/desktop/e2e/a.spec.ts'] }] })
  })
})
