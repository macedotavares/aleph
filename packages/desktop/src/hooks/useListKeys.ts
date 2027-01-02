import { useRef, type KeyboardEvent } from 'react'
import { typesCharacter } from '../lib/keys.js'

/** How long letters typed in a row count as one word. */
const WORD_MS = 700

/** The first row whose label starts with `typed`, looking on from `from` and round; one letter pressed again goes to the next row with it. */
function rowStarting(labels: readonly string[], typed: string, from: number): number {
  const first = typed.charAt(0)
  const again = typed === first.repeat(typed.length)
  const word = again ? first : typed
  const start = again ? from + 1 : Math.max(from, 0)
  for (let i = 0; i < labels.length; i++) {
    const at = (start + i) % labels.length
    if (labels[at]?.toLocaleLowerCase().startsWith(word) === true) return at
  }
  return -1
}

/**
 * The keys of a picker's list that has no search field, as the system's own
 * menus take them: Home and End, Space for the highlighted row, and letters,
 * which go to the row that starts with them. The arrows and Enter are
 * `onListKey`'s, shared with the lists that have a field. A key typed here
 * stays here: the page would start a row with it.
 */
export function useListKeys({
  labels,
  active,
  setActive,
  onListKey,
  onSpace,
}: {
  labels: readonly string[]
  active: number
  setActive: (index: number) => void
  onListKey: (e: KeyboardEvent) => void
  onSpace: () => void
}): (e: KeyboardEvent) => void {
  const typed = useRef({ text: '', at: 0 })
  return (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    e.stopPropagation()
    const word = e.timeStamp - typed.current.at < WORD_MS ? typed.current.text : ''
    if (e.key === ' ' && word === '') {
      e.preventDefault()
      onSpace()
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      setActive(e.key === 'Home' ? 0 : labels.length - 1)
    } else if (e.key === 'Tab') {
      // The list is the one stop here: Tab would walk its rows one by one.
      e.preventDefault()
    } else if (typesCharacter(e)) {
      e.preventDefault()
      typed.current = { text: word + e.key.toLocaleLowerCase(), at: e.timeStamp }
      const at = rowStarting(labels, typed.current.text, active)
      if (at !== -1) setActive(at)
    } else onListKey(e)
  }
}
