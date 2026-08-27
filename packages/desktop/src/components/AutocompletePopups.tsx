import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Block, BlockWithPlacement } from '@aleph/shared'
import { contentToPlainText } from '../lib/render-links.js'
import { formatBlockLabel } from '../lib/calendar.js'
import { SuggestionRow } from './SuggestionRow.js'

// Gap between the anchor and the popup, and the minimum breathing room kept
// between the popup and the window edges.
const POPUP_GAP = 4
const VIEWPORT_MARGIN = 8

// Position the popup against its anchor by writing straight to the node's
// style. This deliberately does NOT go through React state: the placement is
// derived from measurements, and measurements shift by fractions of a pixel as
// the popup itself resizes, so feeding them back into setState from a layout
// effect can re-enter forever ("Maximum update depth exceeded"). Writing to the
// DOM makes that loop structurally impossible — the popup simply lands where
// the last measurement says it should.
//
// Runs inside useLayoutEffect, so none of the intermediate states paint.
function applyPlacement(popup: HTMLElement, anchor: DOMRect): void {
  const style = popup.style

  // Measure at the height the popup's own CSS wants: drop any clamp from a
  // previous pass first, or we'd be measuring our own last answer instead of
  // the popup's natural box. Width is left alone — the popup carries an
  // intrinsic width, so moving it horizontally to measure would only make the
  // measurement depend on where it happened to be sitting.
  //
  // Dropping the clamp makes the popup briefly tall enough to hold all its
  // content, which leaves it non-scrollable — and the browser resets scrollTop
  // to 0 on the way through. Save it and put it back, or every measurement
  // would yank a scrolled list back to the top.
  const scrolled = popup.scrollTop
  style.maxHeight = ''
  const natural = popup.getBoundingClientRect()
  const wanted = natural.height
  const width = natural.width

  const spaceBelow =
    window.innerHeight - anchor.bottom - POPUP_GAP - VIEWPORT_MARGIN
  const spaceAbove = anchor.top - POPUP_GAP - VIEWPORT_MARGIN

  // Flip up only when the list doesn't fit below *and* there's genuinely more
  // room above — a popup that fits stays where the user expects it.
  const above = wanted > spaceBelow && spaceAbove > spaceBelow
  const available = Math.max(above ? spaceAbove : spaceBelow, 0)

  style.left = `${Math.max(
    VIEWPORT_MARGIN,
    Math.min(anchor.left, window.innerWidth - width - VIEWPORT_MARGIN),
  )}px`

  if (above) {
    style.top = ''
    style.bottom = `${window.innerHeight - anchor.top + POPUP_GAP}px`
  } else {
    style.bottom = ''
    style.top = `${anchor.bottom + POPUP_GAP}px`
  }

  // Clamp only when the popup genuinely overflows the space it has; otherwise
  // the class's own max-height stays in charge.
  if (wanted > available) {
    style.maxHeight = `${available}px`
    style.overflowY = 'auto'
  } else {
    style.overflowY = ''
  }

  popup.scrollTop = scrolled
  style.visibility = 'visible'
}

// Autocomplete popups inside a property cell (or anywhere a parent has
// `overflow: hidden` for collapse-height animation, e.g. BlockRowShell's
// motion wrapper) get clipped at the cell boundary if they're rendered
// inline. Portal them to <body> with `position: fixed` driven by the
// host editor's bounding rect, so they always float freely above
// everything else.
//
// Anchoring strategy: the popup walks up from its in-place anchor to
// find the nearest `.block-editor-input` (active contentEditable) or
// `.outline-item-row` (the row's positioning context). The popup
// renders at that element's left edge / just below its bottom — the
// same visual anchor the inline CSS used to provide via
// `top: 100%; left: 56px`. Placement then runs through applyPlacement so a
// popup opened near the bottom of the window flips above its anchor (or, when
// neither side fits, clamps and scrolls) instead of being cut off.
export function PortaledAutocomplete({
  children,
  className = 'mention-autocomplete',
  onBlur,
  anchorEl,
}: {
  children: ReactNode
  className?: string
  onBlur?: (e: React.FocusEvent<HTMLDivElement>) => void
  // Explicit anchor. Callers outside the outline row structure (e.g. the
  // search-setup panel, which lives in the row's `below` slot) have none
  // of the classes the closest() walk below looks for, so they hand the
  // element to align under directly.
  anchorEl?: HTMLElement | null
}) {
  const anchorRef = useRef<HTMLSpanElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)

  // Recompute on every render so the popup tracks layout shifts caused
  // by sibling rows appearing or disappearing — e.g. committing a
  // suggestion in the schema panel inserts a new property above the
  // draft, pushing the draft down. Without re-measuring the anchor on
  // each render, the popup would stay at its mount-time bbox and end
  // up overlapping the new row. The cost is one getBoundingClientRect
  // per render, which is cheap and only runs while the popup is open.
  useLayoutEffect(() => {
    const findTarget = (): Element | null => {
      if (anchorEl) return anchorEl
      const el = anchorRef.current
      if (!el) return null
      // Prefer the active editor (contentEditable or named class) for
      // alignment with the typed text. Fall back to the row.
      return (
        el.closest('.block-editor-input') ??
        el.closest('.outline-item-row') ??
        el.closest('.hoist-title-wrapper') ??
        el.closest('.block-tag-input-wrapper')
      )
    }
    const updatePos = () => {
      const popup = popupRef.current
      const target = findTarget()
      // No anchor yet — leave the popup in its hidden initial state rather
      // than flashing it at the top-left corner.
      if (!popup || !target) return
      applyPlacement(popup, target.getBoundingClientRect())
    }
    // Scrolling the page moves the anchor, so the popup has to follow. But
    // scrolling *inside* the popup moves nothing — re-placing on that would be
    // pure interference with the user's own scrolling.
    const onScroll = (e: Event) => {
      const popup = popupRef.current
      if (popup && e.target instanceof Node && popup.contains(e.target)) return
      updatePos()
    }
    updatePos()
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', updatePos)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', updatePos)
    }
  })

  return (
    <>
      <span ref={anchorRef} style={{ display: 'none' }} aria-hidden />
      {createPortal(
        <div
          ref={popupRef}
          className={className}
          // Starts hidden: applyPlacement reveals it once it has measured the
          // anchor, which happens in a layout effect before the browser paints.
          // The object is structurally identical on every render, so React's
          // style diff is a no-op and never clobbers those imperative writes.
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            zIndex: 1000,
            visibility: 'hidden',
          }}
          onBlur={onBlur}
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  )
}

export function SelectionMentionAutocomplete({
  label,
  searchQuery,
  setSearchQuery,
  results,
  selectedIndex,
  setSelectedIndex,
  onSelect,
  onCreate,
  onClose,
}: {
  label: string
  searchQuery: string
  setSearchQuery: (s: string) => void
  results: BlockWithPlacement[]
  selectedIndex: number
  setSelectedIndex: (updater: number | ((prev: number) => number)) => void
  onSelect: (id: string) => void
  onCreate: () => void
  onClose: () => void
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const createRef = useRef<HTMLButtonElement | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    if (selectedIndex === -1) {
      createRef.current?.scrollIntoView({ block: 'nearest' })
    } else {
      itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(i => Math.min(i + 1, results.length - 1))
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(i => Math.max(i - 1, -1))
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if ((e.metaKey || e.ctrlKey) || selectedIndex === -1) {
        onCreate()
      } else {
        const r = results[selectedIndex]
        if (r) onSelect(r.block.id)
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <PortaledAutocomplete
      className="mention-autocomplete mention-autocomplete--with-search"
      onBlur={(e) => {
        // Close when focus leaves the popup entirely.
        if (!e.currentTarget.contains(e.relatedTarget as Node)) onClose()
      }}
    >
      <div className="mention-autocomplete-header">
        <input
          ref={inputRef}
          className="mention-autocomplete-search"
          type="text"
          placeholder="Search"
          value={searchQuery}
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          ref={createRef}
          className={`mention-autocomplete-create${selectedIndex === -1 ? ' mention-autocomplete-item--selected' : ''}`}
          onMouseDown={(e) => { e.preventDefault(); onCreate() }}
        >
          + Create "{label}"
        </button>
      </div>
      {results.length === 0 && (
        <div className="mention-autocomplete-empty">No matching nodes</div>
      )}
      {results.map((r, i) => {
        const text = formatBlockLabel(r.block.content, r.ancestors)
        return (
          <button
            key={r.block.id}
            ref={el => { itemRefs.current[i] = el }}
            className={`mention-autocomplete-item${i === selectedIndex ? ' mention-autocomplete-item--selected' : ''}`}
            onMouseDown={(e) => { e.preventDefault(); onSelect(r.block.id) }}
          >
            <SuggestionRow title={text} tags={r.tags} ancestors={r.ancestors} />
          </button>
        )
      })}
    </PortaledAutocomplete>
  )
}

export function MentionAutocomplete({
  results,
  selectedIndex,
  query,
  onSelect,
  onCreateBlock,
}: {
  results: BlockWithPlacement[]
  selectedIndex: number
  query: string
  onSelect: (id: string, label: string) => void
  onCreateBlock: () => void
}) {
  const createRef = useRef<HTMLButtonElement | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (selectedIndex === -1) {
      createRef.current?.scrollIntoView({ block: 'nearest' })
    } else {
      itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex])

  const createLabel = query ? `Create "${query}"` : 'Create new block'

  return (
    <PortaledAutocomplete>
      <button
        ref={createRef}
        className={`mention-autocomplete-create${selectedIndex === -1 ? ' mention-autocomplete-item--selected' : ''}`}
        onMouseDown={(e) => {
          e.preventDefault()
          onCreateBlock()
        }}
      >
        + {createLabel}
      </button>
      {results.length === 0 && query !== '' && (
        <div className="mention-autocomplete-empty">No results</div>
      )}
      {results.map((r, i) => {
        // Display the formatted day-block label ("Friday, 8 May") in the
        // suggestion row; insert the raw canonical content as the link
        // label so the inserted link's text-content matches what
        // useAutoRenamePills considers a "default-labeled" pill (label
        // matches canonical → tracks future renames).
        const display = formatBlockLabel(r.block.content, r.ancestors)
        const inserted = contentToPlainText(r.block.content)
        return (
          <button
            key={r.block.id}
            ref={el => { itemRefs.current[i] = el }}
            className={`mention-autocomplete-item${i === selectedIndex ? ' mention-autocomplete-item--selected' : ''}`}
            onMouseDown={(e) => {
              e.preventDefault()
              onSelect(r.block.id, inserted || r.block.id.slice(0, 8))
            }}
          >
            <SuggestionRow title={display} tags={r.tags} ancestors={r.ancestors} />
          </button>
        )
      })}
    </PortaledAutocomplete>
  )
}

export function TagAutocomplete({
  results,
  selectedIndex,
  query,
  onSelect,
  onCreate,
}: {
  results: string[]
  selectedIndex: number
  query: string
  onSelect: (tag: string) => void
  onCreate: () => void
}) {
  const createRef = useRef<HTMLButtonElement | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (selectedIndex === -1) {
      createRef.current?.scrollIntoView({ block: 'nearest' })
    } else {
      itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex])

  const sanitized = query.trim().toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  const createLabel = sanitized ? `Create #${sanitized}` : 'Create new tag'
  const showCreate = sanitized.length > 0 && !results.includes(sanitized)

  return (
    <PortaledAutocomplete>
      {showCreate && (
        <button
          ref={createRef}
          className={`mention-autocomplete-create${selectedIndex === -1 ? ' mention-autocomplete-item--selected' : ''}`}
          onMouseDown={(e) => { e.preventDefault(); onCreate() }}
        >
          + {createLabel}
        </button>
      )}
      {results.length === 0 && !showCreate && (
        <div className="mention-autocomplete-empty">No tags yet</div>
      )}
      {results.map((tag, i) => (
        <button
          key={tag}
          ref={el => { itemRefs.current[i] = el }}
          className={`mention-autocomplete-item${i === selectedIndex ? ' mention-autocomplete-item--selected' : ''}`}
          onMouseDown={(e) => { e.preventDefault(); onSelect(tag) }}
        >
          #{tag}
        </button>
      ))}
    </PortaledAutocomplete>
  )
}

export function PropertyValueSuggestAutocomplete({
  results,
  selectedIndex,
  onSelect,
}: {
  results: Block[]
  selectedIndex: number
  onSelect: (block: Block) => void
}) {
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (selectedIndex >= 0) {
      itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex])

  return (
    <PortaledAutocomplete>
      {results.map((b, i) => {
        const text = contentToPlainText(b.content)
        return (
          <button
            key={b.id}
            ref={el => { itemRefs.current[i] = el }}
            className={`mention-autocomplete-item${i === selectedIndex ? ' mention-autocomplete-item--selected' : ''}`}
            onMouseDown={(e) => { e.preventDefault(); onSelect(b) }}
          >
            {text || <em>(empty)</em>}
          </button>
        )
      })}
    </PortaledAutocomplete>
  )
}
