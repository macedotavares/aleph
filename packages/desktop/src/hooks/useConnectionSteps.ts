import { useEffect } from 'react'
import { onConnectionStep } from '../lib/ipc.js'
import { historyStore } from '../services/history/index.js'

/**
 * Each write a connection you turned on makes (the MCP, the API;
 * docs/plans/mcp-and-api.md) becomes a step of this window's undo, named for
 * its app ("Claude: 3 rows under Reunião"). What it changed lands with its
 * change set, as any write's does.
 */
export function useConnectionSteps(): void {
  useEffect(
    () =>
      onConnectionStep((step) => {
        historyStore.record(step.label, [{ kind: 'connectionStep', step }], null)
      }),
    [],
  )
}
