import { Icon } from './Icon.js'

/**
 * macOS's window controls, for a window the app draws itself (the settings
 * window, design-system D98): close, minimize and zoom, the size and spacing
 * of the main window's native ones. Only close acts; the other two show
 * disabled, as macOS draws a control that doesn't apply. The × shows while
 * the pointer is over the three, or the close button has focus.
 */
export function WindowLights({ onClose, closeLabel }: { onClose: () => void; closeLabel: string }) {
  return (
    <div className="window-lights">
      <button type="button" className="window-light window-light--close" onClick={onClose} aria-label={closeLabel}>
        <Icon name="dismiss" size={12} />
      </button>
      <span className="window-light" aria-hidden="true" />
      <span className="window-light" aria-hidden="true" />
    </div>
  )
}
