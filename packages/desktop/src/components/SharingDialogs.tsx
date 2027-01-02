// The sharing windows and what they need that outlives them
// (docs/plans/shared-node.md, step 9), mounted once in the app: Share…, Join,
// the palette's "Join a shared node…", a link to a shared node opened outside the
// app, the page a joined node opens as, the state Share… is offered by, the
// line that says a node became view only as someone typed in it, the one that
// says a node is no longer shared with them, and the question before a node's
// sharing ends.
// All of it is off where identity is, as sharing is, which the window knows
// from its start: mounted at the window's open, it asks the main process
// nothing (the shared nodes and the requests come from the window's store).

import { useEffect, useRef } from 'react'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { identityAvailable } from '../hooks/useIdentity.js'
import { useJoinLanding } from '../hooks/useJoinDialog.js'
import { useShareStateUpkeep } from '../hooks/useShareState.js'
import { useEndedNotice, useViewOnlyNotice } from '../hooks/useViewOnlyNotice.js'
import { useProvideActions } from '../lib/action-registry.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { arriveByLink, closeSharingDialog, openJoin, provideNodeOpener, useSharingDialog } from '../lib/sharing-dialogs.js'
import { JOIN_PALETTE } from '../lib/sharing-words.js'
import { EndSharingDialog } from './EndSharingDialog.js'
import { JoinDialog } from './JoinDialog.js'
import { ShareDialog } from './ShareDialog.js'

export function SharingDialogs() {
  const on = identityAvailable()
  const dialog = useSharingDialog()
  const { jumpToBlock, nodeBecame } = useNavigationContext()
  useShareStateUpkeep(on)
  useViewOnlyNotice()
  useEndedNotice({
    open: (copy) => {
      void jumpToBlock(copy, 'link')
    },
    // Every place on a node that ended, or on a row in it, goes to the copy, or where none was kept to Network or its section's page.
    follow: ({ node, copy }) => {
      nodeBecame(node, copy)
    },
  })
  const goTo = (node: string) => {
    closeSharingDialog()
    void jumpToBlock(node, 'link')
  }
  useJoinLanding(on, goTo)
  // The opener outlives a render, and what it calls is the last one's.
  const going = useRef(goTo)
  going.current = goTo
  useEffect(
    () =>
      provideNodeOpener((node) => {
        going.current(node)
      }),
    [],
  )
  // Heard from the start: a link can arrive before the identity has been read, and waits in the store.
  useEffect(() => shareIpc.onJoinLink((link) => void arriveByLink(link)), [])
  useProvideActions('sharing', () =>
    on
      ? [
          {
            id: 'app.join-shared',
            name: JOIN_PALETTE,
            group: 'App',
            run: () => {
              openJoin()
            },
          },
        ]
      : [],
  )
  if (!on || dialog === null) return null
  if (dialog.kind === 'end')
    return (
      <EndSharingDialog
        key={`${dialog.how}:${dialog.node}`}
        asked={dialog}
        onClose={closeSharingDialog}
        // A leave the person chose has no notice, so the window that asked goes on from here as a notice would have it.
        onLeft={(copy) => {
          nodeBecame(dialog.node, copy)
        }}
      />
    )
  return dialog.kind === 'share' ? (
    <ShareDialog key={dialog.node} nodeId={dialog.node} onClose={closeSharingDialog} />
  ) : (
    <JoinDialog key={dialog.link} link={dialog.link} onOpen={goTo} onClose={closeSharingDialog} />
  )
}
