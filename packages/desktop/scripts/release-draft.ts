// What a release's draft holds beside the Mac's files (docs/plans/windows-releases.md):
// the names of the files each Windows and Linux build adds, and the version an
// update file names. Pure, so the runners' script (release-installer.ts) and the
// Mac's release (release.ts) agree on one list, and a unit test holds it. It also
// holds how release.ts finds the Installers run it started and the draft it made,
// and the check that a draft still equals the candidate before it is published.

/** The files one build adds to the draft: its installers and the update file the installed app reads. */
export function platformFiles(platform: 'win32' | 'linux', arch: 'x64' | 'arm64', version: string): string[] {
  if (platform === 'win32' && arch === 'x64') return ['Aleph-Setup.exe', 'Aleph-Setup.exe.blockmap', 'latest.yml']
  if (platform === 'linux' && arch === 'x64') return [`Aleph-${version}-x86_64.AppImage`, `Aleph-${version}-amd64.deb`, 'latest-linux.yml']
  if (platform === 'linux' && arch === 'arm64') return [`Aleph-${version}-arm64.AppImage`, `Aleph-${version}-arm64.deb`, 'latest-linux-arm64.yml']
  throw new Error(`no installers are built for ${platform} ${arch}`)
}

/** Every file the Windows and Linux builds add to a release's draft, the Windows sources' list included. */
export function installerNames(version: string): string[] {
  return [
    ...platformFiles('win32', 'x64', version),
    ...platformFiles('linux', 'x64', version),
    ...platformFiles('linux', 'arm64', version),
    'SOURCES-windows.md',
  ]
}

/** The version a `latest*.yml` names on its `version:` line, or null when it has none. */
export function updateFileVersion(text: string): string | null {
  const value = /^version:[ \t]*(.+?)[ \t]*$/m.exec(text)?.[1]
  return value === undefined ? null : value.replace(/^(['"])(.*)\1$/, '$2')
}

/** The Installers run's name for a candidate. The workflow's `run-name` must give the same text, so pnpm release finds the run it started. */
export function runTitle(tag: string, commit: string): string {
  return `Installers for ${tag} at ${commit}`
}

/** A workflow run as `gh run list --json databaseId,displayTitle,createdAt` gives it. */
export interface Run {
  databaseId: number
  displayTitle: string
  createdAt: string
}

/** The newest run named `title` created no earlier than a minute before `since` (the clocks may differ), or null. */
export function findRun(runs: readonly Run[], title: string, since: Date): number | null {
  const earliest = since.getTime() - 60_000
  const found = runs
    .filter((r) => r.displayTitle === title && Date.parse(r.createdAt) >= earliest)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  return found[0]?.databaseId ?? null
}

/** A release as GitHub's API lists it, cut to what the release script reads. */
export interface ListedRelease {
  id: number
  draft: boolean
  tag_name: string
}

/** The id of a draft release for `tag`, or null when there is none. */
export function draftOf(releases: readonly ListedRelease[], tag: string): number | null {
  return releases.find((r) => r.draft && r.tag_name === tag)?.id ?? null
}

/** Whether a release for `tag` is published already. */
export function publishedOf(releases: readonly ListedRelease[], tag: string): boolean {
  return releases.some((r) => !r.draft && r.tag_name === tag)
}

/** The files the Windows and Linux builds should have added to the draft that it doesn't hold. */
export function missingInstallers(assetNames: readonly string[], version: string): string[] {
  const held = new Set(assetNames)
  return installerNames(version).filter((name) => !held.has(name))
}

/** A release as `gh api repos/<repo>/releases/<id>` gives it, cut to what the draft check reads. */
export interface Draft {
  draft: boolean
  tag_name: string
  assets: Array<{ name: string; digest: string | null }>
}

/**
 * Why the draft can't be published as the candidate, or null when it holds
 * exactly the files `expected` names, each with the recorded SHA-256 (GitHub
 * gives an asset's as `sha256:<hex>` in its `digest`). `release` is null when
 * the draft is gone.
 */
export function draftRefusal(release: Draft | null, expected: ReadonlyArray<{ name: string; sha256: string }>, tag: string): string | null {
  const refuse = (sentence: string): string => `${sentence} Nothing is published. Run pnpm release to build a new candidate.`
  if (release === null) return refuse(`The draft for ${tag} is gone.`)
  if (!release.draft) return refuse(`The release for ${tag} is published already.`)
  if (release.tag_name !== tag) return refuse(`The draft is for ${release.tag_name}.`)
  const held = new Map(release.assets.map((a) => [a.name, a.digest]))
  const recorded = new Set(expected.map((e) => e.name))
  const missing = expected.find((e) => !held.has(e.name))
  if (missing !== undefined) return refuse(`${missing.name} is missing from the draft.`)
  const extra = release.assets.find((a) => !recorded.has(a.name))
  if (extra !== undefined) return refuse(`The draft holds ${extra.name}, which the candidate never recorded.`)
  const changed = expected.find((e) => held.get(e.name) !== `sha256:${e.sha256}`)
  if (changed !== undefined) return refuse(`${changed.name} on the draft has changed since the candidate was built.`)
  return null
}
