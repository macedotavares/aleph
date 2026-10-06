import { useEffect, useRef, useState } from 'react'
import { PortaledAutocomplete } from './AutocompletePopups.js'
import { RemoveButton } from './buttons/RemoveButton.js'
import { useFocusWhenPlaced } from '../hooks/useFocusWhenPlaced.js'
import { useOtherNames, type NameRename } from '../hooks/useOtherNames.js'

// "Other names…" (docs/plans/other-names.md): the node's main name, read
// only, then a line per other name, edited in place, with Make main and ×,
// and a last line that adds one. Enter saves; Escape or a click elsewhere
// closes, keeping what was typed. Each change is one undo step.
export function OtherNamesEditor({
  blockId,
  anchorEl,
  onClose,
}: {
  blockId: string
  anchorEl: HTMLElement | null
  onClose: () => void
}) {
  const { block, main, names, setNames, makeMain } = useOtherNames(blockId)
  // The lines as typed, one per name; read again whenever the names change.
  const [drafts, setDrafts] = useState<string[]>(names)
  const namesKey = JSON.stringify(names)
  useEffect(() => setDrafts(names), [namesKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const [adding, setAdding] = useState('')
  const addRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  useFocusWhenPlaced(addRef)

  /**
   * What the lines say, against the names: the list to save and the names
   * renamed in place. `without` leaves one line out.
   */
  const typed = (without = -1): { next: string[]; renamed: NameRename[]; changed: boolean } => {
    const next: string[] = []
    const renamed: NameRename[] = []
    names.forEach((was, i) => {
      if (i === without) return
      const now = (drafts[i] ?? was).trim()
      if (now === '') return
      next.push(now)
      if (now !== was) renamed.push({ from: was, to: now })
    })
    if (adding.trim() !== '') next.push(adding.trim())
    return { next, renamed, changed: JSON.stringify(next) !== namesKey }
  }

  const save = async () => {
    const { next, renamed, changed } = typed()
    setAdding('')
    if (changed) await setNames(next, renamed)
  }
  const saveRef = useRef(save)
  saveRef.current = save
  const close = () => {
    void saveRef.current()
    onClose()
  }
  const closeRef = useRef(close)
  closeRef.current = close

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (bodyRef.current?.contains(e.target as Node)) return
      closeRef.current()
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
  }, [])

  const removeAt = (i: number) => {
    const { next, renamed } = typed(i)
    setAdding('')
    void setNames(next, renamed)
  }
  const makeMainAt = async (i: number) => {
    const { next, renamed, changed } = typed()
    const name = (drafts[i] ?? names[i] ?? '').trim()
    if (name === '') return
    if (changed) await setNames(next, renamed)
    await makeMain(name)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      void save()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }

  return (
    <PortaledAutocomplete className="other-names-editor" anchorEl={anchorEl}>
      <div ref={bodyRef} className="other-names-body" onKeyDown={onKeyDown}>
        <div className="other-names-head">
          <span className="other-names-main">{block ? main : ''}</span>
          <span className="other-names-caption">main name</span>
        </div>
        {drafts.map((draft, i) => (
          <div className="other-names-row" key={i}>
            <input
              type="text"
              className="input other-names-input"
              aria-label="Other name"
              value={draft}
              onChange={(e) => setDrafts((d) => d.map((v, j) => (j === i ? e.target.value : v)))}
            />
            <span className="other-names-actions">
              <button
                type="button"
                className="other-names-make-main"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void makeMainAt(i)}
              >
                Make main
              </button>
              <RemoveButton title="Remove this name" onClick={() => removeAt(i)} />
            </span>
          </div>
        ))}
        <div className="other-names-row">
          <input
            ref={addRef}
            type="text"
            className="input other-names-input"
            aria-label="Add another name"
            placeholder="Add another name"
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
          />
        </div>
      </div>
    </PortaledAutocomplete>
  )
}
