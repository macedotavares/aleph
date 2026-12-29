import { useLayoutEffect } from 'react'
import { parseInviteLink, parsePageAddress } from '@aleph/shared'
import { openJoin } from '../lib/sharing-dialogs.js'

/** A node's link pasted while Network shows and no field or row has the caret opens as a click on it does. */
export function usePasteLinkHere(): void {
  // Before the page's own paste, which an effect of its list hears: a link that opens is no text for the list.
  useLayoutEffect(() => {
    const paste = (e: ClipboardEvent): void => {
      const { activeElement: at } = document
      if (at instanceof HTMLElement && at.closest('input, textarea, [contenteditable="true"], [role="alertdialog"]') !== null) return
      const text = e.clipboardData?.getData('text/plain').trim() ?? ''
      if (parseInviteLink(text) === null && parsePageAddress(text) === null) return
      e.preventDefault()
      e.stopImmediatePropagation()
      openJoin(text)
    }
    window.addEventListener('paste', paste, true)
    return () => {
      window.removeEventListener('paste', paste, true)
    }
  }, [])
}
