// A neighbourhood's settle off the window's thread (`graph-settle-worker.ts`):
// a tick a frame, as d3-force's own timer ran today's layout, each tick's
// places posted back; a finish of the whole graph's layout as fast as its
// ticks run. A newer ask ends the one under way.

import { settle, type SettleInput } from './graph-settle.js'

interface Ask {
  seq: number
  input: SettleInput
}

const FRAME_MS = 1000 / 60
let current = 0

self.onmessage = (event: MessageEvent<Ask>) => {
  const { seq, input } = event.data
  current = seq
  const run = settle(input)
  // A finish ticks as fast as it can, its places posted once a frame's time.
  const paced = !input.fast && (input.collideOnly ?? 0) === 0
  const next = () => {
    if (seq !== current) return
    let more = run.tick()
    if (!paced) {
      const until = performance.now() + FRAME_MS
      while (more && performance.now() < until) more = run.tick()
    }
    const x = run.x.slice()
    const y = run.y.slice()
    ;(self as unknown as Worker).postMessage({ seq, x, y, done: !more, progress: run.progress() }, [x.buffer, y.buffer])
    if (more) setTimeout(next, paced ? FRAME_MS : 0)
  }
  next()
}
