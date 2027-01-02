import { forwardRef, type ComponentPropsWithoutRef } from 'react'
import { Icon } from '../Icon.js'

/**
 * A native select with Fluent's chevron beside it. The platform's arrow can't
 * be recoloured and a select can't hold an icon, so the chevron is drawn over
 * the select's right padding and lets clicks through (design-system D31).
 * It takes the `.select` look (D139): 28px, caption size, the field's focus
 * edge; a caller's class sets layout alone. `building-blocks.test.ts` fails on
 * a `<select>` written by hand. It is for a few fixed choices: a list that can
 * grow is `PickerSelect` (components/picker).
 */
export function Select({ className, ...rest }: ComponentPropsWithoutRef<'select'>) {
  return (
    <span className="select-control">
      <select className={className ? `select ${className}` : 'select'} {...rest} />
      <Icon name="chevron_down" size={12} className="select-control-chevron" />
    </span>
  )
}

/** The button of a dropdown that opens the shared picker (`PickerSelect`), in the same look. */
export const SelectButton = forwardRef<HTMLButtonElement, Omit<ComponentPropsWithoutRef<'button'>, 'className'> & { className?: string | undefined }>(
  function SelectButton({ className, children, ...rest }, ref) {
    return (
      <span className="select-control select-control--button">
        <button ref={ref} type="button" role="combobox" aria-haspopup="listbox" className={className ? `select ${className}` : 'select'} {...rest}>
          {children}
        </button>
        <Icon name="chevron_down" size={12} className="select-control-chevron" />
      </span>
    )
  },
)
