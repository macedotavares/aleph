import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { PortaledAutocomplete } from '../AutocompletePopups.js'
import { useDismiss } from '../../hooks/useDismiss.js'
import { useFocusWhenPlaced } from '../../hooks/useFocusWhenPlaced.js'
import { TextInput } from '../buttons/TextInput.js'
import { NEAR_LABEL, firstActive } from '../../lib/near-rows.js'
import { stepAround } from '../../lib/keys.js'
import { PickerRow, type PickerItem } from './PickerRow.js'
import { EmptyState } from '../EmptyState.js'
import { useListKeys } from '../../hooks/useListKeys.js'
import { useHeldPick, type PickKey } from '../../hooks/useHeldPick.js'
import { afterPause } from '../../lib/typing-pause.js'

export type { PickerItem }

// The one searchable picker (O2, rule §10): a search box over a list, in a
// portaled popover. Search-clause values, search-clause tags and `move to…`
// all open this, so keyboard handling and placement are solved once, and it
// closes by the popover rule (`useDismiss`).
//
// The caller owns what the list holds (`load`) and what a pick does
// (`onPick`). A picker that toggles membership passes `isSelected` so a
// chosen entry is marked; a picker that acts once closes itself in `onPick`.
//
// A short list of fixed choices takes no search field (`search` off,
// `PickerSelect` decides): the popover is as wide as its rows and the list
// takes the keys (`useListKeys`).
export function PickerPopover({
  anchorEl,
  trigger,
  load,
  onPick,
  onClose,
  isSelected,
  placeholder = 'Search…',
  emptyText = 'No matches.',
  search = true,
  startOn,
}: {
  anchorEl: HTMLElement | null
  /** The control that opened the picker, when one did: it toggles. */
  trigger?: HTMLElement | null
  load: (query: string) => Promise<PickerItem[]>
  onPick: (item: PickerItem) => void
  onClose: () => void
  isSelected?: (item: PickerItem) => boolean
  placeholder?: string
  /** What an empty list says, or what it says for the query it answers. */
  emptyText?: string | ((query: string) => string)
  /** The field over the list; off for a list short enough to read at a glance. */
  search?: boolean
  /** The row the keyboard starts on, by its id: a dropdown's present choice. The top one by default. */
  startOn?: string
}) {
  const [query, setQuery] = useState('')
  // The list with the query it answers, so its empty text fits it, and an
  // Enter waits for the answer to what is typed (`useHeldPick`).
  const [items, setItems] = useState<PickerItem[] | null>(null)
  const [answered, setAnswered] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const surfaceRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  // `load` is usually an inline closure; reading it through a ref keeps a
  // parent re-render from refetching.
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    let cancelled = false
    // The first load is immediate so the list opens populated; typing waits
    // for a pause.
    const off = afterPause(
      () => {
        void loadRef.current(query).then((next) => {
          if (cancelled) return
          setItems(next)
          setAnswered(query)
          const start = query === '' ? next.findIndex((item) => item.id === startOn) : -1
          setActive(start === -1 ? firstActive(next) : start)
        })
      },
      items === null ? 0 : 100,
    )
    return () => {
      cancelled = true
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the effect reads other values as they stand when it runs; the list names its triggers
  }, [query])

  useDismiss(surfaceRef, onClose, { trigger })

  // The popover is as tall as its rows, up to its cap (#1938), and holds the
  // tallest it has been while it is open: typing narrows the list and must
  // not move the field (#1619). The floor is the surface's `min-height`,
  // measured against the height its rows alone give it.
  const floorRef = useRef(0)
  useLayoutEffect(() => {
    const surface = surfaceRef.current
    if (!surface || items === null) return
    surface.style.minHeight = ''
    floorRef.current = Math.max(floorRef.current, surface.offsetHeight)
    surface.style.minHeight = `${floorRef.current}px`
  }, [items])

  const takeFocus = useFocusWhenPlaced(search ? inputRef : listRef)

  // Keep the keyboard's row in view as it moves through a long list.
  useEffect(() => {
    const row = bodyRef.current?.querySelector<HTMLElement>(`[data-picker-index="${active}"]`)
    row?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  const list = items ?? []

  const pickActive = () => {
    const item = list[active]
    if (item) onPick(item)
  }
  const onListKey = (e: PickKey | React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => stepAround(i, e.key === 'ArrowDown', list.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      pickActive()
    }
  }
  const onPlainListKey = useListKeys({ labels: list.map((item) => item.label), active, setActive, onListKey, onSpace: pickActive })
  const hold = useHeldPick({ query, behind: answered !== query, onKey: onListKey })

  return (
    <PortaledAutocomplete
      className={`picker-popover${search ? '' : ' picker-popover--fit'}${items === null ? ' is-loading' : ''}`}
      anchorEl={anchorEl}
      surfaceRef={surfaceRef}
      onPlaced={takeFocus}
    >
      <div ref={bodyRef} className="picker-body">
        {search && (
          <TextInput
            ref={inputRef}
            search
            size="large"
            clearable
            type="text"
            boxClassName="picker-search-box"
            className="picker-search"
            value={query}
            placeholder={placeholder}
            onChange={(e) => {
              setQuery(e.target.value)
            }}
            onKeyDown={(e) => {
              if (!hold(e)) onListKey(e)
            }}
          />
        )}
        <div
          ref={listRef}
          className="picker-list overlay-scroll"
          role="listbox"
          {...(search ? {} : { tabIndex: -1, 'aria-activedescendant': `${listId}-${active}`, onKeyDown: onPlainListKey })}
        >
          {items !== null && list.length === 0 && (
            <EmptyState size="list" className="picker-empty">
              {typeof emptyText === 'function' ? emptyText(answered ?? '') : emptyText}
            </EmptyState>
          )}
          {list.map((item, index) => {
            const selected = isSelected?.(item) ?? false
            const label = item.near === true && list[index - 1]?.near !== true
            return (
              <Fragment key={item.id}>
                {label && <div className="global-search-group-label picker-near-label">{NEAR_LABEL}</div>}
                <PickerRow
                  id={`${listId}-${index}`}
                  item={item}
                  index={index}
                  active={index === active}
                  selected={selected}
                  onActive={() => {
                    setActive(index)
                  }}
                  onPick={() => {
                    onPick(item)
                  }}
                />
              </Fragment>
            )
          })}
        </div>
      </div>
    </PortaledAutocomplete>
  )
}
