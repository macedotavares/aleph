// Aleph's version (the backlog's item of 2026-10-20, your answers of
// 2026-11-14): 0.phase.stage until the first public release, which is 1.0,
// with the build's count of commits and its commit, "0.1.65 (1709 ·
// 4ebd8fb5)". One source holds the number, the repo's root package.json;
// the commit that ships a stage raises the stage there, and a phase's first
// stage the phase (docs/roadmap.md, Cross-roadmap conventions). The desktop
// build reads it here (electron.vite.config.ts, the package script), and the
// phone's build reads the same file (packages/mobile, its version phase).
//
//   node scripts/aleph-version.mjs            the version as the app shows it
//   node scripts/aleph-version.mjs --builder  electron-builder's arguments for it

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

const git = (...args) => {
  try {
    return execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

/** The version, the count of commits so far and the commit, read now. */
export function alephVersion() {
  const version = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')).version
  const build = Number(git('rev-list', '--count', 'HEAD')) || 0
  const commit = git('rev-parse', '--short=8', 'HEAD') || 'unknown'
  return { version, build, commit }
}

/** As the app shows it: "0.1.65 (1709 · 4ebd8fb5)". */
export function versionLine(v = alephVersion()) {
  return `${v.version} (${v.build} · ${v.commit})`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const v = alephVersion()
  if (process.argv.includes('--builder')) {
    // The bundle's CFBundleShortVersionString and CFBundleVersion.
    process.stdout.write(`-c.extraMetadata.version=${v.version} -c.buildVersion=${v.build}\n`)
  } else {
    process.stdout.write(`${versionLine(v)}\n`)
  }
}
