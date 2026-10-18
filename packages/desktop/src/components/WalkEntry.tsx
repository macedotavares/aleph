// A walk, shown (TR3, docs/plans/trails.md): the one rendering the day's
// Walks section and Came by share. Closed, a line: "First → Last · 5
// stops", its time, and a mark when it made something. Opened, its steps as
// node rows, live and editable as a References entry's (rule §10), the
// steps the rules dropped dimmed in place between the stops; each row's
// toggle brings a step in or takes it out, for the session. At the foot,
// "Keep as trail" makes the trail, its text selected so you name it by
// typing: on Came by the walk's row becomes the trail's own, and on its day
// the walk leaves for the trail in the day's outline. "Discard" drops the
// walk as a suggestion. Both are one undo step.

import { useRowList } from '../contexts/RowsModelContext.js'
import { RANK } from '../lib/visible-rows.js'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useRememberedState } from '../hooks/useRememberedState.js'
import type { BlockWithPlacement, ShownWalk } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { WALKS_TOPIC } from '../hooks/useWalks.js'
import { listingRow } from '../lib/decoration.js'
import { blockTitleText } from '../lib/render-links.js'
import { stopCount, walkTime } from '../lib/walk-label.js'
import { selectRowText } from '../lib/select-row-text.js'
import { discardWalk, keepWalk } from '../services/trail.js'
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
  /** Its place among the walks shown, for the visible-rows model. */
  index?: number | undefined
  /** Where walks of several days list together, each reads its date. */
  dated?: boolean
  /** Open as it mounts: Came by's one walk. */
  initiallyOpen?: boolean
  /**
   * Kept, the walk's row becomes the trail's (Came by). Off, the walk leaves
   * and the trail is found where it was made: the day's outline.
   */
  keptInPlace?: boolean
  onHoist: OnHoist
}

export function WalkEntry({ walk, index = 0, dated = false, initiallyOpen = false, keptInPlace = true, onHoist }: WalkEntryProps) {
  // Kept or discarded here, it shows so at once. The walk read again says
  // the same, or, after an undo, offers itself again: a walk read again is a
  // new object.
  const [settled, setSettled] = useState<{ walk: ShownWalk; trail: BlockWithPlacement | null } | null>(null)
  const [keptHere, setKeptHere] = useState<{ trailId: string; stops: number } | null>(null)
  const pending = settled !== null && settled.walk === walk ? settled : null
  const kept = walk.kept ?? (keptInPlace ? (pending?.trail ?? null) : null)
  if (kept !== null) {
    // The stops chosen, when kept here; the rules' otherwise.
    const n = keptHere?.trailId === kept.block.id ? keptHere.stops : walk.steps.filter(s => s.stop).length
    const meta = `${stopCount(n)} · ${walkTime(walk.at, dated)}`
    return <KeptWalk row={kept} index={index} meta={meta} select={keptHere?.trailId === kept.block.id} onHoist={onHoist} />
  }
  if (pending !== null) return null
  return (
    <OpenWalk
      walk={walk}
      index={index}
      dated={dated}
      initiallyOpen={initiallyOpen}
      onHoist={onHoist}
      onKept={(trail, stops) => {
        setKeptHere({ trailId: trail.block.id, stops })
        setSettled({ walk, trail })
        // On its day, the trail is a row of the day's outline: named there.
        if (!keptInPlace) selectRowText(trail.block.id, () => document, '.references-section')
      }}
      onDiscarded={() => setSettled({ walk, trail: null })}
    />
  )
}

function OpenWalk({ walk, index, dated, initiallyOpen, onHoist, onKept, onDiscarded }: {
  walk: ShownWalk
  index: number
  dated: boolean
  initiallyOpen: boolean
  onHoist: OnHoist
  onKept: (trail: BlockWithPlacement, stops: number) => void
  onDiscarded: () => void
}) {
  const [open, setOpen] = useRememberedState(`walk:${choiceKey(walk)}`, initiallyOpen)
  // The steps shown, for the visible-rows model: rows of this walk, under no row.
  useRowList([RANK.walks, index], open ? walk.steps.map(s => s.row.placement.id) : [])
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(() => choices.get(choiceKey(walk)) ?? new Map())
  const [busy, setBusy] = useState(false)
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
    if (busy) return
    setBusy(true)
    try {
      const trail = await keepWalk(walk, stops.map(s => s.block))
      choices.delete(choiceKey(walk))
      bump([`children:${trail.placement.parentId ?? 'null'}`, `children:${trail.block.id}`, WALKS_TOPIC])
      onKept(trail, stops.length)
    } catch (err) {
      console.error('[walks] keeping the walk failed:', err)
      setBusy(false)
    }
  }

  const discard = async () => {
    if (busy) return
    setBusy(true)
    try {
      await discardWalk(walk)
      bump([WALKS_TOPIC])
      onDiscarded()
    } catch (err) {
      console.error('[walks] discarding the walk failed:', err)
      setBusy(false)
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
          <button type="button" className="btn" disabled={busy} onClick={() => { void keep() }}>
            Keep as trail
          </button>
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => { void discard() }}>
            Discard
          </button>
        </div>
      </CollapsibleBody>
    </div>
  )
}

/** A kept walk: its trail's own row, the stops under it. Just kept, its text is selected, once. */
function KeptWalk({ row, index, meta, select, onHoist }: { row: BlockWithPlacement; index: number; meta: string; select: boolean; onHoist: OnHoist }) {
  const ref = useRef<HTMLDivElement>(null)
  const selected = useRef<string | null>(null)
  const jump = useJump(onHoist)
  useRowList([RANK.walks, index], [row.placement.id])
  useLayoutEffect(() => {
    if (!select || selected.current === row.block.id) return
    selected.current = row.block.id
    selectRowText(row.block.id, () => ref.current)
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
        disableMorph
        decorationOverrides={listingRow({ editors: true })}
        rowExtrasAppend={<span className="walk-entry-meta walk-entry-meta--kept">{meta}</span>}
      />
    </div>
  )
}
