// A button that asks where in the outline something goes, with the picker of
// Move to… (docs/plans/network.md): a node someone shared, a copy of one, and
// a node someone made public are each put where the person picks.

import { useState } from 'react'
import { Button } from './buttons/Button.js'
import { MoveToPicker } from './picker/MoveToPicker.js'

interface PlaceButtonProps {
  label: string
  /** What the picker's empty field says. */
  field: string
  /** The nodes the picker leaves out: a node can't go under itself. */
  nodes?: string[]
  disabled?: boolean
  onPick: (under: string) => void
}

const NONE: string[] = []

export function PlaceButton({ label, field, nodes = NONE, disabled = false, onPick }: PlaceButtonProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <Button
        variant="text"
        disabled={disabled}
        onClick={(e) => {
          setAnchor(e.currentTarget)
        }}
      >
        {label}
      </Button>
      {anchor !== null && (
        <MoveToPicker
          anchorEl={anchor}
          blockIds={nodes}
          parentId={null}
          placeholder={field}
          onMove={onPick}
          onClose={() => {
            setAnchor(null)
          }}
        />
      )}
    </>
  )
}
