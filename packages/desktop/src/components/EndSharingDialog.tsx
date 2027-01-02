// The question before a node's sharing ends, in part or whole (docs/plans/shared-node.md, SN4 step 3;
// docs/plans/network.md, rules 18 to 20): its owner takes someone out, stops sharing it, or deletes it, which stops
// sharing it; someone it is shared with leaves it. The body says who keeps a copy and what Undo brings back
// (`hooks/useEndSharing.ts`).
//
// It stands in the Share window's place (`lib/sharing-dialogs.ts`): a remove goes back to that window either way,
// since the owner may go on there, and Cancel goes back from a stop and a leave, which were asked from it.

import { useEndSharing } from '../hooks/useEndSharing.js'
import { RESET } from '../lib/link-words.js'
import type { EndingAsked } from '../lib/sharing-dialogs.js'
import { Switch } from './buttons/Switch.js'
import { ConfirmDialog } from './ConfirmDialog.js'

export function EndSharingDialog({ asked, onClose, onLeft }: { asked: EndingAsked; onClose: () => void; onLeft: (copy: string | null) => void }) {
  const ending = useEndSharing(asked, onClose, onLeft)
  if (ending === null) return null
  const { words, link, busy } = ending
  return (
    <ConfirmDialog
      title={
        <span className="confirm-title-line" title={words.title}>
          {words.title}
        </span>
      }
      body={
        <>
          {words.body.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {link !== null && (
            <div className="share-inside">
              <p>{link.line}</p>
              <label className="share-inside-offer">
                <span>{RESET.removeSwitch}</span>
                <Switch checked={link.reset} onChange={link.setReset} label={RESET.removeSwitch} disabled={busy} />
              </label>
            </div>
          )}
        </>
      }
      confirmLabel={words.confirm}
      confirmDisabled={busy}
      cancelDisabled={busy}
      destructive={asked.how === 'delete'}
      onConfirm={ending.confirm}
      onCancel={ending.back}
    />
  )
}
