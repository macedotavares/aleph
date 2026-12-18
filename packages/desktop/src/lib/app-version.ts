// Aleph's version as Settings › About shows it (2026-11-14): 0.phase.stage
// until the first public release, which is 1.0, then this build's count of
// commits and its commit, "0.1.65 (1720 · 151357f0)". Read at build
// (`scripts/aleph-version.mjs`); a test run has none.

export interface AppVersion {
  version: string
  build: number
  commit: string
}

/** The build's version, or null where nothing built one in (a test). */
export function appVersion(): AppVersion | null {
  return typeof __ALEPH_VERSION__ === 'undefined' ? null : __ALEPH_VERSION__
}

/** "0.1.65 (1720 · 151357f0)". */
export function versionLine(v: AppVersion): string {
  return `${v.version} (${v.build} · ${v.commit})`
}

/** Where 0.phase.stage stands, in words; null past 1.0. */
export function versionStage(version: string): string | null {
  const m = /^0\.(\d+)\.(\d+)$/.exec(version)
  if (m === null) return null
  return `Phase ${String(m[1])} of 5, stage ${String(m[2])}, before the first public release (1.0).`
}
