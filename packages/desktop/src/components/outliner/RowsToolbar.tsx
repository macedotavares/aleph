import { useMemo, useState } from 'react'
import { useOutlinerContext } from '../../contexts/OutlinerContext.js'
import { useSelectionContext, type SelectionActions } from '../../contexts/SelectionContext.js'
import { catalogAction } from '../../lib/action-catalog.js'
import { formatKeys } from '../../lib/actions.js'
import type { RowsModel } from '../../lib/visible-rows.js'
import { useTickSelected } from '../../hooks/useTickSelected.js'
import { FloatingToolbar, ToolbarButton, ToolbarRule, type ToolbarAnchor, type ToolbarIcon } from '../FloatingToolbar.js'
import { MoveToPicker } from '../picker/MoveToPicker.js'

/**
 * The rows' toolbar (backlog #112, docs/plans/rows-toolbar.md): over two or
 * more selected rows, on the floating toolbar's surface (D86), the buttons
 * for what a selection already does by its keys and its menu: Move to…,
 * Duplicate, Indent, Outdent, Tick done while a selected row is an open
 * task, and Delete. Each runs the selection's own write, one undo step. It
 * stays away while a sweep or a drag runs (`busy`), and gives way to Move
 * to…'s picker.
 */
export function RowsToolbar({ busy }: { busy: boolean }) {
  const { selectedIds } = useSelectionContext()
  const [moving, setMoving] = useState<HTMLElement | null>(null)
  if (selectedIds.size < 2 && moving === null) return null
  if (moving !== null)
    return (
      <MoveSelection
        anchorEl={moving}
        onClose={() => {
          setMoving(null)
        }}
      />
    )
  if (busy) return null
  return <Toolbar keys={selectedIds} onMoveTo={setMoving} />
}

/** The first selected row on screen: a row the window leaves out has no element. */
function firstShown(rows: RowsModel, keys: ReadonlySet<string>): HTMLElement | null {
  return rows.visible().find((r) => keys.has(r.key) && r.el.isConnected)?.el ?? null
}

/** The selected rows' open tasks, each block once. */
function openTasks(rows: RowsModel, keys: ReadonlySet<string>): string[] {
  const ids = new Set<string>()
  for (const row of rows.known()) {
    if (keys.has(row.key) && row.blockId !== null && row.propertyValueId === null && row.task === 'todo') ids.add(row.blockId)
  }
  return [...ids]
}

interface Spec {
  id: string
  icon: ToolbarIcon
  /** The keys that run it on a selection (`useSelectionActions`). */
  keys?: string
}

const MOVE_TO: Spec = { id: 'row.move-to', icon: 'folder_arrow_right' }
const DUPLICATE: Spec = { id: 'row.duplicate', icon: 'square_multiple', keys: 'Mod+D' }
const INDENT: Spec = { id: 'row.indent', icon: 'text_indent_increase_ltr', keys: 'Tab' }
const OUTDENT: Spec = { id: 'row.outdent', icon: 'text_indent_decrease_ltr', keys: 'Shift+Tab' }

function Toolbar({ keys, onMoveTo }: { keys: ReadonlySet<string>; onMoveTo: (at: HTMLElement) => void }) {
  const { rows } = useOutlinerContext()
  const { actionsRef } = useSelectionContext()
  const tick = useTickSelected()
  // A row that left the page hands the toolbar to the next one shown.
  const [, setGone] = useState(0)
  const at = firstShown(rows, keys)
  const anchor = useMemo<ToolbarAnchor | null>(
    () => (at === null ? null : { contextElement: at, getBoundingClientRect: () => at.getBoundingClientRect() }),
    [at],
  )
  // Ticked here, the button goes at once for this selection: the rows'
  // facts catch up a render later.
  const [tickedFor, setTickedFor] = useState<ReadonlySet<string> | null>(null)
  if (anchor === null || at === null) return null
  const ticks = tickedFor !== keys && openTasks(rows, keys).length > 0

  const button = (spec: Spec, onRun: () => void, name = catalogAction(spec.id)?.name.replace(/…$/u, '') ?? spec.id) => (
    <ToolbarButton icon={spec.icon} name={name} keys={spec.keys === undefined ? undefined : formatKeys(spec.keys)} action={spec.id} onRun={onRun} />
  )
  const act = (run: (a: SelectionActions) => Promise<void>) => () => {
    const actions = actionsRef.current
    if (actions !== null) void run(actions)
  }

  return (
    <FloatingToolbar
      anchor={anchor}
      label="Rows"
      onGone={() => {
        setGone((n) => n + 1)
      }}
    >
      {button(MOVE_TO, () => {
        onMoveTo(at)
      })}
      {button(
        DUPLICATE,
        act((a) => a.duplicateSelected()),
      )}
      {button(
        INDENT,
        act((a) => a.indentSelected()),
      )}
      {button(
        OUTDENT,
        act((a) => a.outdentSelected()),
      )}
      {ticks && (
        <ToolbarButton
          icon="checkmark"
          name="Tick done"
          action="selection.tick-done"
          onRun={() => {
            setTickedFor(keys)
            // The facts read again at the press: a Cmd+Enter since may have ticked some.
            void tick(openTasks(rows, keys))
          }}
        />
      )}
      <ToolbarRule />
      {button(
        { id: 'row.delete', icon: 'delete', keys: 'Backspace' },
        act((a) => a.deleteSelected()),
        'Delete',
      )}
    </FloatingToolbar>
  )
}

/** Move to…'s picker in the toolbar's place, as the row menu's Move N blocks to… opens it. */
function MoveSelection({ anchorEl, onClose }: { anchorEl: HTMLElement; onClose: () => void }) {
  const { actionsRef } = useSelectionContext()
  const [blockIds] = useState(() => actionsRef.current?.selectedBlockIds() ?? [])
  return (
    <MoveToPicker
      anchorEl={anchorEl}
      blockIds={blockIds}
      parentId={null}
      onClose={onClose}
      onMove={(destinationId) => {
        actionsRef.current?.moveSelectedTo(destinationId).catch((err: unknown) => {
          console.error('move to… refused', err)
        })
      }}
    />
  )
}
