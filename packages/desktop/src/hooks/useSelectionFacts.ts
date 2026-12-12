import { useRef } from 'react'
import type { SelectionFacts } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

/**
 * The selected blocks' tags and properties for the rows' toolbar's pickers
 * (backlog #112): read once, in one call, at the picker's first load, and the tag
 * names that match what is typed, for Add tag.
 */
export function useSelectionFacts(blockIds: readonly string[]): { facts: () => Promise<SelectionFacts>; findTags: (query: string) => Promise<string[]> } {
  const read = useRef<Promise<SelectionFacts> | null>(null)
  const facts = () => (read.current ??= localDataService.selectionFacts([...blockIds]))
  return { facts, findTags: (query) => localDataService.searchTags(query) }
}
