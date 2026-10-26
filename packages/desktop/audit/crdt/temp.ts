// Folders a measure makes in the temp folder, removed when its process
// exits: a run at a million blocks left gigabytes of bucket snapshots there.
// A folder the caller names (`--keep`) stays.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const made: string[] = []
process.on('exit', () => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true })
})

/** A new folder in the temp folder, gone when the process exits. */
export function tempFolder(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  made.push(dir)
  return dir
}
