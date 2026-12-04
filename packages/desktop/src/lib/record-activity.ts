// Settings › Storage's Record activity, held once for the window: the row
// and the palette's action (`lib/settings-catalog.ts`) read and set the
// same value. The main process keeps it; null until it has answered.

import { useEffect, useSyncExternalStore } from 'react'
import { localDataService } from '../services/local-data-service.js'

let held: boolean | null = null
let asked = false
const listeners = new Set<() => void>()
const tell = () => {
  for (const listener of listeners) listener()
}

function ask(): void {
  if (asked) return
  asked = true
  localDataService
    .getRecordActivity()
    .then((on) => {
      held = on
      tell()
    })
    .catch(() => {
      asked = false
    })
}

/** Whether activity is recorded, null until the main process has said. */
export function useRecordActivity(): boolean | null {
  useEffect(ask, [])
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => held,
  )
}

export function setRecordActivity(on: boolean): void {
  held = on
  tell()
  void localDataService.setRecordActivity(on).catch((e: unknown) => {
    console.error('[activity] switching the activity record failed', e)
  })
}
