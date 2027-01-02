// Settings › Sharing (docs/plans/shared-node.md, D40): the relay new shared
// nodes go through, this computer's own, else the one the app was started
// with. The rail shows the page only where identity is on (`SettingsPane`).
// A node already shared keeps the relay it started with, which its folder
// records.

import { useEffect, useState } from 'react'
import { useRelaySetting } from '../../hooks/useRelaySetting.js'
import { SETTINGS } from '../../lib/settings-catalog.js'
import { CLAIM } from '../../lib/operator-words.js'
import { Button } from '../buttons/Button.js'
import { TextInput } from '../buttons/TextInput.js'
import { ClaimInstanceDialog } from './ClaimInstanceDialog.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

export function SharingSection() {
  const { relay, error, save } = useRelaySetting()
  const [draft, setDraft] = useState('')
  const [claiming, setClaiming] = useState(false)
  useEffect(() => {
    if (relay !== undefined) setDraft(relay ?? '')
  }, [relay])
  const commit = () => {
    if (relay === undefined) return
    // A refused address stays in the field, under the line that says why.
    void save(draft).then((shown) => {
      if (shown !== null) setDraft(shown)
    })
  }
  return (
    <SettingsPage>
      <SettingsGroup>
        <SettingsRow
          stacked
          label={SETTINGS.relay.label}
          setting={SETTINGS.relay.id}
          description={
            <>
              Changes to your shared nodes go through this server, which can’t read them. A node already shared keeps the relay it started with.
              {error !== null && (
                <span className="share-line share-line--refused" role="alert">
                  {error}
                </span>
              )}
            </>
          }
        >
          <TextInput
            className="share-relay-field"
            aria-label={SETTINGS.relay.label}
            placeholder="Relay address…"
            value={draft}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setDraft(e.target.value)
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit()
            }}
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow label={SETTINGS.claimInstance.label} setting={SETTINGS.claimInstance.id} description={CLAIM.rowHelp}>
          <Button
            onClick={() => {
              setClaiming(true)
            }}
          >
            {CLAIM.button}
          </Button>
        </SettingsRow>
      </SettingsGroup>
      {claiming && (
        <ClaimInstanceDialog
          onClose={() => {
            setClaiming(false)
          }}
        />
      )}
    </SettingsPage>
  )
}
