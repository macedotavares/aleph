import { usePublishedView } from '../../hooks/usePublished.js'
import { INSTANCE } from '../../lib/operator-words.js'
import { InstanceGroups } from './InstanceGroups.js'
import { SettingsEmpty, SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { Button } from '../buttons/Button.js'
import { useOperated } from '../../hooks/useOperated.js'

// Settings › Instance (docs/plans/operator.md): what the operator of an
// instance sets while it runs. The rail shows the page only where this person
// looks after one (`SettingsPane`). Until the instance answers for the first
// time there are no rows, and a line says so. Away later, it keeps its last
// rows under the line that says why, and its controls wait. Motion: none of its
// own, but for the folds and a refusal's line.

function OneInstance({ domain }: { domain: string }) {
  const instance = useOperated(domain)
  const { held, away, busy, read } = instance
  return (
    <SettingsPage lead={held === null ? undefined : INSTANCE.lead(domain)}>
      {(away !== null || held === null) && (
        <SettingsGroup>
          {away === null ? (
            <SettingsEmpty>{INSTANCE.reading(domain)}</SettingsEmpty>
          ) : (
            <SettingsRow label={domain} description={away}>
              <Button disabled={busy} onClick={() => void read()}>
                {INSTANCE.tryAgain}
              </Button>
            </SettingsRow>
          )}
        </SettingsGroup>
      )}
      {held !== null && <InstanceGroups held={held} order={instance.order} disabled={busy || away !== null} />}
    </SettingsPage>
  )
}

export function InstanceSection() {
  const { operates } = usePublishedView()
  if (operates.length > 0) return operates.map((domain) => <OneInstance key={domain} domain={domain} />)
  return (
    <SettingsPage>
      <SettingsGroup>
        <SettingsEmpty>{INSTANCE.none}</SettingsEmpty>
      </SettingsGroup>
    </SettingsPage>
  )
}
