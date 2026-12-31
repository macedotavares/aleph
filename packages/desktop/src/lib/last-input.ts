// The person's last press or key (U4 I4, design-system D29 and D86). A toolbar
// reads it as it goes, to tell a click elsewhere, where it fades as a menu
// does, from a key or its own button, where it goes at once. The listeners
// sit on the window's capture phase and are added as this module loads, so
// they run before every other listener and a toolbar's owner never decides
// ahead of them.

let lastPress: Element | null = null

/** The target of the last input when it was a mouse press; null after a key. */
export function lastPressTarget(): Element | null {
  return lastPress
}

if (typeof window !== 'undefined') {
  window.addEventListener(
    'mousedown',
    (e) => {
      lastPress = e.target instanceof Element ? e.target : null
    },
    true,
  )
  window.addEventListener(
    'keydown',
    () => {
      lastPress = null
    },
    true,
  )
}
