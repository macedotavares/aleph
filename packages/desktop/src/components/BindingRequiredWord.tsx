import { displayTagName } from '@aleph/shared'
import { useCallback } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useTagProperties } from '../hooks/useTagProperties.js'
import { localDataService } from '../services/local-data-service.js'
import { historyStore } from '../services/history/index.js'

// `required`, as a word on the binding row (decision #7).
//
//   ◇ due-date · required
//   ◇ priority · optional
//
// It replaced a right-aligned `!` / `∘` chip, which is the "cryptic symbols
// on the right of the row" the program opened on. The word IS the
// affordance: click it to flip.
//
// It lives on the BINDING rather than on the definition because `required`
// is per-(tag, property) — `due-date` can be required on #task and optional
// on #project — so it only means anything inside a tag's `Fields` container,
// which is the one place a definition row knows its tag.
export function BindingRequiredWord({
  tag,
  propertyId,
}: {
  tag: string
  propertyId: string
}) {
  const { properties } = useTagProperties(tag)
  const { bump } = useDataVersion()
  const binding = properties.find(p => p.propertyId === propertyId)

  const toggle = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation()
      if (!binding) return
      const next = !binding.required
      await localDataService.updateTagPropertyRequired(tag, propertyId, next)
      historyStore.run({
        kind: 'setTagPropertyRequired',
        tag,
        propertyId,
        before: binding.required,
        after: next,
      }, propertyId)
      // Global, not a topic: `useTagProperties` subscribes to the global
      // version, so a topic-scoped bump wrote the flag and never re-read it.
      bump()
    },
    [binding, tag, propertyId, bump],
  )

  if (!binding) return null
  const required = binding.required

  return (
    <button
      type="button"
      className={`binding-required-word${required ? ' is-required' : ''}`}
      onClick={(e) => {
        void toggle(e)
      }}
      onMouseDown={(e) => { e.stopPropagation() }}
      aria-pressed={required}
      title={
        required
          ? `Required on ${displayTagName(tag)}. Click to make it optional.`
          : `Optional on ${displayTagName(tag)}. Click to make it required.`
      }
    >
      {required ? 'required' : 'optional'}
    </button>
  )
}
