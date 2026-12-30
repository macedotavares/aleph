import { useEffect, useRef, useState } from 'react'
import { canonicalTagName } from '@aleph/shared'
import { useSearchTags } from '../hooks/useSearchTags.js'
import { TagAutocomplete } from './AutocompletePopups.js'
import { TextInput } from './buttons/TextInput.js'
import { stepSelection } from '../lib/keys.js'
import { useHeldPick, type PickKey } from '../hooks/useHeldPick.js'

interface BlockTagInputProps {
  /**
   * Inline after a pill, reading as the `#query` the user typed, the same as
   * a first tag typed into text. Otherwise a boxed field beside the tags,
   * which is how the menu's "Add tag" opens it.
   */
  inline?: boolean
  /** How many blocks the tag goes to, when it is a selection. */
  targetCount?: number | undefined
  /** A tag was picked or typed. The owner applies it and closes the input. */
  onApply: (tag: string) => void
  /**
   * Closed by a key (Escape, or Backspace on an empty inline query), when the
   * owner gives the caret back to what it was opened from, or by a click or
   * the focus going away, when it stays where it went.
   */
  onClose: (by: 'key' | 'away') => void
}

/**
 * The tag input a block's rendering opens for "Add tag". Mounted means open:
 * it takes focus on mount and closes on Escape, blur or a click outside.
 *
 * One component for every rendering that can be tagged — an outline row and
 * a hoisted title — so the two offer the same field.
 */
export function BlockTagInput({ inline = false, targetCount, onApply, onClose }: BlockTagInputProps) {
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const wrapperRef = useRef<HTMLSpanElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // The input has its own autocomplete state: the editor's `#`-driven
  // autocomplete keys off the editor's text, and this field is a separate
  // widget with its own results and selection.
  const { tags: results, answeredFor } = useSearchTags(value)
  const [selectedIndex, setSelectedIndex] = useState(-1)
  useEffect(() => {
    setSelectedIndex(results.length > 0 ? 0 : -1)
  }, [results])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // Outside-click dismisses the input. Its onBlur only fires when focus moves
  // to another focusable element, so a click on plain whitespace would
  // otherwise leave it open indefinitely.
  //
  // The suggestions render in a portal on `document.body`, outside the
  // wrapper in the DOM, so a DOM check counted a press on one as outside and
  // closed the input before the pick landed: a tag picked with the mouse did
  // nothing. React's events bubble through portals, so the wrapper's own
  // handler hears that press, and runs before this listener on the document.
  const pressedInsideRef = useRef(false)
  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      const inside = pressedInsideRef.current
      pressedInsideRef.current = false
      if (inside) return
      const target = e.target as Node | null
      if (!target) return
      if (wrapperRef.current?.contains(target)) return
      onCloseRef.current('away')
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown) }
  }, [])

  const createFromValue = () => {
    const tag = canonicalTagName(value)
    if (!tag) return
    onApply(tag)
  }

  // Enter and the arrows, once the list answers for what is typed.
  const listKey = (e: PickKey | React.KeyboardEvent) => {
    if (stepSelection(e, setSelectedIndex, results.length) || e.key !== 'Enter') return
    e.preventDefault()
    const tag = results[selectedIndex]
    if (tag === undefined) createFromValue()
    else onApply(tag)
  }
  const hold = useHeldPick({ query: value, behind: answeredFor !== value, onKey: listKey })

  return (
    <span
      ref={wrapperRef}
      className={`block-tag-input-wrapper${inline ? ' block-tag-input-wrapper--inline' : ''}`}
      onPointerDown={() => { pressedInsideRef.current = true }}
    >
      {inline && <span className="block-tag-input-hash" aria-hidden>#</span>}
      <TextInput
        ref={inputRef}
        look={inline ? 'inline' : 'field'}
        className={`block-tag-input${inline ? ' block-tag-input--inline' : ''}`}
        value={value}
        placeholder={inline ? '' : targetCount !== undefined && targetCount > 1 ? `Tag ${targetCount.toLocaleString('en')} nodes…` : 'Add a tag…'}
        onChange={(e) => { setValue(e.target.value) }}
        onKeyDown={(e) => {
          if (hold(e)) return
          listKey(e)
          // Backspace on an empty inline query deletes the `#` it stands for.
          if (e.key === 'Escape' || (e.key === 'Backspace' && inline && value === '')) {
            e.preventDefault()
            onClose('key')
          }
        }}
        onBlur={() => {
          // Defer so a click on an autocomplete row (which preventDefaults
          // its mousedown) can still apply the chosen tag.
          setTimeout(() => { onCloseRef.current('away') }, 0)
        }}
      />
      <TagAutocomplete
        results={results}
        selectedIndex={selectedIndex}
        query={value}
        onSelect={onApply}
        onCreate={createFromValue}
      />
    </span>
  )
}
