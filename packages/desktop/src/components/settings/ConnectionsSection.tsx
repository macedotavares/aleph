import { useEffect, useState } from 'react'
import type { ConnectionsState } from '@aleph/shared'
import { getConnections, newConnectionToken, setConnections } from '../../lib/ipc.js'
import { showToast } from '../../lib/toast.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Connections (docs/plans/mcp-and-api.md): the MCP, through which
// AI apps you set up reach the workspace, and the local API, through which
// scripts and apps on this Mac do. Each is off until you turn it on, and
// turning it on is your yes: their writes reach the workspace directly,
// each a step you can undo, recorded in the activity log, kept by History.
// This Mac's, in its preferences; one token for both.

const copy = (text: string, what: string) => void navigator.clipboard.writeText(text).then(() => showToast(`${what} copied`))

export function ConnectionsSection() {
  const [state, setState] = useState<ConnectionsState | null>(null)
  useEffect(() => {
    let live = true
    void getConnections().then((s) => live && setState(s))
    return () => {
      live = false
    }
  }, [])
  if (state === null) return null
  const set = async (patch: { mcp?: boolean; api?: boolean }) => setState(await setConnections(patch))
  return (
    <SettingsPage lead="Apps and scripts you allow read this workspace and change it directly. Each change is a step you can undo, and History keeps every version.">
      <SettingsGroup title="AI apps (MCP)" note="An app writes as itself. A node it makes names the app in its bullet’s tooltip, and a search by Origin finds every node an app wrote.">
        <SettingsRow label="Let AI apps connect" description="Claude and other apps that speak MCP, set up with the lines below.">
          <Switch checked={state.mcp} onChange={(on) => void set({ mcp: on })} label="Let AI apps connect" />
        </SettingsRow>
        {state.mcp && (
          <SettingsRow label="Set up an app" description="Paste these lines into the app's MCP settings (in Claude: Settings › Developer › Edit Config), then restart it." stacked>
            <div className="settings-connection-config">
              <pre className="settings-code">{state.mcpConfig}</pre>
              <button type="button" className="btn" onClick={() => copy(state.mcpConfig, 'The lines')}>
                Copy
              </button>
            </div>
          </SettingsRow>
        )}
      </SettingsGroup>
      <SettingsGroup title="Scripts (local API)" note="Only this Mac reaches it.">
        <SettingsRow
          label="Let scripts connect"
          description={state.apiBlocked ? `Another app on this Mac is using port ${new URL(state.apiUrl).port}. Quit it or turn its API off, then turn this on again.` : 'Over HTTP on localhost, with the token as a bearer.'}
        >
          <Switch checked={state.api && !state.apiBlocked} onChange={(on) => void set({ api: on })} label="Let scripts connect" />
        </SettingsRow>
        {state.api && !state.apiBlocked && (
          <SettingsRow label="Address" description={`GET ${state.apiUrl}/tools lists what it does; POST ${state.apiUrl}/tools/<name> does it.`}>
            <button type="button" className="btn" onClick={() => copy(state.apiUrl, 'The address')}>
              Copy
            </button>
          </SettingsRow>
        )}
      </SettingsGroup>
      {(state.mcp || state.api) && (
        <SettingsGroup title="Token">
          <SettingsRow label="Token" description="Every app and script shows it to be let in. A new one shuts out every app set up with this one.">
            <button type="button" className="btn" onClick={() => copy(state.token, 'The token')}>
              Copy
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => void newConnectionToken().then(setState)}>
              New token
            </button>
          </SettingsRow>
        </SettingsGroup>
      )}
    </SettingsPage>
  )
}
