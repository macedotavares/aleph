// A graph scene's colours as the paint code holds them, for the canvas's and
// the GL layer's tests, which set a scene's strokes and fills by hand (test
// audit RA11: the app names each paint as it draws, with `paintId`).

import { NO_PAINT, paintId, type GraphScene } from '../src/lib/graph-scene.js'

/** Colours as the scene holds them: each named in its palette, null as `NO_PAINT`. */
export function paintIds(scene: GraphScene, css: ReadonlyArray<string | null>): Uint16Array {
  return Uint16Array.from(css, (c) => (c === null ? NO_PAINT : paintId(scene, c)))
}
