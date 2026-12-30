import { runNodeExport, type PageExport } from '../lib/print-page.js'
import type { LineIcon } from '../lib/line-icon.js'
import { ContextMenu } from './ContextMenu.js'
import { MenuEntry } from './MenuEntry.js'

/** The File menu's kinds, by its names (`electron/main/menu.ts`). */
const KINDS: ReadonlyArray<{ kind: PageExport; icon: LineIcon; label: string }> = [
  { kind: 'print', icon: 'print', label: 'Print…' },
  { kind: 'pdf', icon: 'document_pdf', label: 'Export as PDF…' },
  { kind: 'markdown', icon: 'markdown', label: 'Export as Markdown…' },
  { kind: 'word', icon: 'document_text', label: 'Export as Word…' },
]

/** What a node's row menu's Export… opens, where the menu stood: each acts on that node and what's under it (#2215). */
export function ExportMenu({ x, y, blockId, onClose }: { x: number; y: number; blockId: string; onClose: () => void }) {
  return (
    <ContextMenu x={x} y={y} onClose={onClose} className="block-context-menu export-menu">
      {KINDS.map(({ kind, icon, label }) => (
        <MenuEntry
          key={kind}
          icon={icon}
          onRun={() => {
            onClose()
            void runNodeExport(kind, blockId)
          }}
        >
          {label}
        </MenuEntry>
      ))}
    </ContextMenu>
  )
}
