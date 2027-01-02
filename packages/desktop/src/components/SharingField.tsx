// A labelled field of the Share and Join windows, and of an instance's claim,
// drawn as the identity dialogs' fields are. Enter sends.

import { TextInput } from './buttons/TextInput.js'

export function SharingField({
  label,
  value,
  onChange,
  onEnter,
  placeholder,
  autoFocus = false,
  disabled = false,
  takesInvitation = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onEnter: () => void
  placeholder?: string | undefined
  autoFocus?: boolean
  disabled?: boolean
  /** The Join window's link field: a pasted or dropped invitation link lands in it as text (`lib/invitation-paste.ts`). */
  takesInvitation?: boolean
}) {
  return (
    <label className="identity-field" data-takes-invitation={takesInvitation ? '' : undefined}>
      <span className="identity-field-label">{label}</span>
      <TextInput
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          onChange(e.target.value)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          onEnter()
        }}
      />
    </label>
  )
}
