// Hover's hit-test at a million: a quadtree built once from the places, then
// one search a pointer move.
import { quadtree } from 'd3-quadtree'
for (const n of [100000, 340000, 1000000]) {
  const xs = new Float32Array(n), ys = new Float32Array(n)
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * Math.sqrt(n) * 18; xs[i] = Math.cos(a) * r; ys[i] = Math.sin(a) * r }
  let t = performance.now()
  const q = quadtree().x(i => xs[i]).y(i => ys[i]).addAll(Array.from({ length: n }, (_, i) => i))
  const build = performance.now() - t
  t = performance.now()
  for (let k = 0; k < 10000; k++) q.find((Math.random() - 0.5) * 2000, (Math.random() - 0.5) * 2000, 30)
  console.log(JSON.stringify({ n, buildMs: Math.round(build), findUs: Math.round((performance.now() - t) / 10000 * 1000 * 10) / 10 }))
}
