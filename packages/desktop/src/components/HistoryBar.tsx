import { useRef, useState } from 'react'
import { DAY_NAMES, MONTH_NAMES, type NodeVersion } from '@aleph/shared'
import { useHistory } from '../contexts/HistoryContext.js'
import { ContextMenu } from './ContextMenu.js'

// A node's history (H2, docs/plans/history.md): the bar above a page shown as
// it was, a decoration on the hoisted view (rule §10), as the trail bar is.
// Older and Newer step through the node's versions; the version's date opens
// the list of every one, by day; Restore writes the page back, inside
// itself; Close returns to today. The buttons are the `.btn` primitive.

function dayOf(ms: number): string {
  const d = new Date(ms)
  const today = new Date()
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  const same = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  if (same(d, today)) return 'Today'
  if (same(d, yesterday)) return 'Yesterday'
  const year = d.getFullYear() === today.getFullYear() ? '' : ` ${d.getFullYear()}`
  return `${DAY_NAMES[d.getDay()]}, ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}${year}`
}

const timeOf = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

function whatChanged(v: NodeVersion): string {
  if (v.first) return 'history starts'
  const below = v.changed === 0 ? '' : `${v.changed} ${v.changed === 1 ? 'row' : 'rows'} below`
  if (v.self) return below === '' ? 'this node' : `this node, ${below}`
  return below === '' ? 'rows below' : below
}

const writerOf = (v: NodeVersion) => (v.writer === 'outside' ? 'outside Aleph' : 'Aleph')

export function HistoryBar() {
  const { state, show, restore, close } = useHistory()
  const whenRef = useRef<HTMLButtonElement>(null)
  const [list, setList] = useState<{ x: number; y: number } | null>(null)
  const [busy, setBusy] = useState(false)
  if (state === null) return null
  const { versions, index, opened } = state
  const version = versions[index]
  const run = (fn: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    void fn().finally(() => setBusy(false))
  }

  // The list, newest first, under day headings.
  const days: Array<{ day: string; entries: Array<{ v: NodeVersion; i: number }> }> = []
  versions.forEach((v, i) => {
    const day = dayOf(v.at)
    const last = days[days.length - 1]
    if (last?.day === day) last.entries.push({ v, i })
    else days.push({ day, entries: [{ v, i }] })
  })

  return (
    <nav className="history-bar" aria-label="History">
      <button
        type="button"
        className="btn"
        disabled={busy || index >= versions.length - 1}
        onClick={() => run(() => show(index + 1))}
      >
        Older
      </button>
      {version === undefined ? (
        <span className="history-bar-when">No versions yet</span>
      ) : (
        <button
          ref={whenRef}
          type="button"
          className="history-bar-when"
          title="Every version"
          onClick={() => {
            const r = whenRef.current?.getBoundingClientRect()
            if (r) setList({ x: r.left, y: r.bottom + 4 })
          }}
        >
          <span className="history-bar-date">
            {dayOf(version.at)}, {timeOf(version.at)}
          </span>
          <span className="history-bar-detail">
            {writerOf(version)} · {whatChanged(version)}
          </span>
        </button>
      )}
      <button type="button" className="btn" disabled={busy || index === 0} onClick={() => run(() => show(index - 1))}>
        Newer
      </button>
      <span className="history-bar-spacer" />
      {opened !== null && !opened.exists && <span className="history-bar-note">Not in this version</span>}
      <button
        type="button"
        className="btn"
        disabled={busy || opened === null || !opened.exists}
        title="Make the page as it was here. Rows added since stay."
        onClick={() => run(restore)}
      >
        Restore
      </button>
      <button type="button" className="btn" disabled={busy} onClick={() => run(close)}>
        Close
      </button>
      {list !== null && (
        <ContextMenu x={list.x} y={list.y} onClose={() => setList(null)} anchorRef={whenRef} className="app-menu history-menu">
          <div role="menu">
            {days.map(({ day, entries }) => (
              <div key={day} role="group" aria-label={day}>
                <div className="app-menu-label">{day}</div>
                {entries.map(({ v, i }) => (
                  <button
                    key={v.commit}
                    type="button"
                    role="menuitem"
                    className={`app-menu-item${i === index ? ' is-selected' : ''}`}
                    onClick={() => {
                      setList(null)
                      run(() => show(i))
                    }}
                  >
                    <span className="history-menu-time">{timeOf(v.at)}</span>
                    <span className="history-menu-detail">
                      {writerOf(v)} · {whatChanged(v)}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </ContextMenu>
      )}
    </nav>
  )
}
