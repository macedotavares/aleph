import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { PortaledAutocomplete } from '../AutocompletePopups.js'

export interface PickerItem {
  id: string
  /** Plain text, used when `content` is absent and for the accessible name. */
  label: string
  /** Richer row content (a breadcrumb, a count). Defaults to `label`. */
  content?: ReactNode
}

// The one searchable picker (O2, rule §10): a search box over a list, in a
// portaled popover. Search-clause values, search-clause tags and `move to…`
// all open this, so keyboard handling, outside-click and placement are
// solved once.
//
// The caller owns what the list holds (`load`) and what a pick does
// (`onPick`). A picker that toggles membership passes `isSelected` so a
// chosen entry is marked; a picker that acts once closes itself in `onPick`.
export function PickerPopover({
  anchorEl,
  load,
  onPick,
  onClose,
  isSelected,
  placeholder = 'search',
  emptyText = 'No matches.',
}: {
  anchorEl: HTMLElement | null
  load: (query: string) => Promise<PickerItem[]>
  onPick: (item: PickerItem) => void
  onClose: () => void
  isSelected?: (item: PickerItem) => boolean
  placeholder?: string
  emptyText?: string
}) {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<PickerItem[] | null>(null)
  const [active, setActive] = useState(0)
  const bodyRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  // `load` is usually an inline closure; reading it through a ref keeps a
  // parent re-render from refetching.
  const loadRef = useRef(load)
  loadRef.current = load
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    let cancelled = false
    // The first load is immediate so the list opens populated; typing waits
    // for a pause.
    const timer = window.setTimeout(
      () => {
        void loadRef.current(query).then((next) => {
          if (cancelled) return
          setItems(next)
          setActive(0)
        })
      },
      items === null ? 0 : 100,
    )
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  // Close on a press anywhere outside the popover and its trigger. Capture
  // phase, like `ContextMenu`, so a control that stops propagation can't
  // leave the picker stranded open. A press on the trigger is left to the
  // trigger, which toggles.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (bodyRef.current?.contains(target)) return
      if (anchorEl?.contains(target)) return
      closeRef.current()
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
  }, [anchorEl])

  // Focus the search box once the popover can take it. `PortaledAutocomplete`
  // keeps the popup `visibility: hidden` until floating-ui has placed it, and
  // a hidden input refuses focus, so `autoFocus` alone lands nowhere and the
  // keyboard stays on the trigger. Retry per frame until placement lands.
  useEffect(() => {
    let frame = 0
    let tries = 0
    const attempt = () => {
      const input = inputRef.current
      if (!input) return
      input.focus()
      if (document.activeElement !== input && tries++ < 30) {
        frame = requestAnimationFrame(attempt)
      }
    }
    attempt()
    return () => cancelAnimationFrame(frame)
  }, [])

  // Keep the keyboard's row in view as it moves through a long list.
  useEffect(() => {
    const row = bodyRef.current?.querySelector<HTMLElement>(`[data-picker-index="${active}"]`)
    row?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  const list = items ?? []

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (list.length === 0 ? 0 : (i + 1) % list.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (list.length === 0 ? 0 : (i - 1 + list.length) % list.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const item = list[active]
      if (item) onPick(item)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
  }

  return (
    <PortaledAutocomplete className="picker-popover" anchorEl={anchorEl}>
      <div ref={bodyRef} className="picker-body">
        <input
          ref={inputRef}
          type="text"
          className="search-clause-input picker-search"
          value={query}
          placeholder={placeholder}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        {items !== null && list.length === 0 && (
          <div className="picker-empty">{emptyText}</div>
        )}
        {list.map((item, index) => {
          const selected = isSelected?.(item) ?? false
          return (
            <button
              key={item.id}
              type="button"
              data-picker-index={index}
              className={`picker-item${index === active ? ' is-active' : ''}${
                selected ? ' is-selected' : ''
              }`}
              aria-selected={selected}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(e) => {
                // Keep focus in the search box, so a toggling picker can
                // take several picks in a row.
                e.preventDefault()
                onPick(item)
              }}
            >
              <span className="picker-item-content">{item.content ?? item.label}</span>
              {selected && (
                <span className="material-symbols-rounded picker-item-check" aria-hidden>
                  check
                </span>
              )}
            </button>
          )
        })}
      </div>
    </PortaledAutocomplete>
  )
}
