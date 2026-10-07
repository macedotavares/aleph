// The walk log's reports (TR2, docs/plans/trails.md): sent and forgotten.
// The log is a convenience, so a report that fails costs nothing.

import type { WalkReport } from '@aleph/shared'
import { localDataService } from './local-data-service.js'

export function reportWalk(report: WalkReport): void {
  void localDataService.recordWalkEvent(report).catch(() => {})
}
