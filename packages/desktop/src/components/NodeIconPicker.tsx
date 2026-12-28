import { useEffect, useState } from 'react'
import { EmojiPanel } from './settings/EmojiPanel.js'
import { heldEmojiSet, loadEmojiSet } from '../lib/emoji-source.js'
import { rememberEmoji, untoned, type EmojiSet } from '../lib/emoji-panel.js'
import { useOwnNodeIcon } from '../contexts/NodeIconsContext.js'
import { useSetNodeIcon } from '../hooks/useSetNodeIcon.js'

interface PanelProps {
  anchorEl: HTMLElement | null
  /** The button that opened it: a press on it closes the panel. */
  trigger: HTMLElement | null
  onClose: () => void
}

/** The emoji panel for a node's icon (docs/plans/page-icons-and-covers.md): a pick sets the icon, Remove takes it away, each one undo step. An icon its tags give is theirs, so Remove shows for the node's own alone. */
export function NodeIconPicker({ blockId, ...panel }: PanelProps & { blockId: string }) {
  const setIcon = useSetNodeIcon()
  return <IconPicker {...panel} icon={useOwnNodeIcon(blockId)} onSet={(icon) => void setIcon(blockId, icon)} />
}

/** The panel for an icon, the one Settings › Workspace opens: `icon` as it is now, which offers Remove. A pick and Remove each close it. */
export function IconPicker({ icon, onSet, anchorEl, trigger, onClose }: PanelProps & { icon: string | undefined; onSet: (icon: string | null) => void }) {
  const [set, setSet] = useState<EmojiSet | null>(heldEmojiSet)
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
        onSet(picked)
      }}
      onRemove={
        icon === undefined
          ? undefined
          : () => {
              onClose()
              onSet(null)
            }
      }
    />
  )
}
