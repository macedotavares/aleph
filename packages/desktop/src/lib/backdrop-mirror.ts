/**
 * A full-window view's frame, copied into its backdrop (`BackdropMirror`,
 * the Map's and the Graph's). While views cross-fade, the main column is a
 * picture cut at the top bar and at the sidebar's edge (D45), so under the
 * bars the live window shows the backdrop alone. A copy of the view's frame
 * there gives the bars what they frost once the fade is over, from the
 * fade's first frame.
 */

/** Draws `layers` into each canvas `mirror` holds, bottom first, each stretched to the size of the top one. */
export function copyFrame(mirror: HTMLElement, layers: readonly HTMLCanvasElement[]): void {
  const top = layers[layers.length - 1]
  if (top === undefined) return
  for (const canvas of mirror.querySelectorAll('canvas')) {
    if (canvas.width !== top.width) canvas.width = top.width
    if (canvas.height !== top.height) canvas.height = top.height
    canvas.style.width = top.style.width
    canvas.style.height = top.style.height
    const g = canvas.getContext('2d')
    if (g === null) continue
    g.clearRect(0, 0, canvas.width, canvas.height)
    for (const layer of layers) g.drawImage(layer, 0, 0, canvas.width, canvas.height)
  }
}

/** Nothing drawn yet: the backdrop's ground shows, as the view's own does. */
export function clearMirror(mirror: HTMLElement): void {
  for (const canvas of mirror.querySelectorAll('canvas')) {
    canvas.width = 0
    canvas.height = 0
  }
}

/** Whether views are cross-fading (`crossFade`, NavigationContext.tsx). */
export function viewFading(): boolean {
  return document.documentElement.classList.contains('view-fading')
}
