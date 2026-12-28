import { useRef } from 'react'
import type { PropertyDefinition, SelectionFacts } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

/**
 * The selected blocks' tags and properties for the rows' toolbar's pickers
 * (backlog #112): read once, in one call, at the picker's first load; every
 * property's definition, for Set property's list (#2143); and the tag names
 * that match what is typed, for Add tag.
 */
export function useSelectionFacts(blockIds: readonly string[]): {
  facts: () => Promise<SelectionFacts>
  definitions: () => Promise<PropertyDefinition[]>
  findTags: (query: string) => Promise<string[]>
} {
  const read = useRef<Promise<SelectionFacts> | null>(null)
  const defs = useRef<Promise<PropertyDefinition[]> | null>(null)
  const facts = () => (read.current ??= localDataService.selectionFacts([...blockIds]))
  const definitions = () => (defs.current ??= localDataService.getPropertyDefinitions())
  return { facts, definitions, findTags: (query) => localDataService.searchTags(query) }
}
