import { Icon } from './Icon.js'
import { WINDOW_CONTROLS, type WindowControlsLook } from '../lib/platform.js'

/**
 * The window's controls, for a window the app draws itself (the settings
 * window, design-system D98 and D143): close, minimize and zoom, in the look
 * the system gives the main window. The Mac's traffic lights, 14px and 9px
 * apart, the × showing while the pointer is over the three or close has
 * focus; Windows' caption buttons, 46px wide and as tall as the title bar;
 * Linux's round ones, 24px and 13px apart, as Electron's overlay draws them on
 * the main window. Only close acts; the other two show disabled, as each
 * system draws a control that doesn't apply.
 */
export function WindowControls({ onClose, closeLabel, look = WINDOW_CONTROLS }: {
  onClose: () => void
  closeLabel: string
  look?: WindowControlsLook
}) {
  if (look === 'lights') {
    return (
      <div className="window-controls" data-look={look}>
        <button type="button" className="window-control window-control--close" onClick={onClose} aria-label={closeLabel}>
          <Icon name="dismiss" size={12} />
        </button>
        <span className="window-control" aria-hidden="true" />
        <span className="window-control" aria-hidden="true" />
      </div>
    )
  }
  // Linux draws its symbols bolder than Windows: Fluent's filled drawings.
  const filled = look === 'rounds'
  return (
    <div className="window-controls" data-look={look}>
      <span className="window-control" aria-hidden="true">
        <Icon name="subtract" size={16} filled={filled} />
      </span>
      <span className="window-control" aria-hidden="true">
        <Icon name="maximize" size={16} filled={filled} />
      </span>
      <button type="button" className="window-control window-control--close" onClick={onClose} aria-label={closeLabel}>
        <Icon name="dismiss" size={16} filled={filled} />
      </button>
    </div>
  )
}
