import { useTypewriterScroll } from '../hooks/useTypewriterScroll.js'
import { useWritingModeCommand } from '../hooks/useWritingModeCommand.js'
import '../styles/writing-mode.css'

/** Writing mode's command (the palette, the menu, Escape) and its typewriter scroll, read from the hooks they need: within the providers they stand in. */
export function WritingModeActions() {
  useWritingModeCommand()
  useTypewriterScroll()
  return null
}
