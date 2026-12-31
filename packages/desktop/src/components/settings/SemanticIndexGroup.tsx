import { useSemanticStatus } from '../../hooks/useSemanticSearch.js'
import { meaningLine } from '../../lib/meaning-status.js'
import { ProgressBar } from '../ProgressBar.js'
import { SettingsGroup, SettingsRow } from './SettingsLayout.js'

/**
 * Settings › About's group for the semantic index, in one line (EA9, docs/plans/ea9-semantic-index-by-change.md,
 * §5): up to date, getting ready or checking with how far it has got,
 * stopped, or not in this build (`lib/meaning-status.ts`). The text changes
 * in place as each pass's status lands. While a build or a check runs, the
 * bar stands under it from the first report (EA15d, §4.4; design-system
 * D145): it fades in over `base`, steps at once with each report, and goes
 * with the pass.
 */
export function SemanticIndexGroup() {
  const status = useSemanticStatus()
  if (status === null) return null
  const line = meaningLine(status)
  const pass = status.model !== null && status.error === null ? status.pass : undefined
  return (
    <SettingsGroup title="Search by meaning">
      <SettingsRow
        label="Index"
        description={
          pass === undefined ? (
            line
          ) : (
            <>
              {line}
              <ProgressBar done={pass.done} total={pass.of} label={line} className="settings-item-progress" />
            </>
          )
        }
      />
    </SettingsGroup>
  )
}
