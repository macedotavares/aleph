import { useEffect, useState } from 'react'
import { acceleratorOf, type CaptureKeyStatus } from '@aleph/shared'
import { ACTION_GROUPS, formatKeys } from '../../lib/actions.js'
import { ACTION_CATALOG, catalogAction } from '../../lib/action-catalog.js'
import {
  bindKeys,
  currentOverrides,
  effectiveKeys,
  keysOf,
  resetKeymap,
  setRecordingKeys,
  useKeymapVersion,
} from '../../lib/keymap.js'
import { captureKeyStatus } from '../../lib/ipc.js'

// Settings › Shortcuts (K2, docs/plans/custom-shortcuts.md): every action
// the palette offers, by group, with its keys. A press on the keys records
// new ones: the next chord with Cmd, Ctrl or Option (or a key like Tab or
// an arrow) is the action's; Backspace leaves it with none; Escape keeps
// what it had. Keys another action had move here, and the line under the
// list says so. Reset puts an action's default back, Reset all every one.
// Settings' own key belongs to the app menu, which takes it first.
// Quick capture's keys work in every app (W2): they need Cmd, Ctrl or
// Option, or are an F key, and its row says when macOS or another app holds
// them.

export function ShortcutsSection() {
  const version = useKeymapVersion()
  const [recordingId, setRecordingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const changed = Object.keys(currentOverrides()).length > 0
  // The global key as the main process holds it, read again after a change:
  // it takes the keymap first, since it takes calls in order.
  const [globalStatus, setGlobalStatus] = useState<CaptureKeyStatus | null>(null)
  useEffect(() => {
    let live = true
    void captureKeyStatus().then((s) => {
      if (live) setGlobalStatus(s)
    })
    return () => {
      live = false
    }
  }, [version])

  useEffect(() => {
    if (recordingId === null) return
    setRecordingKeys(true)
    function onKeyDown(e: KeyboardEvent) {
      e.preventDefault()
      e.stopImmediatePropagation()
      const id = recordingId!
      const bare = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
      if (e.key === 'Escape' && bare) {
        setRecordingId(null)
        return
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && bare) {
        bindKeys(id, null)
        setNotice(null)
        setRecordingId(null)
        return
      }
      const keys = keysOf(e)
      if (keys === null) return
      if (catalogAction(id)?.global === true && acceleratorOf(keys) === null) {
        setNotice(`${catalogAction(id)?.name ?? id} works in every app: its keys need Cmd, Ctrl or Option.`)
        return
      }
      const took = bindKeys(id, keys)
      setNotice(
        took === null
          ? null
          : `${formatKeys(keys)} was ${catalogAction(took)?.name ?? took}'s: it has no keys now.`,
      )
      setRecordingId(null)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      setRecordingKeys(false)
    }
  }, [recordingId])

  return (
    <>
      <div className="settings-pane-section-title">Shortcuts</div>
      {notice !== null && <div className="settings-storage-note shortcut-notice">{notice}</div>}
      {ACTION_GROUPS.map((group) => (
        <div key={group} className="settings-field">
          <div className="settings-field-label">{group}</div>
          {ACTION_CATALOG.filter((a) => a.group === group).map((a) => {
            const keys = effectiveKeys(a.id)
            const own = Object.hasOwn(currentOverrides(), a.id)
            const recording = recordingId === a.id
            const unheld = a.global === true && keys !== undefined && globalStatus !== null && globalStatus.keys === keys && !globalStatus.registered
            return (
              <div key={a.id} className="settings-control-row shortcut-row">
                <span className="shortcut-name">{a.name}</span>
                <span className="shortcut-controls">
                  {own && (
                    <button type="button" className="btn btn--ghost" onClick={() => bindKeys(a.id, undefined)}>
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    className={`btn shortcut-keys${keys === undefined && !recording ? ' is-none' : ''}`}
                    aria-pressed={recording}
                    aria-label={`${a.name} keys`}
                    disabled={a.fixed === true}
                    title={a.fixed === true ? 'Set by the app menu' : 'Record keys'}
                    onClick={() => setRecordingId(recording ? null : a.id)}
                  >
                    {recording ? 'Type the keys' : keys !== undefined ? formatKeys(keys) : 'None'}
                  </button>
                </span>
                {unheld && (
                  <span className="settings-storage-note shortcut-unheld">macOS or another app has these keys: give it others.</span>
                )}
              </div>
            )
          })}
        </div>
      ))}
      {changed && (
        <div className="settings-control-row">
          <span />
          <button type="button" className="btn" onClick={() => { resetKeymap(); setNotice(null) }}>
            Reset all
          </button>
        </div>
      )}
    </>
  )
}
