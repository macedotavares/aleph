import { DAYS_BLOCK_ID, MONTH_NAMES, formatDayLabel } from '@aleph/shared'
import { useBlock } from './useBlock.js'
import type { AppView } from '../contexts/NavigationContext.js'
import { blockTitleText } from '../lib/render-links.js'
import { SECTION_LABELS } from '../lib/sections.js'

// A tab's name (W1) and the side pane's (W3, docs/plans/tabs-and-windows.md).

/** A view's name: its section's, or its page's title (a day as "Friday, 9 October"). */
export function useViewTitle(view: AppView): string {
  const blockId = view.type === 'block' ? view.blockId : ''
  const stack = view.type === 'block' ? view.hoistStack : []
  const isDay = view.type === 'block' && view.rootId === DAYS_BLOCK_ID && stack.length === 3
  const { block } = useBlock(blockId)
  const { block: year } = useBlock(isDay ? stack[1]! : '')
  const { block: month } = useBlock(isDay ? stack[2]! : '')
  if (view.type === 'section') return view.section === 'calendar' ? 'Today' : SECTION_LABELS[view.section]
  if (view.type !== 'block') return ''
  if (isDay && block && year && month && /^\d+$/.test(block.content.trim()) && MONTH_NAMES.includes(month.content.trim())) {
    return formatDayLabel(parseInt(block.content, 10), month.content.trim(), parseInt(year.content, 10))
  }
  return (block ? blockTitleText(block) : '').trim() || 'Untitled'
}
