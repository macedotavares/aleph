// Where a passphrase locks this person's key (a computer with no key store),
// nothing they share is live until they type it: Network says so, with the
// button that asks for it. What they write meanwhile goes out once it opens
// (docs/plans/network-1-people.md, step 1a.5).

import { useState } from 'react'
import { useIdentity } from '../hooks/useIdentity.js'
import { UNLOCK } from '../lib/network-words.js'
import { Button } from './buttons/Button.js'
import { PassphraseDialog } from './settings/PassphraseDialog.js'

export function UnlockLine() {
  const view = useIdentity()
  const [asking, setAsking] = useState(false)
  const done = (): void => {
    setAsking(false)
  }
  if (!view.available || view.status !== 'ready' || view.keyStore !== 'passphrase' || !view.locked) return null
  return (
    <div className="network-key-line">
      <span className="network-about">{UNLOCK.line}</span>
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
