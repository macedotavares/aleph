import { DAYS_BLOCK_ID, calendarLabel } from '@aleph/shared'
import { useBlock } from './useBlock.js'
import type { AppView } from '../contexts/NavigationContext.js'
import { blockTitleText } from '../lib/render-links.js'
import { SECTION_LABELS } from '../lib/sections.js'
import { calendarLevelAt } from '../lib/calendar.js'

// A tab's name (W1) and the side pane's (W3, docs/plans/tabs-and-windows.md).

/**
 * A view's name: its section's, its page's title (a day as "Friday, 9
 * October"), or an answer's two ends ("Carolina Pires → Duarte Vaz").
 */
export function useViewTitle(view: AppView): string {
  const blockId = view.type === 'block' ? view.blockId : view.type === 'connect' ? view.from : ''
  const { block } = useBlock(blockId)
  const { block: toBlock } = useBlock(view.type === 'connect' ? view.to : '')
  if (view.type === 'section') return view.section === 'calendar' ? 'Today' : SECTION_LABELS[view.section]
  if (view.type === 'connect') {
    const title = (b: typeof block) => (b ? blockTitleText(b) : '').trim() || 'Untitled'
    return `${title(block)} → ${title(toBlock)}`
  }
  const level = view.rootId === DAYS_BLOCK_ID ? calendarLevelAt(view.hoistStack.length) : null
  const calendar = level !== null && block ? calendarLabel(level, block.content) : null
  return calendar ?? ((block ? blockTitleText(block) : '').trim() || 'Untitled')
}
