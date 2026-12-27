import type { RemoteField } from '@aleph/shared'
import { GROUPS } from '../lib/remote-words.js'
import { BlockBullet } from './BlockBullet.js'
import { BlockRowShell } from './BlockRowShell.js'
import { StoredText } from './StoredText.js'

// The properties of another person's node, under its row and before the rows
// under it (docs/plans/n5-remote-nodes.md, 4.6 and D23). A published property
// is a name and its values, with no block of the reader's behind it, so there
// is no `OutlineItem` for it to be: each draws through the row's layout shell,
// `BlockRowShell`, with an inert bullet, as `SystemFieldValue` in
// `PropertyField.tsx` draws a value Aleph sets (the exception rule §10 asks to
// be written down, `docs/architecture-audit.md`). Its name stands in the
// muted ink and its values as stored text reads (`StoredText`), so a value naming
// another node of the author's is that node's reference pill. Read only, no
// stop for the arrows, and nothing on it moves (motion rule 2).

function noop(): void {
  /* a property's bullet takes no press */
}

export function RemoteFieldRows({ fields }: { fields: readonly RemoteField[] }) {
  if (fields.length === 0) return null
  return (
    <div className="remote-fields" role="group" aria-label={GROUPS.fields}>
      {fields.map((field, index) => (
        // A property has no identity but its place in the node.
        <BlockRowShell
          key={index}
          rowClassName="remote-field-row"
          bullet={<BlockBullet inert glyph="dot" hasHiddenContent={false} collapsed={false} onToggleCollapse={noop} onHoist={noop} />}
          content={
            <div className="block-editor-input remote-field">
              <span className="remote-field-name">{field.name}</span>
              {field.values.map((value, at) => (
                // The text was cleaned and cut in the main process, and the reading surfaces' renderer escapes what it draws.
                <StoredText key={at} className="remote-field-value" content={value} />
              ))}
            </div>
          }
        />
      ))}
    </div>
  )
}
