import { useEffect } from 'react'

/**
 * Focus an input inside a `PortaledAutocomplete` once it can take focus.
 *
 * The popup stays `visibility: hidden` until floating-ui has placed it, and
 * a hidden input refuses focus, so `autoFocus` lands nowhere and the
 * keyboard stays wherever it was. This retries per frame until placement
 * lands (half a second at most).
 */
export function useFocusWhenPlaced(
  ref: React.RefObject<HTMLInputElement | null>,
  { select = false }: { select?: boolean } = {},
): void {
  useEffect(() => {
    let frame = 0
    let tries = 0
    const attempt = () => {
      const input = ref.current
      if (!input) return
      input.focus()
      if (select) input.select()
      if (document.activeElement !== input && tries++ < 30) frame = requestAnimationFrame(attempt)
    }
    attempt()
    return () => { cancelAnimationFrame(frame) }
    // Runs once, on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, on open
  }, [])
}
