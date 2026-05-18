import { useCallback } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { openUrl } from '../lib/tauri.js'

const HTTP_RE = /^https?:\/\//i

/** Returns a mouseDown handler that opens an `.auto-link` span's URL in
 * the OS default browser when the user holds Cmd (mac) / Ctrl (others).
 * Plain click without the modifier is ignored so the caret positions
 * normally for editing the URL text.
 *
 * The handler must run on mouseDown (same reason as useLinkClickHoist) so
 * focus + blur transitions don't tear down the span before the click
 * fires. */
export function useAutoLinkClick() {
  return useCallback((e: ReactMouseEvent<HTMLElement>) => {
    if (!e.metaKey && !e.ctrlKey) return
    const span = (e.target as HTMLElement).closest('.auto-link') as HTMLElement | null
    if (!span) return
    const url = (span.textContent ?? '').trim()
    if (!HTTP_RE.test(url)) return
    e.preventDefault()
    e.stopPropagation()
    void openUrl(url)
  }, [])
}
