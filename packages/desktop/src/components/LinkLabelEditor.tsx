import { useEffect, useRef, useState } from 'react'
import { PortaledAutocomplete } from './AutocompletePopups.js'
import { useFocusWhenPlaced } from '../hooks/useFocusWhenPlaced.js'
import { useOtherNames } from '../hooks/useOtherNames.js'

// The field "Edit label" opens under a link pill. Enter or a click
// elsewhere saves; Escape leaves the label as it was. Empty means "use the
// target's text again" (see `useEditLinkLabel`). A label that is none of the
// target's names can become one of them, "Add as another name"
// (docs/plans/other-names.md).
export function LinkLabelEditor({
  pill,
  onSave,
  onClose,
}: {
  pill: HTMLElement
  onSave: (label: string, opts?: { asName?: boolean }) => void
  onClose: () => void
}) {
  const [value, setValue] = useState(pill.textContent ?? '')
  const { block: target, main, names } = useOtherNames(pill.dataset.linkId ?? '')
  const typed = value.trim()
  const offerName = target !== null && typed !== '' && typed !== main && !names.includes(typed)
  const inputRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const valueRef = useRef(value)
  valueRef.current = value
  const doneRef = useRef(false)

  const finish = (save: boolean, asName = false) => {
    if (doneRef.current) return
    doneRef.current = true
    if (save) onSave(valueRef.current, { asName })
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
        {offerName && (
          <button
            type="button"
            className="link-label-editor-as-name"
            title={`"${typed}" becomes another name for ${main}, and finds it in the @ menu`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => finish(true, true)}
          >
            Add as another name
          </button>
        )}
      </div>
    </PortaledAutocomplete>
  )
}
