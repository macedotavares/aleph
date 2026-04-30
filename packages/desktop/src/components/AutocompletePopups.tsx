import { useEffect, useRef } from 'react'
import type { Block, BlockWithPlacement } from '@aleph/shared'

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
      {results.map((r, i) => (
        <button
          key={r.block.id}
          ref={el => { itemRefs.current[i] = el }}
          className={`mention-autocomplete-item${i === selectedIndex ? ' mention-autocomplete-item--selected' : ''}`}
          onMouseDown={(e) => {
            e.preventDefault()
            onSelect(r.block.id, r.block.content || r.block.id.slice(0, 8))
          }}
        >
          {r.block.content || <em>(empty)</em>}
        </button>
      ))}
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
      {results.map((b, i) => (
        <button
          key={b.id}
          ref={el => { itemRefs.current[i] = el }}
          className={`mention-autocomplete-item${i === selectedIndex ? ' mention-autocomplete-item--selected' : ''}`}
          onMouseDown={(e) => { e.preventDefault(); onSelect(b) }}
        >
          {b.content || <em>(empty)</em>}
        </button>
      ))}
    </div>
  )
}
