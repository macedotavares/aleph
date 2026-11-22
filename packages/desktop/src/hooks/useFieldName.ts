import { contentToPlainText } from '../lib/render-links.js'
import { useBlock } from './useBlock.js'

/**
 * A field's name, as a view names it (V1, docs/plans/views.md): its
 * definition's text, "a property" while it has none, '' for no field. Read off
 * the block, so a field in the trash keeps its name.
 */
export function useFieldName(id: string | null): string {
  const { block } = useBlock(id ?? '')
  return id === null ? '' : contentToPlainText(block?.content ?? '').trim() || 'a property'
}
