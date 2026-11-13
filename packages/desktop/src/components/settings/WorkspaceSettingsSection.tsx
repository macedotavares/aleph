import { useEffect, useRef, useState } from 'react'
import { workspaceName } from '@aleph/shared'
import { useSemanticStatus } from '../../hooks/useSemanticSearch.js'
import { useWorkspaceDevices } from '../../hooks/useWorkspaceDevices.js'
import { deviceLine } from '../../lib/device-line.js'
import { useWorkspaceSettings } from '../../hooks/useWorkspaceSettings.js'
import { getWorkspaceStatus, showEmojiPanel } from '../../lib/ipc.js'
import { RemoveButton } from '../buttons/RemoveButton.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS } from '../../lib/settings-catalog.js'

// Settings › Workspace (docs/plans/workspace-settings.md): the workspace's
// own name and emoji, kept in `.aleph/settings.json` in its folder and
// carried with it. The name stands apart from the folder's, which stays as
// it is, and shows in the switcher, the recent workspaces and the window's
// title. The emoji comes from macOS's character picker.

/** About how long, in words: a minute, minutes, hours. */
function timeLeft(seconds: number): string {
  if (seconds < 90) return 'about a minute left'
  if (seconds < 90 * 60) return `about ${Math.round(seconds / 60)} minutes left`
  return `about ${Math.round(seconds / 3600)} hours left`
}

/**
 * The semantic index, in one line (EA9, docs/plans/ea9-semantic-index-by-change.md,
 * §5): ready, building or checking with how far it has got, stopped, or off.
 * Text alone, changing in place as each pass's status lands.
 */
function SemanticIndexGroup() {
  const status = useSemanticStatus()
  if (status === null) return null
  const n = (x: number) => x.toLocaleString()
  const says =
    status.model === null
      ? 'No model in this build.'
      : status.error !== null
        ? `Stopped: ${status.error}`
        : status.pass?.kind === 'build'
          ? `${n(status.pass.done)} of ${n(status.pass.of)} blocks indexed${status.pass.secondsLeft === null ? '' : `, ${timeLeft(status.pass.secondsLeft)}`}. It works on the efficiency cores, faster while the Mac is on power and you're away.`
          : status.pass?.kind === 'check'
            ? `Checking ${n(status.pass.done)} of ${n(status.pass.of)} blocks.`
            : `${n(status.indexed)} blocks indexed.`
  return (
    <SettingsGroup title="Search by meaning">
      <SettingsRow label="Index" description={says} />
    </SettingsGroup>
  )
}

/**
 * The devices that share the workspace (EA13c, docs/plans/ea13-devices-in-sync.md,
 * What you see, question 7): a row a device, read-only, this computer
 * first. Each row's text changes in place as its device's file does, with
 * no motion.
 */
function DevicesGroup() {
  const read = useWorkspaceDevices()
  if (read === null) return null
  return (
    <SettingsGroup title="Devices" note="The computers and phones that share this workspace through its folder.">
      {read.list.devices.map((d) => (
        <SettingsRow key={d.id} label={d.name} description={deviceLine(d, read.list.thisComputer, read.now)} />
      ))}
    </SettingsGroup>
  )
}

/** The first character a person sees in `text`: an emoji, with its joiners and modifiers. */
function firstGrapheme(text: string): string | null {
  const segment = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)[Symbol.iterator]().next()
  return segment.done ? null : segment.value.segment
}

export function WorkspaceSettingsSection() {
  const { settings, update } = useWorkspaceSettings()
  const [folder, setFolder] = useState('')
  const [draft, setDraft] = useState(settings.name ?? '')
  const emojiInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void getWorkspaceStatus().then((s) => {
      const place = s.dir ?? s.path
      setFolder(place === null ? '' : workspaceName(place))
    })
  }, [])
  useEffect(() => setDraft(settings.name ?? ''), [settings.name])

  const commitName = () => {
    const name = draft.trim()
    if (name === (settings.name ?? '')) return
    void update({ name: name === '' ? null : name })
  }
  return (
    <SettingsPage>
      <SettingsGroup title="Name and emoji">
        {/* One row, the emoji first, as the switcher shows them (your Inbox,
            2026-10-20); its remove button inside its box, as a search
            field holds its clear button (your Inbox, 2026-10-28). */}
        <SettingsRow
          label={SETTINGS.workspaceName.label}
          setting={SETTINGS.workspaceName.id}
          description="The emoji and the name show in the switcher and the recent workspaces, the name in the window's title. Its folder keeps its own."
        >
          <span className="settings-workspace-emoji-box">
            <button
              type="button"
              className={settings.emoji === null ? 'btn settings-workspace-emoji' : 'btn settings-workspace-emoji has-emoji'}
              title="Choose the workspace's emoji"
              onClick={() => {
                // The picker types into whatever has focus: a field of our own.
                emojiInput.current?.focus()
                void showEmojiPanel()
              }}
            >
              {settings.emoji ?? 'Emoji…'}
            </button>
            {settings.emoji !== null && (
              <RemoveButton className="settings-workspace-emoji-remove" onClick={() => void update({ emoji: null })} title="Remove the emoji" />
            )}
          </span>
          <input
            ref={emojiInput}
            className="settings-workspace-emoji-input"
            aria-label="Workspace emoji"
            // The picker's popover is all that shows: no caret beside it.
            data-drawn-caret="none"
            tabIndex={-1}
            value=""
            onChange={(e) => {
              const emoji = firstGrapheme(e.target.value.trim())
              if (emoji !== null) void update({ emoji })
              e.target.blur()
            }}
          />
          <input
            className="input settings-workspace-name"
            aria-label="Workspace name"
            value={draft}
            placeholder={folder}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitName()
              } else if (e.key === 'Escape' && draft !== (settings.name ?? '')) {
                e.preventDefault()
                e.stopPropagation()
                setDraft(settings.name ?? '')
              }
            }}
          />
        </SettingsRow>
      </SettingsGroup>
      <DevicesGroup />
      <SemanticIndexGroup />
    </SettingsPage>
  )
}
