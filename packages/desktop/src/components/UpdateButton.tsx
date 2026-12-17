import '../styles/updates.css'
import { installUpdate, useUpdateState } from '../lib/updates.js'
import { Button } from './buttons/Button.js'

// The window's one sign of an update (docs/plans/test-releases.md): once a new
// version is downloaded, this button sits at the title bar's right end, and a
// press restarts Aleph into it. Nothing shows while a version is being found or
// downloaded; Settings › About › Updates tells the rest.

export function UpdateButton() {
  const state = useUpdateState()
  if (state.phase !== 'ready') return null
  return (
    <Button
      variant="primary"
      className="titlebar-update"
      onClick={() => void installUpdate()}
      title={`Version ${state.version} is ready. Aleph restarts to install it.`}
      data-testid="update-button"
    >
      Restart to update
    </Button>
  )
}
