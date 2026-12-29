// A row's tags after its text's last word, each wrapping on its own (your
// answers of 2026-10-29 and 2026-11-13). A space before each chip is where a
// line may break, and is gone at a line's start, so a tag that wraps starts
// at the text's edge.
//
// A row carrying two tags whose formulas build text is built by the one it
// had first (backlog #31, docs/plans/built-text.md D8): the other's chip says
// so on hover.

import { Fragment, type ReactNode } from 'react'
import { displayTagName, type BuiltText } from '@aleph/shared'
import { useTagColorsContext } from '../../contexts/TagColorsContext.js'
import { TagChip } from '../TagChip.js'

interface RowTagChipsProps {
  /** The tags the row shows, by name. */
  tags: readonly string[]
  /** The row's build, when a tag's formula builds its text. */
  built: BuiltText | undefined
  /** A pill row's caret right of its pill stands after its tags (D133): the drawn caret reads this marker then (`pillCaretSlot`). */
  pillCaret: boolean
  onOpen: (tag: string) => void
  /** The row is another person's public one, and so are its tags. */
  neutral?: boolean | undefined
  /** Takes a tag off the row; absent where the row is only read. */
  onRemove?: ((tag: string) => unknown) | undefined
}

export function RowTagChips({ tags, built, pillCaret, onOpen, neutral, onRemove }: RowTagChipsProps) {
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
            neutral={neutral}
          />
        </Fragment>
      ))}
      {pillCaret && <span className="caret-slot caret-after-tags" data-caret-after-tags="" aria-hidden />}
    </span>
  )
}

interface RowTagsBesideProps extends Pick<RowTagChipsProps, 'tags' | 'onOpen' | 'neutral' | 'onRemove'> {
  /** What the row shows after its tags. */
  children?: ReactNode
}

/** The tags of a row whose content is no text they could follow (a code block, a figure), beside it. */
export function RowTagsBeside({ tags, onOpen, neutral, onRemove, children }: RowTagsBesideProps) {
  return (
    <div className="block-tags">
      {tags.map((tag) => (
        <TagChip
          key={tag}
          tag={tag}
          neutral={neutral}
          onOpen={() => {
            onOpen(tag)
          }}
          onRemove={onRemove && (() => void onRemove(tag))}
        />
      ))}
      {children}
    </div>
  )
}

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
