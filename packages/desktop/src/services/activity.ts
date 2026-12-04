// The activity log's reports: sent and forgotten. The log is a convenience,
// so a report that fails costs nothing.

import type { ActivityReport } from '@aleph/shared'
import { localDataService } from './local-data-service.js'

export function reportActivity(report: ActivityReport): void {
  void localDataService.recordActivityEvent(report).catch(() => {
    /* why: an activity report that can't be sent is dropped; reporting never raises. */
  })
}
