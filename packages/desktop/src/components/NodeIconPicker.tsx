import { useEffect, useState } from 'react'
import { EmojiPanel } from './settings/EmojiPanel.js'
import { heldEmojiSet, loadEmojiSet } from '../lib/emoji-source.js'
import { rememberEmoji, untoned, type EmojiSet } from '../lib/emoji-panel.js'
import { useNodeIcon } from '../contexts/NodeIconsContext.js'
import { useSetNodeIcon } from '../hooks/useSetNodeIcon.js'

/**
 * The emoji panel for a node's icon (docs/plans/page-icons-and-covers.md),
 * the one Settings › Workspace opens: a pick sets the icon, Remove takes it
 * away, each one undo step, and either closes the panel.
 */
export function NodeIconPicker({
  blockId,
  anchorEl,
  trigger,
  onClose,
}: {
  blockId: string
  anchorEl: HTMLElement | null
  /** The button that opened it: a press on it closes the panel. */
  trigger: HTMLElement | null
  onClose: () => void
}) {
  const [set, setSet] = useState<EmojiSet | null>(heldEmojiSet)
  const icon = useNodeIcon(blockId)
  const setIcon = useSetNodeIcon()
  useEffect(() => {
    let live = true
    if (set === null) {
      void loadEmojiSet().then((loaded) => {
        if (live) setSet(loaded)
      })
    }
    return () => {
      live = false
    }
  }, [set])
  if (set === null) return null
  return (
    <EmojiPanel
      set={set}
      anchorEl={anchorEl}
      trigger={trigger}
      onClose={onClose}
      onPick={(picked) => {
        onClose()
        rememberEmoji(untoned(set, picked))
        void setIcon(blockId, picked)
      }}
      onRemove={
        icon === undefined
          ? undefined
          : () => {
              onClose()
              void setIcon(blockId, null)
            }
      }
    />
  )
}
