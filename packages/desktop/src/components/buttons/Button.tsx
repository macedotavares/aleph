import { forwardRef, type ComponentPropsWithoutRef } from 'react'

// The one command button (design-system D3, a component since D138): every
// button that runs a command is this component, so one height, one corner,
// one hover and one press reach all of them. Its CSS is the "Button" block of
// primitives.css; `building-blocks.test.ts` fails when a button is drawn any
// other way (docs/plans/frontend-pass.md, part 4). Menu rows, chips and the
// app's own controls (a switch, a tab) are not command buttons: they are
// named in that test's role list. One pressed look reaches every toggle
// through `pressed`.

export interface ButtonProps extends Omit<ComponentPropsWithoutRef<'button'>, 'type'> {
  /** default: surface and edge. primary: the accent, one per surface. ghost: no box until hover. danger: the danger ink. text: a word in its own ink, a wash on hover. */
  variant?: 'default' | 'primary' | 'ghost' | 'danger' | 'text'
  /** regular 28 px; small 20 px (inside a row or a field); chrome 32 px (the window's bar). */
  size?: 'regular' | 'small' | 'chrome'
  /** A glyph alone: square at the size's height. */
  iconOnly?: boolean
  /** Small, inside a field: a circle. */
  round?: boolean
  /** A toggle's state (D146): true draws it pressed, the accent on its wash. It sets aria-pressed, unless the caller passes aria-expanded (a toggle that shows a panel says so by that alone). Left out on a button that is no toggle. */
  pressed?: boolean | undefined
  type?: 'button' | 'submit' | 'reset'
}

const join = (...parts: ReadonlyArray<string | false | undefined>) => parts.filter(Boolean).join(' ')

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', size = 'regular', iconOnly = false, round = false, pressed, type = 'button', className, ...rest },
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
        pressed === true && 'btn--pressed',
        className,
      )}
      aria-pressed={pressed === undefined || rest['aria-expanded'] !== undefined ? undefined : pressed}
      {...rest}
    />
  )
})
