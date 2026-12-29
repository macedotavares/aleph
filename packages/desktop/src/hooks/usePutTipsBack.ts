// The tips again (#72, docs/plans/tips-again.md): Settings › Workspace puts
// the tips Aleph ships with back in the Notebook, under one row, as a paste
// of the template's rows. One step ⌘Z takes back; the row's page opens.

import { useCallback, useState } from 'react'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { historyStore } from '../services/history/history-store.js'
import { workspaceService } from '../services/workspace-service.js'
import { bridgeBump } from '../services/data-version-bridge.js'
import { identityAvailable } from './useIdentity.js'

/** Idle; working, while the paste runs; failed, when it was refused. */
export type TipsBackState = 'idle' | 'working' | 'failed'

/**
 * Puts the tips back under a row titled `title`, at the end of the Notebook,
 * then calls `onDone` and opens the row's page. Each press makes a fresh copy.
 */
export function usePutTipsBack(title: string, onDone: () => void): { state: TipsBackState; putBack: () => Promise<void> } {
  const { jumpToBlock } = useNavigationContext()
  const [state, setState] = useState<TipsBackState>('idle')
  const putBack = useCallback(async () => {
    setState('working')
    try {
      const text = await workspaceService.tipsText(title, identityAvailable())
      const pasted = await historyStore.batch('paste-rows', () =>
        localDataService.pasteRows({ target: { kind: 'end', parentId: HOME_BLOCK_ID }, payload: null, text }),
      )
      bridgeBump()
      const tips = pasted.rows[0]
      if (tips === undefined) throw new Error('the paste made no row')
      setState('idle')
      onDone()
      await jumpToBlock(tips.blockId, 'link')
    } catch (err) {
      console.warn('[tips] not put back:', err)
      setState('failed')
    }
  }, [title, onDone, jumpToBlock])
  return { state, putBack }
}
