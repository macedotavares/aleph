import { useEffect, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { tokenMs } from '../../lib/css-tokens.js'

/** The setter a whole layout reports its progress through: a percent, or null once it ends. */
export type SetLayingOut = Dispatch<SetStateAction<number | null>>

/**
 * The badge's " · Laying out N%" (EA14d, part 4). The layout reports a
 * percent at each step, about a hundred and ninety commits for the grown
 * budget workspace's first layout: the badge holds the percent itself, so
 * a step draws the badge alone and leaves the Graph's view and its card as
 * they are (backlog #1629). `setterRef` takes the badge's setter for the
 * layout to call. Once the layout ends, the last percent fades out over
 * `quick` (motion rule 4).
 */
export function LayingOutBadge({ setterRef }: { setterRef: MutableRefObject<SetLayingOut | null> }) {
  const [layingOut, setLayingOut] = useState<number | null>(null)
  const [shown, setShown] = useState<{ percent: number; leaving: boolean } | null>(null)
  useEffect(() => {
    setterRef.current = setLayingOut
    return () => {
      if (setterRef.current === setLayingOut) setterRef.current = null
    }
  }, [setterRef])
  useEffect(() => {
    if (layingOut !== null) {
      setShown({ percent: layingOut, leaving: false })
      return
    }
    setShown((was) => (was === null ? null : { ...was, leaving: true }))
    const timer = window.setTimeout(() => {
      setShown(null)
    }, tokenMs('--motion-quick'))
    return () => {
      window.clearTimeout(timer)
    }
  }, [layingOut])
  if (shown === null) return null
  return <span className={`graph-stats-laying-out${shown.leaving ? ' is-leaving' : ''}`}> · Laying out {shown.percent}%</span>
}
