/** The parts of a key event the handler reads: a keyboard event of an input has them all. */
interface FieldKey {
  key: string
  preventDefault: () => void
  stopPropagation: () => void
  currentTarget: { blur: () => void }
}

/** A text field's key handler: Enter commits the draft and leaves the field, and every key stays in it, away from the row's own keys. */
export function commitOnEnter(commit: () => void): (e: FieldKey) => void {
  return (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit()
      e.currentTarget.blur()
    }
    e.stopPropagation()
  }
}
