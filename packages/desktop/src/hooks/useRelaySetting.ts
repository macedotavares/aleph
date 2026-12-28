// The relay new shared nodes go through, for Settings › Sharing
// (docs/plans/shared-node.md, D40): this computer's own, else the one the app
// was started with.

import { useEffect, useState } from 'react'
import { isRelayUrl } from '@aleph/shared'
import { shareIpc } from '../lib/shared-ipc.js'
import { BAD_RELAY_LINE } from '../lib/sharing-words.js'
import { windowSharedNodes } from '../services/shared-nodes.js'

export function useRelaySetting() {
  // undefined while it is read; null with none.
  const [relay, setRelay] = useState<string | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const read = () => {
      void shareIpc.profile().then((profile) => {
        if (live) setRelay(profile.relay)
      })
    }
    read()
    // A relay set in another window: the main process sends a new state, and the profile is read again.
    const stop = windowSharedNodes().subscribe(read)
    return () => {
      live = false
      stop()
    }
  }, [])

  /**
   * Keeps `value` as the relay, '' to go back to the app's own, and answers
   * what the field shows after: the relay in use, or null to leave what was
   * typed, under the line that says why.
   */
  const save = async (value: string): Promise<string | null> => {
    const url = value.trim()
    if (url === (relay ?? '')) {
      setError(null)
      return url
    }
    const kept = url === '' || isRelayUrl(url) ? await shareIpc.setRelay(url) : { ok: false }
    if (!kept.ok) {
      setError(BAD_RELAY_LINE)
      return null
    }
    setError(null)
    const now = (await shareIpc.profile()).relay
    setRelay(now)
    return now ?? ''
  }

  return { relay, error, save }
}
