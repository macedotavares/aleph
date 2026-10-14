import { useCallback } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { openUrl } from '../lib/ipc.js'
import { normalizeAutoLinkUrl } from '../lib/render-links.js'
import { isModKey } from '../lib/keys.js'

/** Returns a mouseDown handler that opens an `.auto-link` span's URL, or a
 * web link's address (`.web-link`, a link with a label), in the OS default
 * browser when the user holds Cmd (mac) / Ctrl (others).
 * Plain click without the modifier is ignored so the caret positions
 * normally for editing the URL text, or the label.
 *
 * URLs without a scheme (`www.foo.com`, `foo.com/bar`) are normalized to
 * `https://…` before opening — the Rust `open_url` command only accepts
 * http(s).
 *
 * The handler must run on mouseDown (same reason as useLinkClickHoist) so
 * focus + blur transitions don't tear down the span before the click
 * fires. */
export function useAutoLinkClick() {
  return useCallback((e: ReactMouseEvent<HTMLElement>) => {
    if (!isModKey(e)) return
    const span = (e.target as HTMLElement).closest('.auto-link, .web-link') as HTMLElement | null
    if (!span) return
    const raw = (span.dataset['href'] ?? span.textContent ?? '').trim()
    if (!raw) return
    e.preventDefault()
    e.stopPropagation()
    void openUrl(normalizeAutoLinkUrl(raw))
  }, [])
}
