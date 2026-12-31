import type { ClaudeDesktop } from '@aleph/shared'
import { now } from '@aleph/shared/clock'
import { claudeDesktopRow } from '../../lib/claude-desktop-row.js'
import { REVEAL_IN_FILES } from '../../lib/platform.js'
import { Button } from '../buttons/Button.js'
import { Icon } from '../Icon.js'
import { SettingsRow } from './SettingsLayout.js'

/**
 * Settings › Connections' row for Claude Desktop (docs/plans/claude-desktop-setup.md):
 * what Claude's settings file holds of this Aleph, as the row's description
 * and the tag beside its label (#2302), with Set up (Update, Set up again) while it writes disabled, Show in Finder
 * for a file Aleph can't read or write, and the trash icon that takes Aleph
 * out. The words and the buttons are `claudeDesktopRow`'s.
 */
export function ClaudeDesktopRow({
  claude,
  mcp,
  writing,
  onSetUp,
  onRemove,
  onShow,
}: {
  claude: ClaudeDesktop
  /** Whether AI apps may connect: off, the entry still in Claude's file reads "Off". */
  mcp: boolean
  writing: boolean
  onSetUp: () => void
  onRemove: () => void
  onShow: () => void
}) {
  const row = claudeDesktopRow(claude, now(), mcp)
  return (
    <SettingsRow label="Claude Desktop" status={row.status} description={row.description} warning={row.warning}>
      {row.show && <Button onClick={onShow}>{REVEAL_IN_FILES}</Button>}
      {row.setUp !== null && (
        <Button disabled={writing} onClick={onSetUp}>
          {row.setUp}
        </Button>
      )}
      {row.remove && (
        <Button
          variant="ghost"
          iconOnly
          disabled={writing}
          aria-label="Remove Aleph from Claude"
          title="Remove Aleph from Claude’s settings"
          onClick={onRemove}
        >
          <Icon name="delete" size={16} />
        </Button>
      )}
    </SettingsRow>
  )
}
