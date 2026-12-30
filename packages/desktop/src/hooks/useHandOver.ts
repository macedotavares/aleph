import { useEffect, useRef } from 'react'
import { joinHandOver, type SendWaiting } from '../lib/hand-over.js'

/** An editor that saves after a pause: `send`, the last render's, is asked for what waits before the window goes (`lib/hand-over.ts`). */
export function useHandOver(send: SendWaiting): void {
  const latest = useRef(send)
  latest.current = send
  useEffect(() => joinHandOver(() => latest.current()), [])
}
