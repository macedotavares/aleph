// What Settings › Workspace says of each device that shares the workspace
// (EA13c, docs/plans/ea13-devices-in-sync.md, What you see): this computer
// by the platform's word, another by whether it's open or when it was last
// heard from, a day's silence as since when, and the one that writes the
// folder's files marked so.

import type { WorkspaceDevice } from '@aleph/shared'

const DAY_MS = 24 * 3600 * 1000
// Made once, as lib/block-times.ts's.
const withoutYear = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const withYear = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

/** When another device was last heard from, in words. */
function heard(d: WorkspaceDevice, now: number): string {
  if (d.open) return 'Open now'
  if (d.heardAt === null) return 'Not heard from yet'
  const at = new Date(d.heardAt)
  const today = new Date(now)
  if (now - d.heardAt >= DAY_MS) {
    return `Not heard from since ${(at.getFullYear() === today.getFullYear() ? withoutYear : withYear).format(at)}`
  }
  return `Last heard from ${at.getDate() === today.getDate() ? 'at' : 'yesterday at'} ${clock.format(at)}`
}

/** The line under a device's name. */
export function deviceLine(d: WorkspaceDevice, thisComputer: string, now: number): string {
  const parts = [d.self ? thisComputer : d.kind === 'phone' ? `A phone. ${heard(d, now)}` : heard(d, now)]
  if (d.writes) parts.push('Writes the files')
  return parts.map(p => `${p}.`).join(' ')
}
