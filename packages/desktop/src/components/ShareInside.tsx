// The Share window's word on the nodes inside that stay private to the people in the node (docs/plans/network.md, rule
// 9; backlog #2410): a line that names them, and a switch that shares them too at the window's one Share. Under it,
// who has no handle and so can't be told (#2261), with a button for each node that copies a link to it.

import type { NodesInside } from '../hooks/useNodesInside.js'
import { Button } from './buttons/Button.js'
import { Switch } from './buttons/Switch.js'

export function ShareInside({
  inside,
  disabled,
  canCopy,
  copy,
}: {
  inside: NodesInside
  disabled: boolean
  /** A link can be made now, as for the window's own Copy link. */
  canCopy: boolean
  copy: (node: string) => void
}) {
  const { line, label, on, setOn, untold } = inside
  if (line === null) return null
  return (
    <div className="share-inside">
      <p>{line}</p>
      {label !== null && (
        <label className="share-inside-offer">
          <span>{label}</span>
          <Switch checked={on} onChange={setOn} label={label} disabled={disabled} />
        </label>
      )}
      {untold !== null && (
        <div className="share-inside-untold">
          <p>{untold.line}</p>
          {untold.links.map((link) => (
            <Button
              key={link.id}
              disabled={!canCopy}
              onClick={() => {
                copy(link.id)
              }}
            >
              {link.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
