// What of the window the map's chrome covers (docs/plans/map-section.md): the
// titlebar's frosted band at the top, the sidebar at the left when it shows,
// and the side pane at the right when it's open. A camera that fits places
// keeps them in the part of the map left free.

/** The frosted band's height and the gap below it, as `--chrome-band` and its margin draw them. */
const BAND = 88

export function chromeInsets(): { top: number; left: number; right: number; bottom: number } {
  const sidebar = document.querySelector('.sidebar')
  const pane = document.querySelector('.side-pane')
  const left = sidebar === null ? 0 : Math.max(0, sidebar.getBoundingClientRect().right)
  const right = pane === null ? 0 : Math.max(0, window.innerWidth - pane.getBoundingClientRect().left)
  return { top: BAND, left, right, bottom: 0 }
}
