// A row's tags after its text's last word, each wrapping on its own (your
// answers of 2026-10-29 and 2026-11-13). A space before each chip is where a
// line may break, and is gone at a line's start, so a tag that wraps starts
// at the text's edge.
//
// A row carrying two tags whose formulas build text is built by the one it
// had first (backlog #31, docs/plans/built-text.md D8): the other's chip says
// so on hover.
//
// The row of a node someone shares with this person to view alone ends with a
// Can view chip, in the same run, so it takes no width from the text (#2199).

import { Fragment } from 'react'
import { displayTagName, type BuiltText } from '@aleph/shared'
import { useTagColorsContext } from '../../contexts/TagColorsContext.js'
import { CAN_VIEW_TIP } from '../../lib/network-words.js'
import { ROLE_LABELS } from '../../lib/sharing-words.js'
import { TagChip } from '../TagChip.js'
import { TakenDownWords } from './TakenDownWords.js'

interface RowTagChipsProps {
  /** The tags the row shows, by name. */
  tags: readonly string[]
  /** The row is a shared node this person can only view. */
  viewed: boolean
  /** The row's build, when a tag's formula builds its text. */
  built: BuiltText | undefined
  /** A pill row's caret right of its pill stands after its tags (D133): the drawn caret reads this marker then (`pillCaretSlot`). */
  pillCaret: boolean
  onOpen: (tag: string) => void
  /** Takes a tag off the row; absent where the row is only read. */
  onRemove?: ((tag: string) => unknown) | undefined
  /** The node, where everyone can view it: that its instance's operator took it down follows its tags. */
  publicNode: { blockId: string; domain: string } | null
}

export function RowTagChips({ tags, viewed, built, pillCaret, onOpen, onRemove, publicNode }: RowTagChipsProps) {
  const notBuilding = useNotBuildingWords(built)
  return (
    <span className="block-tags-inline">
      {tags.map((tag) => (
        <Fragment key={tag}>
          {' '}
          <TagChip
            tag={tag}
            onOpen={() => {
              onOpen(tag)
            }}
            onRemove={onRemove && (() => void onRemove(tag))}
            note={notBuilding(tag)}
          />
        </Fragment>
      ))}
      {viewed && (
        <>
          {' '}
          <CanViewChip />
        </>
      )}
      {publicNode !== null && <TakenDownWords {...publicNode} />}
      {pillCaret && <span className="caret-slot caret-after-tags" data-caret-after-tags="" aria-hidden />}
    </span>
  )
}

/** Says on a shared node's own row that this person can only view it. */
export const CanViewChip = () => (
  <span className="shared-view-chip chip chip--muted" title={CAN_VIEW_TIP}>
    {ROLE_LABELS.view}
  </span>
)

/** For each tag of a built row, by name: the words its chip shows when its formula builds text and another tag's builds this row's. */
function useNotBuildingWords(built: BuiltText | undefined): (tag: string) => string | undefined {
  const { byId, textFormulas } = useTagColorsContext()
  const building = built?.tag == null ? undefined : byId.get(built.tag)
  return (tag) => {
    if (building === undefined || tag === building) return undefined
    const builds = [...textFormulas].some((id) => byId.get(id) === tag)
    return builds ? `#${displayTagName(tag)}’s text isn’t built here: #${displayTagName(building)} builds it.` : undefined
  }
}
