import type { ComponentPropsWithoutRef, ReactNode } from 'react'

// The one empty state (design-system D2, a component since D140): the line a
// list or a page shows when it has nothing, or is still reading. `page` is the
// body size on a page's own ground; `list` is the caption size inside a menu,
// a picker or a panel. Both are the faint ink. It has no motion of its own: it
// arrives and leaves with its list (docs/plans/frontend-pass.md). A caller
// keeps its own class for layout and for the specs that find it.
// `building-blocks.test.ts` fails on a `-empty` or `-none` class drawn by hand.

export interface EmptyStateProps extends ComponentPropsWithoutRef<'div'> {
  /** page: body size on a page. list: caption size inside a menu, picker or panel. */
  size?: 'page' | 'list'
  /** A button or link under the words, when there is something to do about it. */
  action?: ReactNode
}

export function EmptyState({ size = 'page', action, className, children, ...rest }: EmptyStateProps) {
  return (
    <div className={['empty-state', size === 'list' && 'empty-state--list', className].filter(Boolean).join(' ')} {...rest}>
      {children}
      {action}
    </div>
  )
}
