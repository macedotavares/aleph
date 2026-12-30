import { useCallback, useRef, useState } from 'react'
import { enterTakesTag } from '../lib/trigger-query.js'
import { useTagMatches } from './useTagMatches.js'
import { useHeldPick, type PickKey } from './useHeldPick.js'

/**
 * The hoisted title's `#` menu (docs/plans/split-outliner.md, seam 2): the
 * query typed after the `#`, where it starts, the matches and the one
 * highlighted, and the menu's keys (`menuKey`), which take a key the menu
 * handles and say so.
 */
export function useTitleTagMenu() {
  // # tag autocomplete state — non-null while the user is typing a query.
  const [tagQuery, setTagQuery] = useState<string | null>(null)
  const [tagWordStart, setTagWordStart] = useState(true)
  const tagAnchorRef = useRef<number>(-1)
  // As a row's menu: no pick after a `#` inside a word with nothing typed.
  const { tagResults, tagsBehind, enterTag, selectedTagIndex, setSelectedTagIndex } = useTagMatches(tagQuery, tagWordStart)
  const acts = useRef<{ apply: (tag: string) => Promise<void>; create: () => void } | null>(null)

  const closeTag = useCallback(() => {
    setTagQuery(null)
    tagAnchorRef.current = -1
  }, [])

  const listKey = (e: PickKey | React.KeyboardEvent): unknown => {
    if (e.key === 'ArrowDown') setSelectedTagIndex((i) => Math.min(i + 1, tagResults.length - 1))
    else if (e.key === 'ArrowUp') setSelectedTagIndex((i) => Math.max(i - 1, -1))
    else if (acts.current !== null) return enterTag(acts.current.apply, acts.current.create)
    return undefined
  }
  const hold = useHeldPick({ query: tagQuery, behind: tagsBehind, onKey: listKey })

  // The menu's keys, ahead of the title's own: true when the menu took the key.
  const menuKey = (e: React.KeyboardEvent<HTMLDivElement>, apply: (tag: string) => Promise<void>, create: () => void): boolean => {
    // Tag autocomplete navigation takes priority over default key handling.
    if (tagQuery !== null) {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeTag()
        return true
      }
      acts.current = { apply, create }
      if (hold(e)) return true
      // Nothing typed and nothing highlighted: the title's own Enter, as a row's (`enterTakesTag`).
      const arrow = e.key === 'ArrowDown' || e.key === 'ArrowUp'
      if (arrow || (e.key === 'Enter' && enterTakesTag(tagQuery, selectedTagIndex))) {
        e.preventDefault()
        listKey(e)
        return true
      }
    }
    return false
  }

  return {
    tagQuery,
    setTagQuery,
    setTagWordStart,
    tagAnchorRef,
    tagResults,
    selectedTagIndex,
    closeTag,
    menuKey,
  }
}
