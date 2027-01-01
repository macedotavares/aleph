// The Share window's word on the nodes inside that stay private to the people in the node (docs/plans/network.md, rule
// 9; backlog #2410): a line that names them, and a switch that shares them too at the window's one Share.

import type { NodesInside } from '../hooks/useNodesInside.js'
import { Switch } from './buttons/Switch.js'

export function ShareInside({ inside, disabled }: { inside: NodesInside; disabled: boolean }) {
  const { line, label, on, setOn } = inside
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
    </div>
  )
}
