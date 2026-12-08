import { done, loadGraph, log, params } from './common.js'
import { drawCanvas, drawLod, drawWebGL } from './draw.js'
import { drawCosmos, layoutCosmos } from './cosmos.js'
import { layoutWorker, picture } from './layout.js'
import { open, places } from './open.js'
import { appDraw } from './app-draw.js'
import { appLayout } from './app-layout.js'
import { appGpuLayout } from './app-gpu-layout.js'
import { appTune } from './app-tune.js'
import { appLevels } from './app-levels.js'
import { appLoad } from './app-load.js'

// The app's load thread (src/lib/graph-load-worker.ts), from build.sh's
// bundle of it: the app's module worker has no file of its own here.
const NativeWorker = Worker
globalThis.Worker = class extends NativeWorker {
  constructor(url: string | URL, options?: WorkerOptions) {
    const load = String(url).endsWith('graph-load.worker.ts')
    super(load ? 'out/graph-load-worker.js' : url, load ? {} : options)
  }
} as typeof Worker

type Test = (g: ReturnType<typeof loadGraph>, size: string, layout?: string) => Promise<void>
const tests: Record<string, Test> = {
  'draw-webgl': drawWebGL,
  'draw-canvas': drawCanvas,
  'draw-lod': drawLod,
  'app-draw': appDraw,
  'app-layout': appLayout,
  'app-gpu-layout': appGpuLayout,
  'app-tune': appTune,
  'app-levels': appLevels,
  'app-load': appLoad,
  'draw-cosmos': drawCosmos,
  'layout-cosmos': (g, s) => layoutCosmos(g, s),
  'layout-d3': (g, s) => layoutWorker('d3', g, s),
  'layout-fa2': (g, s) => layoutWorker('fa2', g, s),
  'picture': picture,
  'open': open as Test,
  'places': places as Test,
}

async function main() {
  const size = params['size']!
  const t0 = performance.now()
  const g = loadGraph(size)
  log(`loaded ${g.n} nodes, ${g.m} edges in ${Math.round(performance.now() - t0)} ms`)
  await tests[params['test']!]!(g, size, params['layout'])
}
main().catch((e: unknown) => log(`ERROR ${String((e as { stack?: unknown } | null | undefined)?.stack ?? e)}`)).finally(done)
