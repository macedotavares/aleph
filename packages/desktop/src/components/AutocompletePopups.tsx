import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Block, BlockWithPlacement } from '@aleph/shared'
import { contentToPlainText } from '../lib/render-links.js'
import { formatBlockLabel } from '../lib/calendar.js'
import { SuggestionRow } from './SuggestionRow.js'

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
// `top: 100%; left: 56px`.
export function PortaledAutocomplete({
  children,
  className = 'mention-autocomplete',
  onBlur,
}: {
  children: ReactNode
  className?: string
  onBlur?: (e: React.FocusEvent<HTMLDivElement>) => void
}) {
  const anchorRef = useRef<HTMLSpanElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  // Recompute on every render so the popup tracks layout shifts caused
  // by sibling rows appearing or disappearing — e.g. committing a
  // suggestion in the schema panel inserts a new property above the
  // draft, pushing the draft down. Without re-measuring the anchor on
  // each render, the popup would stay at its mount-time bbox and end
  // up overlapping the new row. The cost is one getBoundingClientRect
  // per render, which is cheap and only runs while the popup is open.
  useLayoutEffect(() => {
    const findTarget = (): Element | null => {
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
      const target = findTarget()
      if (!target) return
      const rect = target.getBoundingClientRect()
      setPos((prev) => {
        const next = { left: rect.left, top: rect.bottom + 4 }
        // Avoid an infinite render loop: bail out when the position
        // hasn't actually changed (state setter would otherwise still
        // fire a render even if the value is shallow-equal).
        if (prev && prev.left === next.left && prev.top === next.top) return prev
        return next
      })
    }
    updatePos()
    window.addEventListener('scroll', updatePos, true)
    window.addEventListener('resize', updatePos)
    return () => {
      window.removeEventListener('scroll', updatePos, true)
      window.removeEventListener('resize', updatePos)
    }
  })

  return (
    <>
      <span ref={anchorRef} style={{ display: 'none' }} aria-hidden />
      {pos && createPortal(
        <div
          className={className}
          style={{ position: 'fixed', left: pos.left, top: pos.top, zIndex: 1000 }}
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
