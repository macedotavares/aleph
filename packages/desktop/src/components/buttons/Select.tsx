import type { ComponentPropsWithoutRef } from 'react'
import { Icon } from '../Icon.js'

/**
 * A native select with Fluent's chevron beside it. The platform's arrow can't
 * be recoloured and a select can't hold an icon, so the chevron is drawn over
 * the select's right padding and lets clicks through (design-system D31).
 * Every dropdown is this component and takes the `.select` look from it
 * (D139): 28px, caption size, the field's focus edge; a caller's class sets
 * layout alone. `building-blocks.test.ts` fails on a `<select>` written by hand.
 */
export function Select({ className, ...rest }: ComponentPropsWithoutRef<'select'>) {
  return (
    <span className="select-control">
      <select className={className ? `select ${className}` : 'select'} {...rest} />
      <Icon name="chevron_down" size={12} className="select-control-chevron" />
    </span>
  )
}
