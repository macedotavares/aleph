// The visual bell: a gesture that does nothing on purpose (Tab on a first
// row, Enter or Backspace at the top of the Library, Shift+Tab at the root)
// gives its row a short shake, so the key reads as heard and refused.
//
// A data attribute, so a React re-render that rewrites the row's className
// can't strip it mid-shake. While a shake runs, another press lets it finish
// (a held key shakes once per cycle, never jitters). The look and its
// reduced-motion form are in primitives.css (`[data-bell]`).
// A page's hoisted title is no row, and rings as one (#1356).
export function ringRowBell(from: Element | null | undefined): void {
  const row = from?.closest('.outline-item-row, .hoist-title-wrapper')
  if (!(row instanceof HTMLElement) || row.hasAttribute('data-bell')) return
  row.setAttribute('data-bell', '')
  const done = () => {
    row.removeAttribute('data-bell')
  }
  row.addEventListener('animationend', done, { once: true })
  // An animation that never starts (display: none, a detached row) sends no
  // animationend; don't leave the row unable to ring again.
  window.setTimeout(done, 1000)
}

/** The bell of whatever `ref` holds when it is rung: a surface's refusal, handed to a hook that asks the main process first. */
export const bellOf = (ref: { readonly current: Element | null }) => (): void => {
  ringRowBell(ref.current)
}

/** Whether the row holding `from` is ringing now: a key just pressed there was refused. */
export function isRinging(from: Element): boolean {
  return from.closest('.outline-item-row, .hoist-title-wrapper')?.hasAttribute('data-bell') === true
}
