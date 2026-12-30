// Checks that two builds of Aleph are one app to the keychain, so the second
// opens what the first sealed (the identity keys, Electron's safeStorage) with
// no password asked. macOS holds a keychain item to the designated requirement
// of the app that made it. For two builds signed with a Developer ID that
// requirement names the bundle id and the team, so it stays the same from one
// build to the next; an ad-hoc signature's names one build's hash. It runs on
// two builds of Aleph Dev, or of the release app as an update, and launches
// neither. From packages/desktop:
//
//   pnpm exec tsx scripts/check-signature.ts <first Aleph.app> <second Aleph.app>

import { execFileSync, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export interface Signature {
  /** The bundle's CFBundleIdentifier. */
  bundleId: string
  /** The team that signed it, or null (an ad-hoc signature). */
  team: string | null
  /** The designated requirement, without codesign's `designated =>`. */
  requirement: string
  /** The hash of this one build. */
  cdhash: string
}

/** Why the two signatures are not one app to the keychain, or null when they are. */
export function signatureRefusal(first: Signature, second: Signature): string | null {
  if (first.cdhash === second.cdhash) return 'both are the same build: give two builds that differ'
  for (const s of [first, second]) {
    if (s.team === null) return `${s.bundleId} is signed by no team (ad hoc)`
    if (/\bcdhash\b/.test(s.requirement)) return `the requirement names one build's hash: ${s.requirement}`
    if (!s.requirement.includes(`identifier "${s.bundleId}"`)) return `the requirement doesn't name ${s.bundleId}: ${s.requirement}`
    // codesign quotes a team identifier that starts with a digit.
    if (!new RegExp(`certificate leaf\\[subject\\.OU\\] = "?${s.team}"?(?![A-Z0-9])`).test(s.requirement)) {
      return `the requirement doesn't name the team ${s.team}: ${s.requirement}`
    }
  }
  if (first.requirement !== second.requirement) return `the requirements differ:\n  ${first.requirement}\n  ${second.requirement}`
  return null
}

/** codesign's output, both streams: it writes what it says about a signature to stderr. */
function codesign(args: string[]): string {
  const r = spawnSync('codesign', args, { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`codesign ${args.join(' ')} failed: ${r.stderr.trim()}`)
  return `${r.stdout}\n${r.stderr}`
}

function signatureOf(app: string): Signature {
  codesign(['--verify', '--deep', '--strict', app])
  const bundleId = execFileSync('plutil', ['-extract', 'CFBundleIdentifier', 'raw', join(app, 'Contents', 'Info.plist')], { encoding: 'utf8' }).trim()
  const said = codesign(['-d', '--verbose=4', app])
  const team = /^TeamIdentifier=(.+)$/m.exec(said)?.[1] ?? null
  const cdhash = /^CDHash=(.+)$/m.exec(said)?.[1]
  const requirement = /^(?:# )?designated => (.+)$/m.exec(codesign(['-d', '-r-', app]))?.[1]
  if (cdhash === undefined || requirement === undefined) throw new Error(`codesign gave no hash or requirement for ${app}`)
  return { bundleId, team: team === 'not set' ? null : team, requirement, cdhash }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [first, second] = process.argv.slice(2)
  if (first === undefined || second === undefined) {
    console.error('It takes two built apps: tsx scripts/check-signature.ts <first Aleph.app> <second Aleph.app>')
    process.exit(1)
  }
  const signatures = [signatureOf(first), signatureOf(second)] as const
  for (const [app, s] of [
    [first, signatures[0]],
    [second, signatures[1]],
  ] as const) {
    console.log(`${app}\n  verified (--deep --strict), build ${s.cdhash}\n  designated => ${s.requirement}`)
  }
  const refusal = signatureRefusal(...signatures)
  if (refusal !== null) {
    console.error(refusal)
    process.exit(1)
  }
  // The keychain's own question: does each build meet the requirement the other was saved under?
  codesign(['--verify', `-R=${signatures[0].requirement}`, second])
  codesign(['--verify', `-R=${signatures[1].requirement}`, first])
  console.log('One app to the keychain: each build meets the other’s requirement.')
}
