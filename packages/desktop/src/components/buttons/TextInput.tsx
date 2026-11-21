import { forwardRef, type ComponentPropsWithoutRef } from 'react'
import { Icon } from '../Icon.js'

// The one text field (design-system D136, revised from D4 on 2026-11-21):
// every form field and search field in the app is this component, so one
// fill, one corner per size and one focus look reach all of them. Its CSS is
// the "Text field" block of primitives.css; `building-blocks.test.ts` fails
// when a field is drawn any other way (part 2 of
// docs/plans/frontend-pass.md).

export interface TextInputProps extends Omit<ComponentPropsWithoutRef<'input'>, 'size'> {
  /** field: the boxed field. bare: no box, its container is the field. inline: typed inside a row's text, at its height (the tag query). word: a value typed in place (D13). */
  look?: 'field' | 'bare' | 'inline' | 'word'
  /** regular 28 px (--control-height, --radius-sm); large 32 px (--radius-md). */
  size?: 'regular' | 'large'
  /** Caption-size text, for a field among selects (a search clause's row). */
  dense?: boolean
  /** The magnifier inside the box's start; type defaults to "search". */
  search?: boolean
  /** Over live content with no surface under it: its own pane of glass. */
  floating?: boolean
  /** Layout for the box a search field draws (position, margin, width). */
  boxClassName?: string
}

const join = (...parts: ReadonlyArray<string | false | undefined>) => parts.filter(Boolean).join(' ')

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { look = 'field', size = 'regular', dense = false, search = false, floating = false, boxClassName, className, type, ...rest },
  ref,
) {
  if (look === 'bare') return <input ref={ref} type={type} className={join('input--bare', className)} {...rest} />
  if (look === 'inline') return <input ref={ref} type={type} className={join('input--inline', className)} {...rest} />
  if (look === 'word') return <input ref={ref} type={type} className={join('input--word', className)} {...rest} />
  const modifiers = [size === 'large' && 'input--large', dense && 'input--dense', floating && 'input--floating'] as const
  if (!search) return <input ref={ref} type={type} className={join('input', ...modifiers, className)} {...rest} />
  return (
    <span className={join('input-box', ...modifiers, boxClassName)}>
      <Icon name="search" size={16} className="input-box-icon" />
      <input ref={ref} type={type ?? 'search'} className={join('input-box-control', className)} {...rest} />
    </span>
  )
})
