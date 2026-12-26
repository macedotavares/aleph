// The dialogs a window holds once, wherever their question comes from: taken
// out of `App.tsx`, which stands at its line ceiling.

import { SharingDialogs } from './SharingDialogs.js'
import { SortOffDialog } from './SortOffDialog.js'
import { TagJoinDialog } from './TagJoinDialog.js'

export function AppDialogs() {
  return (
    <>
      <SortOffDialog />
      <TagJoinDialog />
      <SharingDialogs />
    </>
  )
}
