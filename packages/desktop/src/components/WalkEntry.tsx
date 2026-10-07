// A walk, shown (TR3, docs/plans/trails.md): the one rendering the day's
// Walks section and Came by share. Closed, a line: "First → Last · 5
// stops", its time, and a mark when it made something. Opened, its steps as
// node rows, live and editable as a References entry's (rule §10), the
// steps the rules dropped dimmed in place between the stops; each row's
// toggle brings a step in or takes it out, for the session. "Keep as trail"
// at the foot makes the trail, and the walk's row becomes the trail's own,
// its text selected so you name it by typing.

import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { BlockWithPlacement, ShownWalk } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { WALKS_TOPIC } from '../hooks/useWalks.js'
import { listingRow } from '../lib/decoration.js'
import { blockTitleText } from '../lib/render-links.js'
import { stopCount, walkTime } from '../lib/walk-label.js'
import { keepWalk } from '../services/trail.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { Icon } from './Icon.js'
import { OutlineItem } from './OutlineItem.js'

type OnHoist = (blockId: string, ancestorIds: string[], fullPath?: string[]) => void

/** The steps brought in or taken out, by walk: they last the session. */
const choices = new Map<string, ReadonlyMap<string, boolean>>()
const choiceKey = (walk: ShownWalk) => `${walk.key}:${walk.end}`

/** A stop opens the node where it lives: a jump, as a link's does. */
function useJump(onHoist: OnHoist) {
  return useCallback((blockId: string) => onHoist(blockId, []), [onHoist])
}

interface WalkEntryProps {
  walk: ShownWalk
  /** Where walks of several days list together, each reads its date. */
  dated?: boolean
  /** Open as it mounts: Came by's one walk. */
  initiallyOpen?: boolean
  onHoist: OnHoist
}

export function WalkEntry({ walk, dated = false, initiallyOpen = false, onHoist }: WalkEntryProps) {
  // Keep's trail shows at once. The walk read again names it, or, after an
  // undo of Keep, doesn't: a walk read again is a new object.
  const [justKept, setJustKept] = useState<{ row: BlockWithPlacement; walk: ShownWalk; stops: number } | null>(null)
  const kept = walk.kept ?? (justKept !== null && justKept.walk === walk ? justKept.row : null)
  if (kept !== null) {
    // The stops chosen, when kept here; the rules' otherwise.
    const n = justKept?.row.block.id === kept.block.id ? justKept.stops : walk.steps.filter(s => s.stop).length
    const meta = `${stopCount(n)} · ${walkTime(walk.at, dated)}`
    return <KeptWalk row={kept} meta={meta} select={justKept?.row.block.id === kept.block.id} onHoist={onHoist} />
  }
  return (
    <OpenWalk
      walk={walk}
      dated={dated}
      initiallyOpen={initiallyOpen}
      onHoist={onHoist}
      onKept={(row, stops) => setJustKept({ row, walk, stops })}
    />
  )
}

function OpenWalk({ walk, dated, initiallyOpen, onHoist, onKept }: Required<Omit<WalkEntryProps, 'walk' | 'onHoist'>> & {
  walk: ShownWalk
  onHoist: OnHoist
  onKept: (row: BlockWithPlacement, stops: number) => void
}) {
  const [open, setOpen] = useState(initiallyOpen)
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(() => choices.get(choiceKey(walk)) ?? new Map())
  const [keeping, setKeeping] = useState(false)
  const { bump } = useDataVersion()
  const jump = useJump(onHoist)

  const inWalk = (s: ShownWalk['steps'][number]) => s.block === walk.end || (chosen.get(s.block) ?? s.stop)
  const stops = walk.steps.filter(inWalk)
  const first = stops[0]
  const last = walk.steps.find(s => s.block === walk.end) ?? stops.at(-1)
  const rows = walk.steps.map(s => s.row)

  const choose = (block: string, into: boolean) => {
    const next = new Map(chosen)
    next.set(block, into)
    choices.set(choiceKey(walk), next)
    setChosen(next)
  }

  const keep = async () => {
    if (keeping) return
    setKeeping(true)
    try {
      const trail = await keepWalk(walk, stops.map(s => s.block))
      choices.delete(choiceKey(walk))
      bump([`children:${trail.placement.parentId ?? 'null'}`, `children:${trail.block.id}`, WALKS_TOPIC])
      onKept(trail, stops.length)
    } catch (err) {
      console.error('[walks] keeping the walk failed:', err)
      setKeeping(false)
    }
  }

  if (first === undefined || last === undefined) return null
  return (
    <div className="walk-entry" data-walk-key={walk.key}>
      <button
        type="button"
        className={open ? 'disclosure-toggle walk-entry-toggle is-expanded' : 'disclosure-toggle walk-entry-toggle'}
        onClick={() => setOpen(o => !o)}
      >
        <Icon name="chevron_right" size={12} className="disclosure-toggle-icon" />
        <span className="walk-entry-ends">
          {blockTitleText(first.row.block)}
          <span className="walk-entry-arrow" aria-hidden="true">→</span>
          {blockTitleText(last.row.block)}
        </span>
        <span className="walk-entry-meta">· {stopCount(stops.length)} · {walkTime(walk.at, dated)}</span>
        {walk.made && (
          <span className="walk-entry-made" title="Made something">
            <Icon name="edit" size={16} />
          </span>
        )}
      </button>
      <CollapsibleBody open={open} className="walk-entry-body">
        {walk.steps.map((s, index) => {
          const into = inWalk(s)
          return (
            <div key={s.block} className={into ? 'walk-step' : 'walk-step is-out'}>
              <OutlineItem
                item={s.row}
                parentBlockId={s.row.placement.parentId ?? ''}
                grandparentBlockId={null}
                siblings={rows}
                selfIndex={index}
                ancestorIds={[]}
                onHoist={(blockId) => jump(blockId)}
                calendarMeta={null}
                disableMorph
                decorationOverrides={listingRow({ editors: true })}
                rowExtrasAppend={s.block === walk.end ? undefined : (
                  <button
                    type="button"
                    className="chip chip--outline row-inline-chip walk-step-toggle"
                    title={into ? 'Take out of the walk' : 'Bring into the walk'}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => choose(s.block, !into)}
                  >
                    <Icon name={into ? 'subtract' : 'add'} size={16} />
                  </button>
                )}
              />
            </div>
          )
        })}
        <div className="walk-entry-foot">
          <button type="button" className="btn" disabled={keeping} onClick={() => { void keep() }}>
            Keep as trail
          </button>
        </div>
      </CollapsibleBody>
    </div>
  )
}

/** A kept walk: its trail's own row, the stops under it. Just kept, its text is selected, once. */
function KeptWalk({ row, meta, select, onHoist }: { row: BlockWithPlacement; meta: string; select: boolean; onHoist: OnHoist }) {
  const ref = useRef<HTMLDivElement>(null)
  const selected = useRef<string | null>(null)
  const jump = useJump(onHoist)
  useLayoutEffect(() => {
    if (!select || selected.current === row.block.id) return
    // The row's editor mounts with the row, or a frame or two after it.
    let frames = 0
    let id = 0
    const attempt = () => {
      const editor = ref.current?.querySelector<HTMLElement>(
        `.outline-item-row[data-row-block-id="${CSS.escape(row.block.id)}"] [contenteditable="true"]`,
      )
      if (!editor) {
        if (++frames < 10) id = requestAnimationFrame(attempt)
        return
      }
      selected.current = row.block.id
      editor.focus()
      const range = document.createRange()
      range.selectNodeContents(editor)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
    id = requestAnimationFrame(attempt)
    return () => cancelAnimationFrame(id)
  }, [select, row.block.id])
  return (
    <div ref={ref} className="walk-entry walk-entry--kept">
      <OutlineItem
        item={row}
        parentBlockId={row.placement.parentId ?? ''}
        grandparentBlockId={null}
        siblings={[row]}
        selfIndex={0}
        ancestorIds={[]}
        onHoist={(blockId) => jump(blockId)}
        calendarMeta={null}
        disableMorph
        decorationOverrides={listingRow({ editors: true })}
        rowExtrasAppend={<span className="walk-entry-meta walk-entry-meta--kept">{meta}</span>}
      />
    </div>
  )
}
