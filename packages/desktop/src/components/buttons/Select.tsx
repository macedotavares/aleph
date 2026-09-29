import type { ComponentPropsWithoutRef } from 'react'
import { Icon } from '../Icon.js'

/**
 * A native select with Fluent's chevron beside it. The platform's arrow can't
 * be recoloured and a select can't hold an icon, so the chevron is drawn over
 * the select's right padding and lets clicks through (design-system D31).
 */
export function Select(props: ComponentPropsWithoutRef<'select'>) {
  return (
    <span className="select-control">
      <select {...props} />
      <Icon name="chevron_down" size={12} className="select-control-chevron" />
    </span>
  )
}
