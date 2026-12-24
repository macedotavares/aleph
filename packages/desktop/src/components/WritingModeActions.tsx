import { useWritingModeCommand } from '../hooks/useWritingModeCommand.js'
import '../styles/writing-mode.css'

/** Writing mode's command (the palette, the menu, Escape), read from the hooks it needs: within the providers they stand in. */
export function WritingModeActions() {
  useWritingModeCommand()
  return null
}
