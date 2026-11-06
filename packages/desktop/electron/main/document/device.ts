// This computer, as a device of the workspace (EA13, docs/plans/ea13-devices-in-sync.md,
// §1): an id made at its first open of the workspace and kept in app data
// (`workspaces/<key>/device.json`), with the computer's name as its system
// shows it (on a Mac, System Settings › General › Sharing; elsewhere, the
// host's name). And the Loro peer each process that writes the
// document takes at each start: two writers with one peer corrupt a
// document, and the backlog script runs beside a running Aleph.

import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'

export interface DeviceIdentity {
  id: string
  name: string
}

/** The computer's name: a Mac's as Sharing shows it, any other's its host's; null when a Mac's can't be read now. */
function computerName(): string | null {
  if (process.platform === 'darwin') {
    try {
      const name = execFileSync('/usr/sbin/scutil', ['--get', 'ComputerName'], { encoding: 'utf8', timeout: 2000 }).trim()
      return name === '' ? hostName() : name
    } catch {
      // Not read now (a busy Mac's first open timed out on it, EA13d).
      return null
    }
  }
  return hostName()
}

const hostName = () => hostname().replace(/\.local$/u, '')

/**
 * This device for the workspace whose index lives in `dir`: read, or made
 * at its first open. Its name is read again at each open, so it follows the
 * computer's renames, and a read that fails keeps the last one.
 */
export function deviceIdentity(dir: string): DeviceIdentity {
  const path = join(dir, 'device.json')
  let read: Partial<DeviceIdentity> = {}
  try {
    read = JSON.parse(readFileSync(path, 'utf8')) as Partial<DeviceIdentity>
  } catch {
    // Its first open.
  }
  const id = typeof read.id === 'string' ? read.id : randomUUID()
  const name = computerName() ?? (typeof read.name === 'string' ? read.name : hostName())
  if (id !== read.id || name !== read.name) writeFileSync(path, `${JSON.stringify({ id, name }, null, 2)}\n`)
  return { id, name }
}

/** The platform's own word for the computer you're on (EA13c, Platforms). */
export function thisComputerWord(): string {
  return process.platform === 'darwin' ? 'This Mac' : process.platform === 'win32' ? 'This PC' : 'This computer'
}

/** A peer of this process's own: 64 random bits, never 0. */
export function newPeer(): bigint {
  const [peer] = crypto.getRandomValues(new BigUint64Array(1))
  return peer === 0n ? 1n : peer!
}
