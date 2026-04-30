import { useEffect, useRef } from 'react'
import type { Block, BlockWithPlacement } from '@aleph/shared'
import { contentToPlainText } from '../lib/render-links.js'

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
    <div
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
        const text = contentToPlainText(r.block.content)
        return (
          <button
            key={r.block.id}
            ref={el => { itemRefs.current[i] = el }}
            className={`mention-autocomplete-item${i === selectedIndex ? ' mention-autocomplete-item--selected' : ''}`}
            onMouseDown={(e) => { e.preventDefault(); onSelect(r.block.id) }}
          >
            {text || <em>(empty)</em>}
          </button>
        )
      })}
    </div>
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
    <div className="mention-autocomplete">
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
        const text = contentToPlainText(r.block.content)
        return (
          <button
            key={r.block.id}
            ref={el => { itemRefs.current[i] = el }}
            className={`mention-autocomplete-item${i === selectedIndex ? ' mention-autocomplete-item--selected' : ''}`}
            onMouseDown={(e) => {
              e.preventDefault()
              onSelect(r.block.id, text || r.block.id.slice(0, 8))
            }}
          >
            {text || <em>(empty)</em>}
          </button>
        )
      })}
    </div>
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
    <div className="mention-autocomplete">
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
    </div>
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
    <div className="mention-autocomplete">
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
    </div>
  )
}
