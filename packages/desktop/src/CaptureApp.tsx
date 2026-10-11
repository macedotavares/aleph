import { useEffect, useMemo, type CSSProperties } from 'react'
import { CAPTURE_SHADOW_ROOM, formatDayLabel, MONTH_NAMES, type CaptureRow } from '@aleph/shared'
import { NavigationProvider } from './contexts/NavigationContext.js'
import { HistoryProvider } from './contexts/HistoryContext.js'
import { PropertyDefinitionsProvider } from './contexts/PropertyDefinitionsContext.js'
import { TagColorsProvider } from './contexts/TagColorsContext.js'
import { FileNodesProvider } from './contexts/FileNodesContext.js'
import { useOutlinerContext } from './contexts/OutlinerContext.js'
import { ExpansionDepthBoundary } from './contexts/ExpansionDepthContext.js'
import { LinkTints } from './components/LinkTints.js'
import { DayYears } from './components/DayYears.js'
import { Icon } from './components/Icon.js'
import { OutlineItem } from './components/OutlineItem.js'
import { OutlinerShell } from './components/outliner/OutlinerShell.js'
import { SectionIcon } from './components/SectionIcon.js'
import { TooltipLayer } from './components/TooltipLayer.js'
import { useDrawnCaret } from './hooks/useDrawnCaret.js'
import { useSelectionAtoms } from './hooks/useSelectionAtoms.js'
import { useCustomShortcuts } from './hooks/useCustomShortcuts.js'
import { useQuickCapture } from './hooks/useQuickCapture.js'
import type { RowGestures } from './lib/row-gestures.js'

// Quick capture's window (W2, docs/plans/tabs-and-windows.md): one real row
// at the end of today's day node, drawn by `OutlineItem` as any row is
// (rule §10), with its tags, mentions, note, task box and fields. The window
// only says when the row is done: Enter, the Add button, Escape or Cmd+W. It
// holds one row, so Shift+Enter makes none, and leaving the row keeps it as
// it is: the blank row goes when the window does. Its menu keeps what the row
// holds and Delete.

export default function CaptureApp() {
  useDrawnCaret()
  useSelectionAtoms()
  useCustomShortcuts()
  return (
    <NavigationProvider logViews={false}>
      <HistoryProvider>
        <PropertyDefinitionsProvider>
          <TagColorsProvider>
            <FileNodesProvider>
              <LinkTints />
              <DayYears />
              <CaptureBox />
              <TooltipLayer />
            </FileNodesProvider>
          </TagColorsProvider>
        </PropertyDefinitionsProvider>
      </HistoryProvider>
    </NavigationProvider>
  )
}

const noop = () => {}

/** The row menu's entries the capture offers: what the row holds, and Delete. */
const CAPTURE_MENU = new Set(['edit-label', 'add-tag', 'note', 'checkbox', 'attach-file', 'delete'])
const captureOffers = (id: string) => CAPTURE_MENU.has(id) || id.startsWith('set-field-')

function CaptureBox() {
  const { capture, shown, finish, remove } = useQuickCapture()
  const gestures = useMemo<RowGestures>(
    () => ({
      onEnter: () => finish(),
      onEnterEmpty: () => finish(),
      onShiftEnter: noop,
      onBlur: noop,
      onDelete: () => void remove(),
      menuOffers: captureOffers,
      onEditorKeyDown: (e, row) => {
        if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false
        // An open `@`, `#` or `/` menu takes Escape first: the editor closes it.
        if (row.mentionActive || row.tagActive || document.querySelector('.mention-autocomplete') !== null) return false
        e.preventDefault()
        void finish()
        return true
      },
    }),
    [finish, remove],
  )
  const now = new Date()
  const day = formatDayLabel(now.getDate(), MONTH_NAMES[now.getMonth()]!, now.getFullYear())
  return (
    <div className="capture-root" style={{ '--capture-room': `${CAPTURE_SHADOW_ROOM}px` } as CSSProperties}>
      <div className="capture-window">
        <div className="capture-where">
          <SectionIcon section="calendar" />
          <span className="capture-where-today">Today</span>
          <span>{day}</span>
        </div>
        {capture !== null && (
          <div className="capture-entry">
            <OutlinerShell collapseStorageKey={null} className="outliner capture-outline">
              <ExpansionDepthBoundary>
                <CaptureRowItem key={capture.item.block.id} capture={capture} gestures={gestures} shown={shown} />
              </ExpansionDepthBoundary>
            </OutlinerShell>
            <button
              type="button"
              className="btn btn--primary btn--icon capture-add"
              aria-label="Add to today"
              title="Add to today (Enter)"
              // The row keeps the caret until the capture ends, which saves it.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void finish()}
            >
              <Icon name="arrow_enter_left" size={20} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function CaptureRowItem({ capture, gestures, shown }: { capture: CaptureRow; gestures: RowGestures; shown: number }) {
  const { requestFocus } = useOutlinerContext()
  // Each time the window comes back to the row, the caret goes back into it.
  useEffect(() => {
    requestFocus(capture.item.block.id)
  }, [capture.item.block.id, requestFocus, shown])
  return (
    <OutlineItem
      item={capture.item}
      parentBlockId={capture.dayId}
      grandparentBlockId={capture.monthId}
      siblings={[capture.item]}
      selfIndex={0}
      ancestorIds={[capture.dayId]}
      onHoist={noop}
      calendarMeta={null}
      parentIsCalendarBlock
      rowGestures={gestures}
      decorationOverrides={{ hoistable: false }}
    />
  )
}
