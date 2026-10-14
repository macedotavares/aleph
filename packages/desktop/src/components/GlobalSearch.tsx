import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { TAGS_BLOCK_ID } from '@aleph/shared'
import { useSearchMatches } from '../hooks/useSearchMatches.js'
import { MIN_MEANING_CHARS, useSemanticSearch, useSemanticStatus } from '../hooks/useSemanticSearch.js'
import { useOverlayLeave } from '../hooks/useOverlayLeave.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { contentToPlainText } from '../lib/render-links.js'
import { formatBlockLabel } from '../lib/calendar.js'
import { isModKey } from '../lib/keys.js'
import { insertLinkAt, releaseInsertTarget, type InsertTarget } from '../lib/insert-link.js'
import { SuggestionRow } from './SuggestionRow.js'
import { Icon } from './Icon.js'

interface GlobalSearchProps {
  onClose: () => void
  /** The row being edited when the box opened, for Cmd+Enter to link into. */
  insertTarget?: InsertTarget | null
  /** What the box opens searching for: a selection's text (docs/plans/selection-toolbar.md). */
  initialQuery?: string
}

const isTagBlock = (r: BlockWithPlacement) => r.placement.parentId === TAGS_BLOCK_ID

/**
 * Cmd+F (docs/plans/s3-search-box.md): two groups under one box. Matches is
 * what the text holds, as you type; By meaning is what the semantic index
 * finds that Matches doesn't list. One list for the arrow keys.
 */
export function GlobalSearch({ onClose, insertTarget = null, initialQuery = '' }: GlobalSearchProps) {
  const [query, setQuery] = useState(initialQuery)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  // The scrim, and the field on it, fade out together.
  const backdropRef = useRef<HTMLDivElement>(null)
  useOverlayLeave(backdropRef)
  const { jumpToBlock, navigateToTag } = useNavigationContext()

  const matches = useSearchMatches(query)
  const matchIds = useMemo(() => matches.map((r) => r.block.id), [matches])
  const meaning = useSemanticSearch(query, matchIds)
  const status = useSemanticStatus()
  // Matches may land after By meaning asked: what it lists is shown once.
  const byMeaning = useMemo(() => {
    const listed = new Set(matchIds)
    return meaning.results.filter((r) => !listed.has(r.block.id))
  }, [meaning.results, matchIds])
  const results = useMemo(() => [...matches, ...byMeaning], [matches, byMeaning])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // The row the box holds goes back to its blur when the box closes by any
  // way not below (lib/insert-link.ts); a release already made is a no-op.
  // A link on its way (Cmd+Enter) lands in the row after the box is gone.
  const linking = useRef(false)
  useEffect(() => () => {
    if (insertTarget !== null && !linking.current) releaseInsertTarget(insertTarget, false)
  }, [insertTarget])

  /** Close with no link: back to the row (Escape), or let its blur run. */
  const leave = useCallback(
    (back: boolean) => {
      if (insertTarget !== null) releaseInsertTarget(insertTarget, back)
      onClose()
    },
    [insertTarget, onClose],
  )

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  useEffect(() => {
    itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])

  const openResult = useCallback(
    async (result: BlockWithPlacement) => {
      const id = result.block.id
      // The row the box holds settles before the view it sits in goes.
      if (insertTarget !== null) releaseInsertTarget(insertTarget, false)
      // Tag-anchor blocks (children of the Tags section) represent tags,
      // not user content. Hoisting into one yields an empty page rooted
      // at the Tags container — the breadcrumb collapses to "Home" and
      // the sidebar highlights Library by default. Route to the tag's
      // dedicated view instead so search-for-tag-name works as the user
      // expects.
      if (isTagBlock(result)) {
        const tagName = contentToPlainText(result.block.content || '').trim()
        if (tagName.length > 0) {
          navigateToTag(tagName)
          onClose()
          return
        }
      }
      // A result is a jump: the node where it lives, with no path
      // (docs/plans/library-out-of-paths.md, §1).
      await jumpToBlock(id, 'search')
      onClose()
    },
    [jumpToBlock, navigateToTag, onClose, insertTarget],
  )

  // Cmd+Enter: a link to the result, at the caret of the row being edited.
  // A tag is no node to link to.
  const insertResult = useCallback(
    (result: BlockWithPlacement) => {
      if (insertTarget === null || isTagBlock(result)) return
      const label = formatBlockLabel(result.block.content, result.ancestors) || result.block.id.slice(0, 8)
      linking.current = true
      onClose()
      requestAnimationFrame(() => insertLinkAt(insertTarget, result.block.id, label))
    },
    [insertTarget, onClose],
  )

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        leave(true)
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex(i => Math.min(i + 1, Math.max(results.length - 1, 0)))
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex(i => Math.max(i - 1, 0))
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        const r = results[selectedIndex]
        if (!r) return
        if (isModKey(e.nativeEvent)) insertResult(r)
        else void openResult(r)
        return
      }
    },
    [results, selectedIndex, openResult, insertResult, leave],
  )

  const row = (r: BlockWithPlacement, i: number) => {
    const text = formatBlockLabel(r.block.content || '', r.ancestors).trim()
    return (
      <button
        key={r.block.id}
        ref={el => { itemRefs.current[i] = el }}
        className={`global-search-item${i === selectedIndex ? ' global-search-item--selected' : ''}`}
        onMouseEnter={() => setSelectedIndex(i)}
        onMouseDown={e => {
          e.preventDefault()
          if (isModKey(e.nativeEvent)) insertResult(r)
          else void openResult(r)
        }}
      >
        <SuggestionRow title={text} tags={r.tags} ancestors={r.ancestors} highlight={query} />
      </button>
    )
  }

  const typed = query.trim()
  const meaningShown = typed.length >= MIN_MEANING_CHARS && status !== null && status.model !== null
  const filling = status !== null && status.model !== null && status.total > 0 && status.indexed < status.total
  const nothing = results.length === 0 && !meaning.pending

  return (
    <div
      ref={backdropRef}
      className="global-search-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget) leave(false)
      }}
    >
      <div className="global-search-modal" role="dialog" aria-label="Search">
        <div className="global-search-input-row">
          <Icon name="search" size={20} className="global-search-icon" />
          <input
            ref={inputRef}
            className="global-search-input"
            type="text"
            placeholder="Search blocks…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            // Search queries are often partial words, names, or block ids
            // — auto-correction and friends mangle them and surface the
            // wrong results.
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
          />
        </div>
        {typed !== '' && (
          <div className="global-search-results">
            {nothing ? (
              <div className="global-search-empty">No results</div>
            ) : (
              <>
                {matches.length > 0 && (
                  <>
                    {meaningShown && <div className="global-search-group-label">Matches</div>}
                    {matches.map((r, i) => row(r, i))}
                  </>
                )}
                {meaningShown && (byMeaning.length > 0 || filling) && (
                  <>
                    <div className="global-search-group-label">By meaning</div>
                    {filling && (
                      <div className="global-search-group-note">
                        Indexing: {status.indexed.toLocaleString()} of {status.total.toLocaleString()} blocks
                      </div>
                    )}
                    {byMeaning.map((r, i) => row(r, matches.length + i))}
                  </>
                )}
              </>
            )}
          </div>
        )}
        {insertTarget !== null && typed !== '' && results.length > 0 && (
          <div className="global-search-footer">
            <span><kbd>↵</kbd> open</span>
            <span><kbd>⌘↵</kbd> insert a link</span>
          </div>
        )}
      </div>
    </div>
  )
}
