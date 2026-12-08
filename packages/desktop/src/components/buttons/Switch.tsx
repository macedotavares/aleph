// A yes-or-no setting (design-system D92): a track with a knob, the accent
// when on. The graph's options and every switch in Settings are this one
// control.
//
// A button with the ARIA switch role, so Space and Enter flip it, and a
// `<label>` around it (the graph's rows) passes its clicks on.

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Names the switch for assistive technology, when no label wraps it. */
  label?: string | undefined
  disabled?: boolean | undefined
}

export function Switch({ checked, onChange, label, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={checked ? 'switch is-on' : 'switch'}
      onClick={() => {
        onChange(!checked)
      }}
    >
      <span className="switch-knob" aria-hidden />
    </button>
  )
}
