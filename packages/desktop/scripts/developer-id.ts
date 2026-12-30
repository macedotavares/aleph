// The Developer ID this computer holds, and how a build is signed with it.
// scripts/release.ts signs a release with it, and `pnpm package` asks here how
// to sign Aleph Dev (electron-builder.yml, the `mac` block, says why). Run
// alone, from packages/desktop, it prints electron-builder's arguments for the
// everyday build, or nothing on a computer with no Developer ID:
//
//   pnpm exec tsx scripts/developer-id.ts

import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const KIND = 'Developer ID Application'

export interface DeveloperId {
  /** The certificate's name in the keychain, as codesign takes it. */
  name: string
  /** The certificate's SHA-1, which names it in one word. */
  hash: string
}

/** The first Developer ID in what `security find-identity -v -p codesigning` lists, or null. */
export function developerIdIn(listed: string): DeveloperId | null {
  for (const line of listed.split('\n')) {
    const found = /([0-9A-F]{40}) "([^"]+)"/.exec(line)
    const hash = found?.[1]
    const name = found?.[2]
    if (hash !== undefined && name?.startsWith(`${KIND}:`) === true) return { name, hash }
  }
  return null
}

/** The Developer ID in the keychain, or null: it lists names and hashes, never a key. */
export function findDeveloperId(): DeveloperId | null {
  try {
    return developerIdIn(execFileSync('security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
  } catch {
    // why: a computer with no `security` tool, or whose keychain can't be listed, holds no Developer ID to sign with.
    return null
  }
}

/**
 * electron-builder's arguments that sign the everyday build with `id`, over
 * the ad-hoc signature electron-builder.yml holds; none when there is no id.
 * No argument has a space, since the package script splits them on spaces.
 */
export function devSigningArgs(id: DeveloperId | null): string[] {
  if (id === null) return []
  return [
    `--config.mac.identity=${id.hash}`,
    '--config.mac.hardenedRuntime=true',
    '--config.mac.entitlements=resources/entitlements.mac.plist',
    '--config.mac.entitlementsInherit=resources/entitlements.mac.plist',
    // No trip to Apple: neither a timestamp nor a notarization.
    '--config.mac.timestamp=none',
    '--config.mac.notarize=false',
  ]
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const id = findDeveloperId()
  console.error(id === null ? 'No Developer ID here: Aleph Dev is signed ad hoc.' : `Aleph Dev is signed with ${id.name}.`)
  process.stdout.write(`${devSigningArgs(id).join(' ')}\n`)
}
