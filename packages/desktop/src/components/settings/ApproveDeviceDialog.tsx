import { useState } from 'react'
import { APPROVAL_WORD_COUNT, type IdentityResult, type IncomingRequest } from '@aleph/shared'
import { identityCalls } from '../../hooks/useIdentity.js'
import { failureLine, triesLine, typedWords } from '../../lib/identity-words.js'
import { ConfirmDialog } from '../ConfirmDialog.js'
import { IdentityError, WordsField } from './PassphraseDialog.js'

// Approving a computer that asks to join (docs/plans/n1-identity.md, D16 and
// 4.4): the person types the four words the new computer shows. A wrong set
// costs one of five tries, and the error line says how many are left; the
// last wrong one ends the request, and the new computer asks again with new
// words. The words live in the field alone.

/** The error line of a refused approval. */
function refusalLine(result: Exclude<IdentityResult, { ok: true }>): string {
  if (result.reason === 'wrong-words') {
    const left = result.triesLeft ?? 0
    return left > 0 ? `Those aren’t the words on that computer. ${triesLine(left)}.` : 'This request ran out. Ask again from the other computer.'
  }
  return failureLine(result.reason)
}

export function ApproveDeviceDialog({ request, onClose }: { request: IncomingRequest; onClose: () => void }) {
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const words = typedWords(typed)
  const ready = words.length === APPROVAL_WORD_COUNT
  const send = async () => {
    if (busy || !ready) return
    setBusy(true)
    const result = await identityCalls.approve(
      request.device,
      words.map((word) => word.toLowerCase()),
    )
    setBusy(false)
    if (result.ok) onClose()
    else setError(refusalLine(result))
  }
  return (
    <ConfirmDialog
      title={`Approve ${request.name}?`}
      body={
        <>
          <p>{`Type the four words shown on ${request.name}. Once approved, it can publish and share as you.`}</p>
          <div className="identity-fields">
            <WordsField label="Words on the other computer" value={typed} onChange={setTyped} onEnter={() => void send()} />
          </div>
          <IdentityError text={error} />
        </>
      }
      confirmLabel="Approve"
      confirmDisabled={busy || !ready}
      focusConfirm={false}
      onConfirm={() => void send()}
      onCancel={onClose}
    />
  )
}
