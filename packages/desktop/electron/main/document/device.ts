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

/** The computer's name: a Mac's as Sharing shows it, any other's its host's. */
function computerName(): string {
  if (process.platform === 'darwin') {
    try {
      const name = execFileSync('/usr/sbin/scutil', ['--get', 'ComputerName'], { encoding: 'utf8', timeout: 2000 }).trim()
      if (name !== '') return name
    } catch {
      // No name set.
    }
  }
  return hostname().replace(/\.local$/u, '')
}

/** This device for the workspace whose index lives in `dir`: read, or made at its first open. */
export function deviceIdentity(dir: string): DeviceIdentity {
  const path = join(dir, 'device.json')
  try {
    const read = JSON.parse(readFileSync(path, 'utf8')) as Partial<DeviceIdentity>
    if (typeof read.id === 'string' && typeof read.name === 'string') return { id: read.id, name: read.name }
  } catch {
    // Its first open.
  }
  const made = { id: randomUUID(), name: computerName() }
  writeFileSync(path, `${JSON.stringify(made, null, 2)}\n`)
  return made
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
