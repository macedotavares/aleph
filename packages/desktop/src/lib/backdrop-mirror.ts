/**
 * A full-window view's frame, copied into its backdrop (`BackdropMirror`,
 * the Map's and the Graph's). While views cross-fade, the main column is a
 * picture cut at the top bar and at the sidebar's edge (D45), so under the
 * bars the live window shows the backdrop alone. A copy of the view's frame
 * there gives the bars what they frost once the fade is over, from the
 * fade's first frame.
 */

/** Draws `layers` into `mirror`, bottom first, each stretched to the size of the top one. */
export function copyFrame(mirror: HTMLCanvasElement, layers: readonly HTMLCanvasElement[]): void {
  const top = layers[layers.length - 1]
  if (top === undefined) return
  if (mirror.width !== top.width) mirror.width = top.width
  if (mirror.height !== top.height) mirror.height = top.height
  mirror.style.width = top.style.width
  mirror.style.height = top.style.height
  const g = mirror.getContext('2d')
  if (g === null) return
  g.clearRect(0, 0, mirror.width, mirror.height)
  for (const layer of layers) g.drawImage(layer, 0, 0, mirror.width, mirror.height)
}

/** Nothing drawn yet: the backdrop's ground shows, as the view's own does. */
export function clearMirror(mirror: HTMLCanvasElement): void {
  mirror.width = 0
  mirror.height = 0
}

/** Whether views are cross-fading (`crossFade`, NavigationContext.tsx). */
export function viewFading(): boolean {
  return document.documentElement.classList.contains('view-fading')
}
