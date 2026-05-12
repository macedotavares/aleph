import { useCallback, useEffect, useRef } from 'react'
import type { MissingRequiredProp } from '@aleph/shared'
import { useMissingRequiredProps } from '../hooks/useMissingRequiredProps.js'
import { useRequiredFieldsContext } from '../contexts/RequiredFieldsContext.js'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { formatPropertyName } from '../lib/property-display.js'

// Stage 6: inline expansion under a row when one or more required
// fields are unfilled across the block's tags. Each missing property
// gets a single-line editor (debounced save on input). The prompt
// auto-closes when the missing-list goes empty; the user can also
// dismiss it explicitly via the row's warning indicator.
//
// v1 scope: render plain text inputs that save to a freshly-created
// `block_property_values` row via `add_property_value`. Boolean
// properties are excluded server-side (always "filled"). Date /
// reference / select editors are not specialised in this prompt —
// those properties still surface as missing rows; the user can hoist
// the block to use the full BlockPropertiesSection editor for them.

export function RequiredFieldsPrompt({ blockId }: { blockId: string }) {
  const { missing, loading } = useMissingRequiredProps(blockId)
  const requiredFields = useRequiredFieldsContext()

  // Auto-close when the user fills every required field.
  useEffect(() => {
    if (!loading && missing.length === 0) {
      requiredFields.close(blockId)
    }
  }, [loading, missing.length, blockId, requiredFields])

  if (loading) return null
  if (missing.length === 0) return null

  return (
    <div className="required-fields-prompt">
      <div className="required-fields-prompt-header">
        Required fields
      </div>
      {missing.map((m) => (
        <RequiredFieldRow key={m.propertyId} blockId={blockId} missing={m} />
      ))}
    </div>
  )
}

function RequiredFieldRow({
  blockId,
  missing,
}: {
  blockId: string
  missing: MissingRequiredProp
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { bump } = useDataVersion()

  // Look up (or create) the block_properties row for this def, then
  // add a single property value row holding the typed text. The
  // value's `ref_block_id` is null for v1 — it's just text. A later
  // pass can route through a typed editor that resolves references /
  // dates / selects, matching `PropertyValueOutlineItem`.
  const commit = useCallback(async (text: string) => {
    const trimmed = text.trim()
    if (trimmed.length === 0) return
    try {
      // Ensure there's a block_properties row for (block, def). The
      // schema-seeding code already creates an empty one on addTag,
      // but defending here is cheap and handles the rare case where
      // the block was tagged before Stage 6 shipped (no required
      // flag at that time → no row check fired).
      await localDataService.setBlockProperty(
        blockId,
        formatPropertyName(missing.name),
        '',
        'tag',
      )
      // Fetch the now-current property row id so we can add a value.
      const props = await localDataService.getBlockProperties(blockId)
      const prop = props.find(p => p.propertyId === missing.propertyId)
      if (!prop) return
      await localDataService.addPropertyValue(prop.id, trimmed, null)
      bump([`properties:${blockId}`])
    } catch (err) {
      console.error('[required-fields] commit failed', err)
    }
  }, [blockId, missing.propertyId, missing.name, bump])

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => commit(value), 350)
  }, [commit])

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (saveTimer.current) {
        clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
      void commit(e.currentTarget.value)
    }
  }, [commit])

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

  return (
    <div className="required-fields-prompt-row">
      <label className="required-fields-prompt-label">
        {formatPropertyName(missing.name)}
      </label>
      <input
        ref={inputRef}
        type="text"
        className="required-fields-prompt-input"
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={`Set ${formatPropertyName(missing.name)}…`}
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
      />
    </div>
  )
}
