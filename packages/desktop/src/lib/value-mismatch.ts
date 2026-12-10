import { FORMULA_KIND, type PrimitiveType } from '@aleph/shared'

// A value is accepted whatever the declared type, and a mismatch is reported
// as a chip. The alternative — gating the input — fought rule §10's intent
// that a value field behaves like any other block content. Moved out of
// `PropertyValueOutlineItem.tsx` for FX4 (docs/plans/fx4-formulas-in-fields.md
// 2.7), where a formula value takes no chip: its text is its formula, and its
// result is what the property holds.

/** The chip a value whose text its property's type doesn't read carries; null for none. */
export function typeMismatchLabel(propertyType: PrimitiveType | undefined, content: string, kind: string | null | undefined): string | null {
  if (!propertyType || kind === FORMULA_KIND) return null
  const trimmed = content.trim()
  if (trimmed.length === 0) return null
  switch (propertyType) {
    case 'number':
      // Number() coerces empty strings to 0 — guarded above. Locale
      // separators ("1,5") register as NaN, which matches the search
      // compiler's CAST(value AS REAL).
      return Number.isFinite(Number(trimmed)) ? null : 'Not a number'
    case 'boolean':
      return trimmed === 'true' || trimmed === 'false' ? null : 'Not true or false'
    case 'date':
    case 'free':
      return null
  }
}
