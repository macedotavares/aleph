// Where a passphrase locks this person's key (a computer with no key store),
// nothing they share is live until they type it: Network says so, with the
// button that asks for it. What they write meanwhile goes out once it opens
// (docs/plans/network-1-people.md, step 1a.5). A computer that waits to be
// approved has no identity yet, and the same lock keeps its request unread, so
// the line says that of its request.

import { useState } from 'react'
import type { IdentityView } from '@aleph/shared'
import { useIdentity } from '../hooks/useIdentity.js'
import { UNLOCK } from '../lib/network-words.js'
import { Button } from './buttons/Button.js'
import { PassphraseDialog } from './settings/PassphraseDialog.js'

/** What waits for the passphrase on this computer, in words; null when nothing does. */
function lockedLine(view: IdentityView): string | null {
  if (!view.available) return null
  if (view.status === 'none') return view.requestLocked ? UNLOCK.requestLine : null
  return view.status === 'ready' && view.keyStore === 'passphrase' && view.locked ? UNLOCK.line : null
}

export function UnlockLine() {
  const view = useIdentity()
  const [asking, setAsking] = useState(false)
  const done = (): void => {
    setAsking(false)
  }
  const line = lockedLine(view)
  if (line === null) return null
  return (
    <div className="network-key-line">
      <span className="network-about">{line}</span>
      <Button
        variant="text"
        onClick={() => {
          setAsking(true)
        }}
      >
        {UNLOCK.button}
      </Button>
      {asking && <PassphraseDialog mode="unlock" onUnlocked={done} onCancel={done} />}
    </div>
  )
}
