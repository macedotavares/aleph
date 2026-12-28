// A person on one line: a disc with their initial, their name, and their
// full handle after it, as the Share window and Network draw everyone.

import type { ReactNode } from 'react'

export function PersonLine({
  name,
  handle,
  note,
  children,
}: {
  name: string
  handle?: string | null | undefined
  note?: string | undefined
  children?: ReactNode
}) {
  return (
    <span className="person-line">
      <span className="person-disc" aria-hidden="true">
        {(Array.from(name.replace(/^@/, ''))[0] ?? '?').toLocaleUpperCase()}
      </span>
      <span className="person-words">
        <span className="person-name">
          {name}
          {note !== undefined && <span className="person-note"> {note}</span>}
        </span>
        {handle != null && <span className="person-handle">{handle}</span>}
      </span>
      {children}
    </span>
  )
}
