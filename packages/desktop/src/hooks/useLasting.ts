import { useEffect, useState } from 'react'

/** How long a wait must last before a window says so: a new node's line to its relay is up within it. */
const LINE_DELAY_MS = 1000

/** Whether `on` has held for `LINE_DELAY_MS`: a wait that ends within it draws no line. */
export function useLasting(on: boolean): boolean {
  const [lasting, setLasting] = useState(false)
  useEffect(() => {
    if (!on) {
      setLasting(false)
      return
    }
    const timer = window.setTimeout(() => {
      setLasting(true)
    }, LINE_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [on])
  return lasting
}
