import type { ReactNode } from 'react'
import { CollapsibleBody } from '../CollapsibleBody.js'
import { Icon } from '../Icon.js'
import { EmptyState } from '../EmptyState.js'
import type { SettingsStatus, StatusTone } from '../../lib/settings-status.js'

/*
 * The Settings pane's layout (design-system D92). Every section is built
 * from these five, and no section draws a row, a label or a note of its own:
 *
 *   <SettingsPage lead?>
 *     <SettingsGroup title? note? actions?>
 *       <SettingsRow label description? status? stacked?>{control}</SettingsRow>
 *       <SettingsFold open>{rows}</SettingsFold>  (rows a switch above shows)
 *       <SettingsEmpty>…</SettingsEmpty>          (a list with nothing in it)
 *     </SettingsGroup>
 *     <SettingsFold open of="group">{group}</SettingsFold>
 *   </SettingsPage>
 *
 * A row is a line of the form: its label, with what it does under it, on the
 * left; its control on the right, centred on the line. A control too wide
 * for the right (a colour pad) stacks under its label. Which control: a
 * yes-or-no is a `Switch`; two to four choices a `SegmentedControl`; more, a
 * picker; an action a `.btn`; removing the row's own thing an icon button
 * with a tooltip that names it. A row whose thing is in one of several
 * states names it in `status`, a tag beside the label. `settings-layout.test.ts`
 * holds every section to it.
 */

/** A status tag's tone, as the chip (design-system D1) that draws it. */
const STATUS_CHIP: Record<StatusTone, string> = {
  success: 'chip--success',
  attention: 'chip--warning',
  error: 'chip--danger',
  neutral: 'chip--muted',
}

/**
 * A section's page. Its name is the window's title, in the title bar over
 * the page (`SettingsPane`, design-system D98), as System Settings names
 * the pane open.
 */
export function SettingsPage({
  lead,
  children,
}: {
  /** A sentence or two on what the section holds, at the page's top. */
  lead?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="settings-page">
      {lead !== undefined && <p className="settings-page-lead">{lead}</p>}
      {children}
    </div>
  )
}

export function SettingsGroup({
  title,
  note,
  actions,
  children,
}: {
  /** Named when the page has more than one kind of thing. */
  title?: string | undefined
  /** What holds for the whole group, under its rows. */
  note?: ReactNode
  /** Buttons that act on the group as a whole, right-aligned under it. */
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="settings-group" aria-label={title}>
      {title !== undefined && <h3 className="settings-group-title">{title}</h3>}
      <div className="settings-group-rows">{children}</div>
      {note !== undefined && <p className="settings-group-note">{note}</p>}
      {actions !== undefined && <div className="settings-group-actions">{actions}</div>}
    </section>
  )
}

export function SettingsRow({
  label,
  description,
  stacked = false,
  setting,
  standsInFor,
  warning = false,
  status,
  children,
}: {
  /** Left out where the group's title already names the row's one control. */
  label?: ReactNode
  /** Its id in `lib/settings-catalog.ts`: where Cmd+K opens Settings at it. */
  setting?: string | undefined
  /** A setting it stands in for while that one's row is hidden: Cmd+K lands here for it. */
  standsInFor?: string | undefined
  /** Something to fix outside Aleph: on the warning wash, its label in the warning's ink with its icon. */
  warning?: boolean
  /** The state its thing is in, as a tag beside the label (needs a label). */
  status?: SettingsStatus | null | undefined
  /** What the setting does, under its label. */
  description?: ReactNode
  /** The control on a line of its own under the label, full width. */
  stacked?: boolean
  /** The control, or controls, on the right. */
  children?: ReactNode
}) {
  // A row with a control alone has no text column, and its control starts at the column's edge.
  const bare = label === undefined && description === undefined
  const name = (
    <div className="settings-item-label">
      {warning && <Icon name="warning" size={16} filled className="settings-item-warning-icon" />}
      {label}
    </div>
  )
  return (
    <div
      className={`settings-item${stacked ? ' is-stacked' : ''}${warning ? ' is-warning' : ''}${bare ? ' is-bare' : ''}`}
      data-setting={setting}
      data-setting-also={standsInFor}
    >
      {!bare && (
        <div className="settings-item-text">
          {status === undefined || status === null ? (
            name
          ) : (
            <div className="settings-item-heading">
              {name}
              <span className={`chip ${STATUS_CHIP[status.tone]} settings-status`}>{status.label}</span>
            </div>
          )}
          {description !== undefined && <div className="settings-item-description">{description}</div>}
        </div>
      )}
      {children !== undefined && <div className="settings-item-control">{children}</div>}
    </div>
  )
}

/**
 * Rows shown only while a switch above them is on, or a whole group with
 * `of="group"`: a fold that grows in and out (`CollapsibleBody`), its rows
 * ruled above as any two rows are, and the row after it too (Settings ›
 * Sidebar's Recent count, Settings › Places, 2026-11-17).
 */
export function SettingsFold({ open, of = 'rows', children }: { open: boolean; of?: 'rows' | 'group'; children: ReactNode }) {
  return (
    <CollapsibleBody open={open} className={of === 'group' ? 'settings-group-fold' : 'settings-item-fold'}>
      {children}
    </CollapsibleBody>
  )
}

/** A list with nothing in it yet, in place of its rows. */
export function SettingsEmpty({ children }: { children: ReactNode }) {
  return <EmptyState className="settings-empty">{children}</EmptyState>
}
