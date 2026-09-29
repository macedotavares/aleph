import type { PrimitiveType } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { resolveOptions } from './property-options.js'

/** One entry in a property clause's value picker (O2b). */
export interface PropertyValueEntry {
  /** The value's text as stored and matched (may hold link syntax). */
  text: string
  /** How many live blocks carry it — what picking it returns. */
  count: number
  /** Declared in the property's Options, used or not. */
  isOption: boolean
}

/**
 * The property's Options, in their order, then every other value in use,
 * most used first. Each carries its count; an option nobody uses has 0.
 *
 * Both halves are keyed by text, the way a picked value matches, so a
 * value in use that equals an option is folded into it.
 */
export async function loadPropertyValueEntries(
  propertyId: string,
  type: PrimitiveType | undefined,
): Promise<PropertyValueEntry[]> {
  const [options, counts] = await Promise.all([
    resolveOptions(propertyId, type),
    localDataService.getPropertyValueCounts(propertyId),
  ])
  const countByText = new Map(counts.map((c) => [c.text, c.count]))
  const out: PropertyValueEntry[] = []
  const seen = new Set<string>()
  for (const o of options) {
    const text = o.block.block.content
    if (text.trim() === '' || seen.has(text)) continue
    seen.add(text)
    out.push({ text, count: countByText.get(text) ?? 0, isOption: true })
  }
  for (const c of counts) {
    if (seen.has(c.text)) continue
    seen.add(c.text)
    out.push({ text: c.text, count: c.count, isOption: false })
  }
  return out
}
