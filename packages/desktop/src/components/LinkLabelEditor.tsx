import { useEffect, useRef, useState } from 'react'
import { PortaledAutocomplete } from './AutocompletePopups.js'
import { useFocusWhenPlaced } from '../hooks/useFocusWhenPlaced.js'

// The field "Edit label" opens under a link pill. Enter or a click
// elsewhere saves; Escape leaves the label as it was. Empty means "use the
// target's text again" (see `useEditLinkLabel`).
export function LinkLabelEditor({
  pill,
  onSave,
  onClose,
}: {
  pill: HTMLElement
  onSave: (label: string) => void
  onClose: () => void
}) {
  const [value, setValue] = useState(pill.textContent ?? '')
  const inputRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const valueRef = useRef(value)
  valueRef.current = value
  const doneRef = useRef(false)

  const finish = (save: boolean) => {
    if (doneRef.current) return
    doneRef.current = true
    if (save) onSave(valueRef.current)
    onClose()
  }
  const finishRef = useRef(finish)
  finishRef.current = finish

  useFocusWhenPlaced(inputRef, { select: true })

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (bodyRef.current?.contains(e.target as Node)) return
      finishRef.current(true)
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
  }, [])

  return (
    <PortaledAutocomplete className="link-label-editor" anchorEl={pill}>
      <div ref={bodyRef}>
        <input
          ref={inputRef}
          type="text"
          className="input"
          aria-label="Link label"
          value={value}
          placeholder="the target's name"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              finish(true)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              finish(false)
            }
          }}
        />
      </div>
    </PortaledAutocomplete>
  )
}
