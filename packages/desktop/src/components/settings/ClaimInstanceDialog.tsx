import { useState } from 'react'
import { OPERATOR_CODE } from '@aleph/shared'
import { publishedCalls } from '../../hooks/usePublished.js'
import { CLAIM, operatorFailureLine } from '../../lib/operator-words.js'
import { showToast } from '../../lib/toast.js'
import { ConfirmDialog } from '../ConfirmDialog.js'
import { RefusalLine } from '../InstanceSetup.js'
import { WordsField } from './PassphraseDialog.js'

// Claiming an instance (docs/plans/operator.md): its address, and the code its
// server printed. The code lives in the field alone. Motion: a refusal's line
// fades in, as publishing's do.

export function ClaimInstanceDialog({ onClose }: { onClose: () => void }) {
  const [address, setAddress] = useState('')
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const ready = address.trim() !== '' && typed.trim() !== ''
  const claim = async () => {
    if (busy || !ready) return
    const code = typed.replace(/\s/g, '').toLowerCase()
    if (!OPERATOR_CODE.test(code)) {
      setError(CLAIM.codeRule)
      return
    }
    setBusy(true)
    const claimed = await publishedCalls.claimInstance(address, code)
    setBusy(false)
    if (!claimed.ok) {
      setError(operatorFailureLine(claimed))
      return
    }
    onClose()
    showToast(CLAIM.done(claimed.value.domain))
  }
  return (
    <ConfirmDialog
      wide
      title={CLAIM.title}
      body={
        <>
          <p>{CLAIM.body}</p>
          <div className="identity-fields">
            <WordsField label={CLAIM.address} placeholder={CLAIM.addressHint} value={address} onChange={setAddress} onEnter={() => void claim()} />
            <WordsField label={CLAIM.code} value={typed} onChange={setTyped} onEnter={() => void claim()} autoFocus={false} />
            <RefusalLine text={error} />
          </div>
        </>
      }
      confirmLabel={busy ? CLAIM.claiming : CLAIM.confirm}
      confirmDisabled={busy || !ready}
      focusConfirm={false}
      onConfirm={() => void claim()}
      onCancel={onClose}
    />
  )
}
