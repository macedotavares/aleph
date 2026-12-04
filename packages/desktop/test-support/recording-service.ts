// A data service that records each call an undo or a redo sends (history's
// tests: history-store, history-cancel, text-edit-coalesce), so a case reads
// the writes a step makes and none of the store's insides.

import type { LocalDataService } from '../src/services/local-data-service.js'

export interface Recorder {
  service: LocalDataService
  calls: Array<{ method: string; args: unknown[] }>
}

/**
 * A service that answers each call with what `answer` gives for it (nothing,
 * by default) and records it. The step's span for the activity log is no write
 * it replays, so it is not recorded.
 */
export function recordingService(answer: (method: string, args: unknown[], calls: Recorder['calls']) => unknown = () => undefined): Recorder {
  const calls: Recorder['calls'] = []
  const service = new Proxy({} as LocalDataService, {
    get(_, prop) {
      const method = String(prop)
      if (method === 'recordActivityEvent') return () => Promise.resolve()
      return (...args: unknown[]) => {
        calls.push({ method, args })
        return Promise.resolve(answer(method, args, calls))
      }
    },
  })
  return { service, calls }
}
