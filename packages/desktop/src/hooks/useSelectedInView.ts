import { useEffect, useRef } from 'react'

/**
 * The refs of an autocomplete list's rows (`itemRefs`, by index) and of its
 * Create row (`createRef`, the selection -1), which scroll into view when the
 * selection moves onto them.
 */
export function useSelectedInView(selectedIndex: number) {
  const createRef = useRef<HTMLButtonElement | null>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  useEffect(() => {
    if (selectedIndex === -1) {
      createRef.current?.scrollIntoView({ block: 'nearest' })
    } else {
      itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex])
  return { createRef, itemRefs }
}
