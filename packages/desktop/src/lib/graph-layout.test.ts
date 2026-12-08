import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bandsFor, guessMs, layoutConfig, layoutMap, linksPerPassFor, LINK_MS, nextBudget, stepJobs, takeJobs, type Job, type JobKind, type Passes } from './graph-layout'

describe('layoutMap', () => {
  it('gives a small graph room at a scale of 1', () => {
    const xs = [0, 300, 150]
    const ys = [0, 200, 100]
    const map = layoutMap(xs, ys, [0, 1, 2], 16_384)
    expect(map.scale).toBe(1)
    expect(map.side).toBe(1024)
    expect(map.cx).toBe(150)
    expect(map.cy).toBe(100)
  })

  it('scales a graph wider than the space down into it', () => {
    const map = layoutMap([-20_000, 20_000], [0, 0], [0, 1], 16_384)
    expect(map.side).toBe(16_384)
    expect(map.scale).toBeCloseTo(16_384 / 80_000)
  })

  it('reads only the run\'s nodes', () => {
    const map = layoutMap([0, 10, 1e9], [0, 10, 1e9], [0, 1], 16_384)
    expect(map.cx).toBe(5)
    expect(map.scale).toBe(1)
  })
})

// The run's space holds the world at `scale` of a unit to a world unit:
// every force must move a node the same share of the world at any scale,
// or a graph too wide for the GPU's space lays out otherwise than one that
// fits (EA14d, part 4: unscaled, the repulsion swelled 100,000 nodes to the
// space's walls, linked neighbours apart).
describe('layoutConfig', () => {
  const forces = {
    linkDistance: 70, linkSpring: 1, repulsion: 32, gravity: 0.1, centre: 0,
    friction: 0.85, decay: 300, collision: 1, padding: 3,
  }
  it.each([1, 0.36, 0.06])('moves a node the same share of the world at a scale of %s', s => {
    const c = layoutConfig(forces, s)
    // cosmos.gl's repulsion moves a node alpha × repulsion × count / distance
    // in its space (below): two nodes 140 world units apart.
    const d = 140
    expect(c.simulationRepulsion / (d * s) / s).toBeCloseTo(forces.repulsion / d, 12)
    // The springs pull by a share of the stretch past the rest length.
    expect(c.simulationLinkDistance / s).toBeCloseTo(forces.linkDistance, 12)
    expect(c.simulationCollisionPadding / s).toBeCloseTo(forces.padding, 12)
    expect([c.simulationGravity, c.simulationLinkSpring, c.simulationFriction]).toEqual([forces.gravity, forces.linkSpring, forces.friction])
  })
})

describe('bandsFor', () => {
  it('cuts the pass into bands that each fit the budget', () => {
    expect(bandsFor(115, 6, 1000)).toBe(20)
    expect(bandsFor(5, 6, 1000)).toBe(1)
    expect(bandsFor(0, 6, 1000)).toBe(1)
  })

  it('never cuts finer than a row', () => {
    expect(bandsFor(1e6, 1, 50)).toBe(50)
  })
})

describe('linksPerPassFor', () => {
  it('walks as many links a pass as the budget holds after the pass itself', () => {
    expect(linksPerPassFor(6, 2)).toBe(Math.floor(4 / LINK_MS))
  })

  it('walks a thousand at least, however tight the budget', () => {
    expect(linksPerPassFor(1, 2)).toBe(1024)
  })
})

describe('nextBudget', () => {
  it('grows while frames come on time', () => {
    expect(nextBudget(6, 16.7, 16.7)).toBe(6.25)
  })

  it('shrinks when a frame is late', () => {
    expect(nextBudget(6, 33.4, 16.7)).toBeCloseTo(3.6)
  })

  it('stays within its bounds', () => {
    expect(nextBudget(14, 16.7, 16.7)).toBe(14)
    expect(nextBudget(1, 50, 16.7)).toBe(1)
  })

  it('takes a pause between frames for none', () => {
    expect(nextBudget(6, 400, 16.7)).toBe(6)
  })
})

describe('takeJobs', () => {
  const jobs = (kinds: JobKind[]): Job[] => kinds.map(kind => ({ kind, run: () => {}, moves: true }))
  const ms: Partial<Record<JobKind, number>> = { level: 4, band: 3, update: 0.5, linkIn: 2, linkOut: 2, alpha: 0 }
  const estimate = (j: Job) => ms[j.kind] ?? 1

  it('takes jobs while the budget holds them', () => {
    expect(takeJobs(jobs(['level', 'band', 'band', 'update']), estimate, 6)).toBe(1)
    expect(takeJobs(jobs(['band', 'update', 'linkIn', 'linkOut', 'alpha']), estimate, 6)).toBe(3)
  })

  it('always takes one, whatever it costs', () => {
    expect(takeJobs(jobs(['level']), () => 100, 6)).toBe(1)
  })

  it('takes nothing from an empty queue', () => {
    expect(takeJobs([], estimate, 6)).toBe(0)
  })

  it('takes none past the budget when a frame has taken some', () => {
    expect(takeJobs(jobs(['level']), estimate, 1, false)).toBe(0)
    expect(takeJobs(jobs(['update', 'alpha']), estimate, 1, false)).toBe(2)
  })
})

describe('stepJobs', () => {
  function fakePasses(over: Partial<Passes['config']> = {}, allPairs = false, side = 10, degrees = { linkIn: 3, linkOut: 3 }): { passes: Passes; calls: string[] } {
    const calls: string[] = []
    const force = (name: string) => ({ run: () => calls.push(name) })
    const links = (name: 'linkIn' | 'linkOut') => ({
      linksPerPass: Infinity,
      maxPointDegree: degrees[name],
      get passes() {
        return Math.max(1, Math.ceil(this.maxPointDegree / this.linksPerPass))
      },
      run: () => calls.push(name),
      runPass(r: number) {
        calls.push(this.passes === 1 ? name : `${name} ${r}`)
      },
    })
    const passes: Passes = {
      store: { alpha: 1, alphaTarget: 0, simulationProgress: 0, isSimulationRunning: true, pointsTextureSize: side, linksTextureSize: 4, addAlpha: () => -0.1, getRandomFloat: () => { calls.push('seed'); return 0.5 } },
      config: { simulationGravity: 0.25, simulationCenter: 0, simulationCollision: 0, simulationDecay: 300, ...over },
      points: { swapFbo: () => calls.push('swap'), updatePosition: () => calls.push('update') },
      manyBody: {
        usesAllPairs: allPairs,
        levels: 2,
        nearFieldSlots: 2,
        drawAllPairsForce: () => calls.push('pairs'),
        drawLevels: (from?: number) => calls.push(`level ${String(from)}`),
        drawNearFieldSlots: (from?: number, _to?: number, seed?: number) => calls.push(`slot ${String(from)} ${String(seed)}`),
        drawForces: () => calls.push('forces'),
      },
      gravity: force('gravity'),
      centre: force('centre'),
      linkIn: links('linkIn'),
      linkOut: links('linkOut'),
      collision: { ...force('collision'), create: () => calls.push('create'), initPrograms: () => {} },
      guard: work => work(),
      ensureCollision: () => {},
    }
    return { passes, calls }
  }
  const scissors: Array<[number, number]> = []
  const gl = {
    SCISSOR_TEST: 1,
    enable: () => {},
    disable: () => {},
    scissor: (_x: number, y: number, _w: number, h: number) => scissors.push([y, h]),
  } as unknown as WebGL2RenderingContext

  it('runs the passes in cosmos.gl\'s order, each force moving the places', () => {
    const { passes, calls } = fakePasses()
    let ended = false
    const list = stepJobs(passes, gl, 1, 4096, () => { ended = true })
    expect(list.map(j => j.kind)).toEqual(['gravity', 'level', 'level', 'slot', 'slot', 'band', 'update', 'linkIn', 'linkOut', 'alpha'])
    for (const job of list) job.run()
    expect(calls).toEqual([
      'swap', 'gravity', 'update',
      'swap', 'level 0', 'level 1', 'seed', 'slot 0 0.5', 'slot 1 0.5', 'forces', 'update',
      'swap', 'linkIn', 'update', 'swap', 'linkOut', 'update',
    ])
    expect(ended).toBe(true)
  })

  it('draws the repulsion\'s last pass in bands that cover every row once', () => {
    scissors.length = 0
    const { passes } = fakePasses({}, false, 10)
    const list = stepJobs(passes, gl, 3, 4096, () => {})
    for (const job of list) job.run()
    expect(list.filter(j => j.kind === 'band')).toHaveLength(3)
    expect(scissors).toEqual([[0, 4], [4, 4], [8, 2]])
  })

  it('marks the jobs that leave the places moved', () => {
    const { passes } = fakePasses({ simulationCollision: 1 })
    const list = stepJobs(passes, gl, 2, 4096, () => {})
    expect(list.filter(j => !j.moves).map(j => j.kind)).toEqual(['level', 'level', 'slot', 'slot', 'band', 'band', 'alpha'])
    expect(list.filter(j => j.swaps).map(j => j.kind)).toEqual(['level'])
    expect(list.map(j => j.kind)).toContain('collision')
  })

  it('walks a busy node\'s links a range a job, the places moved once at the end', () => {
    const { passes, calls } = fakePasses({ simulationGravity: 0 }, true, 10, { linkIn: 3, linkOut: 2500 })
    const list = stepJobs(passes, gl, 1, 1000, () => {})
    for (const job of list) job.run()
    expect(calls).toEqual([
      'swap', 'pairs', 'update',
      'swap', 'linkIn', 'update',
      'swap', 'linkOut 0', 'linkOut 1', 'linkOut 2', 'update',
    ])
    const ranges = list.filter(j => j.kind === 'linkOut' || j.kind === 'linkRange')
    expect(ranges.map(j => j.kind)).toEqual(['linkOut', 'linkRange', 'linkRange'])
    expect(ranges.map(j => j.links)).toEqual([1000, 1000, 500])
    // The first swaps the places, the last moves them: a hold between swaps them back.
    expect(ranges.map(j => [j.swaps, j.moves])).toEqual([[true, false], [false, false], [false, true]])
    expect(list.find(j => j.kind === 'linkIn')?.links).toBe(3)
  })

  it('runs a small graph\'s repulsion whole', () => {
    const { passes, calls } = fakePasses({ simulationGravity: 0 }, true)
    const list = stepJobs(passes, gl, 4, 4096, () => {})
    for (const job of list) job.run()
    expect(list.map(j => j.kind)).toEqual(['pairs', 'linkIn', 'linkOut', 'alpha'])
    expect(calls.slice(0, 3)).toEqual(['swap', 'pairs', 'update'])
  })
})

describe('guessMs', () => {
  it('reads EA14d\'s measure at a million', () => {
    expect(guessMs('band', 1e6)).toBe(115)
    expect(guessMs('slot', 1e6)).toBeCloseTo(5.1)
    expect(guessMs('alpha', 1e6)).toBe(0)
  })
})

// The jobs call cosmos.gl's inner parts, pinned at 3.5.1 and patched with
// ranges (patches/@cosmos.gl__graph@3.5.1.patch, your answer of 2026-11-11).
// An update that renames one, or changes the order of a step's passes, or an
// install without the patch, fails here.
describe('cosmos.gl\'s inner parts', () => {
  const require = createRequire(import.meta.url)
  const dist = join(dirname(require.resolve('@cosmos.gl/graph/package.json')), 'dist', 'index.js')
  const source = readFileSync(dist, 'utf8')
  const pkg = JSON.parse(readFileSync(require.resolve('@cosmos.gl/graph/package.json'), 'utf8')) as { version: string }

  it('is the version the jobs were written against', () => {
    expect(pkg.version).toBe('3.5.1')
  })

  it.each([
    'drawLevels(from = 0, to = this.levels)', 'drawNearFieldSlots(from = 0, to = this.nearFieldSlots, seed)',
    'runPass(r)', 'get passes()', 'rangeTarget()',
    'drawForces()', 'drawAllPairsForce()', 'get usesAllPairs()',
    'swapFbo()', 'updatePosition()', 'withExternalDeviceState(e)', 'addAlpha(e)', 'getPointPositionTexture()',
  ])('has %s', name => {
    expect(source).toContain(`  ${name} {`)
  })

  it('repels by one over the distance, which `layoutConfig` scales by the square', () => {
    expect(source).toContain('float addV = alpha * repulsion * centermass.b / sqrt(l);')
    expect(source.split('float addV = alpha * repulsion / sqrt(l);').length - 1).toBe(2)
  })

  it('runs a step\'s passes in the order the jobs do', () => {
    const at = source.indexOf('  runStepPasses(e, t) {')
    expect(at).toBeGreaterThan(-1)
    const body = source.slice(at, source.indexOf('\n  }', at))
    const order = ['this.forceGravity', 'this.forceCenter', 'this.forceManyBody', 'this.forceLinkIncoming', 'this.forceLinkOutgoing', 'this.clusters', 'this.forceCollision', 'this.store.addAlpha']
    const places = order.map(name => body.indexOf(name))
    for (const p of places) expect(p).toBeGreaterThan(-1)
    expect([...places].sort((a, b) => a - b)).toEqual(places)
  })

  it('ends a run below the alpha of 1e-3', () => {
    expect(source).toMatch(/const j = 1e-3,/)
  })

  it('draws the near field\'s seed only when none is given', () => {
    expect(source).toContain('const o = seed ?? t.getRandomFloat(0, 1);')
  })

  it('loads a run\'s data built on another thread, in pieces (EA14d, part 4b)', () => {
    for (const name of ['loadPrepared(p, alpha, bandBytes)', 'clearSimulationResources()', 'exitNone(e)', 'create(prepared)', 'create(e, q)', 'create(q)']) {
      expect(source).toContain(`  ${name} {`)
    }
    // A simulation loaded so builds no drawing.
    expect(source).toContain('if (this.simulationOnly) {')
    // Its random numbers come from the store's `random`, which the layout makes its own (lib/graph-load.ts).
    expect(source).toContain('getRandomFloat(e, t) {\n    return this.random.float(e, t);')
  })

  it('ends each node\'s walk of its links at its own, from the range\'s start', () => {
    expect(source).toContain('for (float i = rangeFrom; i < rangeTo; i += 1.0) {\n      if (i >= linkAmount) break;')
    expect(source).toContain('d = r === 0 ? 0 : r * this.linksPerPass')
    expect(source).toContain('vec4 velocity = rangeFrom > 0.0 ? texelFetch(velocityFromTexture, pointTexel, 0) : vec4(0.0);')
  })
})
