// A neighbourhood's settle off the window's thread (`graph-settle-worker.ts`):
// a tick a frame, as d3-force's own timer ran today's layout, each tick's
// places posted back. A newer ask ends the one under way.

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
  const next = () => {
    if (seq !== current) return
    const more = run.tick()
    const x = run.x.slice()
    const y = run.y.slice()
    ;(self as unknown as Worker).postMessage({ seq, x, y, done: !more }, [x.buffer, y.buffer])
    if (more) setTimeout(next, FRAME_MS)
  }
  next()
}
