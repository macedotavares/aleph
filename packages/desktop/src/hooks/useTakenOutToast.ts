import { useContext, useEffect } from 'react'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { takenOutWords } from '../lib/network-words.js'
import { contentToPlainText } from '../lib/render-links.js'
import { shownText } from '../lib/shown-text.js'
import { onTakenOut } from '../lib/taken-out.js'
import { showToast } from '../lib/toast.js'
import { localDataService } from '../services/local-data-service.js'

/**
 * Says in the window's toast when a delete took a node someone shared out of
 * its last place in the outline, with Show, which opens Network, where the
 * node stays (docs/plans/network-1-people.md, 1b.2).
 */
export function useTakenOutToast(): void {
  const { navigateToSection } = useNavigationContext()
  const { subscribe } = useContext(DataVersionContext)
  useEffect(
    () =>
      onTakenOut((blockId) => {
        void localDataService.getBlock(blockId).then(
          (block) => {
            const title = shownText(block.id, contentToPlainText(block.content), subscribe, block.content)
            showToast(takenOutWords(title), [
              {
                label: 'Show',
                run: () => {
                  navigateToSection('network')
                },
              },
            ])
          },
          () => {
            /* why: a node that can't be read has no name to say, and the delete has happened. */
          },
        )
      }),
    [navigateToSection, subscribe],
  )
}
