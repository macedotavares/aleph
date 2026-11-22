import { forwardRef, type ComponentPropsWithoutRef } from 'react'

// The one command button (design-system D3, a component since D138): every
// button that runs a command is this component, so one height, one corner,
// one hover and one press reach all of them. Its CSS is the "Button" block of
// primitives.css; `building-blocks.test.ts` fails when a button is drawn any
// other way (docs/plans/frontend-pass.md, part 4). Menu rows, chips and the
// app's own controls (a switch, a tab) are not command buttons: they are
// named in that test's role list.

export interface ButtonProps extends Omit<ComponentPropsWithoutRef<'button'>, 'type'> {
  /** default: surface and edge. primary: the accent, one per surface. ghost: no box until hover. danger: the danger ink. text: a word in its own ink, a wash on hover. */
  variant?: 'default' | 'primary' | 'ghost' | 'danger' | 'text'
  /** regular 28 px; small 20 px (inside a row or a field); chrome 32 px (the window's bar). */
  size?: 'regular' | 'small' | 'chrome'
  /** A glyph alone: square at the size's height. */
  iconOnly?: boolean
  /** Small, inside a field: a circle. */
  round?: boolean
  type?: 'button' | 'submit' | 'reset'
}

const join = (...parts: ReadonlyArray<string | false | undefined>) => parts.filter(Boolean).join(' ')

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', size = 'regular', iconOnly = false, round = false, type = 'button', className, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={join(
        'btn',
        variant !== 'default' && `btn--${variant}`,
        size !== 'regular' && `btn--${size}`,
        iconOnly && 'btn--icon',
        round && 'btn--round',
        className,
      )}
      {...rest}
    />
  )
})
