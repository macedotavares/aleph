// The Windows and Linux installers of a release candidate
// (docs/plans/windows-releases.md). The Installers workflow runs this on
// GitHub's Windows and Linux machines, for the commit `pnpm release` named: it
// builds the release channel unsigned, checks the build, and with --upload adds
// the files to the release's draft. The Mac's release is `pnpm release`
// (scripts/release.ts), which makes that draft and starts the workflow. Run from
// packages/desktop:
//
//   pnpm release:installer --tag v0.1.80 --commit <full sha> [--upload]
//
// Windows adds Aleph-Setup.exe, its blockmap, latest.yml and the source of its
// git's copyleft parts (release-sources.ts); Linux adds the AppImage, the deb and
// its update file. It only ever adds files to a draft: a release that is missing
// or published already is refused.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { bundledGit } from '../electron/main/platform'
import { checkGit } from './check-bundled-git'
import { platformFiles, updateFileVersion } from './release-draft'
import { fetchWindowsSources } from './release-sources'

const DESKTOP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = resolve(DESKTOP, '../..')
const OUT = 'release-installer'
const REPO = process.env['GITHUB_REPOSITORY'] ?? 'macedotavares/aleph'

/** Stops the run with a sentence saying why. */
function refuse(sentence: string): never {
  console.error(sentence)
  process.exit(1)
}

/** The value after `name` on the command line, or null. */
function option(argv: readonly string[], name: string): string | null {
  const at = argv.indexOf(name)
  return at === -1 ? null : (argv[at + 1] ?? null)
}

/** Runs a command in packages/desktop, its output shown, and stops the run when it fails. pnpm is a .cmd on Windows, which needs a shell. */
function run(cmd: string, argv: readonly string[]): void {
  const r = spawnSync(cmd, [...argv], { cwd: DESKTOP, stdio: 'inherit', shell: process.platform === 'win32' && cmd === 'pnpm' })
  if (r.status !== 0) refuse(`${cmd} ${argv.slice(0, 3).join(' ')} failed (${String(r.status)}).`)
}

const out = (cmd: string, argv: readonly string[]): string =>
  execFileSync(cmd, [...argv], { cwd: DESKTOP, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/** The commit and the tag are the ones the workflow was asked to build, and the release takes only a draft. */
function checkTarget(tag: string, commit: string, upload: boolean): string {
  const head = out('git', ['rev-parse', 'HEAD'])
  if (head !== commit) refuse(`HEAD is ${head}, but the candidate's commit is ${commit}.`)
  const version = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }).version
  if (`v${version}` !== tag) refuse(`package.json's version is v${version}, but the release is ${tag}.`)
  if (upload) {
    let draft = ''
    try {
      draft = out('gh', ['release', 'view', tag, '--repo', REPO, '--json', 'isDraft', '--jq', '.isDraft'])
    } catch {
      // why: a release gh can't find is refused below, in the same words as a published one.
    }
    if (draft !== 'true') refuse(`${tag} has no draft, or is published already. The installers go only into a draft, which pnpm release makes.`)
  }
  return version
}

/** Builds the release channel for this platform into release-installer/, stopping at the first failure. */
function build(platform: 'win32' | 'linux'): void {
  rmSync(join(DESKTOP, OUT), { recursive: true, force: true })
  run('node', ['scripts/fetch-model.mjs'])
  run('pnpm', ['exec', 'tsx', 'scripts/check-model.ts'])
  run('pnpm', ['exec', 'tsx', 'scripts/map-world.ts'])
  run('pnpm', ['exec', 'electron-vite', 'build'])
  run('pnpm', ['exec', 'tsx', 'scripts/check-runtime-dependencies.ts'])
  const versionArgs = out('node', ['scripts/aleph-version.mjs', '--builder']).split(/\s+/).filter(Boolean)
  const target = platform === 'win32' ? '--win' : '--linux'
  run('pnpm', [
    'exec',
    'electron-builder',
    target,
    '--config',
    'electron-builder.release.yml',
    '--publish',
    'never',
    ...versionArgs,
    `--config.directories.output=${OUT}`,
  ])
}

/** Every file this build adds is there, and each update file names the release's version. */
function checkFiles(names: readonly string[], version: string): void {
  const missing = names.filter((name) => !existsSync(join(DESKTOP, OUT, name)))
  if (missing.length > 0) refuse(`The build made no ${missing.join(', ')}.`)
  for (const name of names.filter((n) => n.endsWith('.yml'))) {
    const named = updateFileVersion(readFileSync(join(DESKTOP, OUT, name), 'utf8'))
    if (named !== version) refuse(`${name} names version ${String(named)}, but the release is ${version}.`)
  }
}

async function main(): Promise<void> {
  if (process.platform === 'darwin') refuse("pnpm release:installer builds Windows and Linux. The Mac's release is pnpm release.")
  const argv = process.argv.slice(2)
  const tag = option(argv, '--tag')
  const commit = option(argv, '--commit')
  if (tag === null || commit === null) refuse('usage: pnpm release:installer --tag <vX.Y.Z> --commit <sha> [--upload]')
  const upload = argv.includes('--upload')
  const platform = process.platform === 'win32' ? 'win32' : 'linux'
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const version = checkTarget(tag, commit, upload)
  const names = platformFiles(platform, arch, version)

  build(platform)
  const unpacked = join(DESKTOP, OUT, platform === 'win32' ? 'win-unpacked' : arch === 'arm64' ? 'linux-arm64-unpacked' : 'linux-unpacked')
  if (platform === 'linux') run('pnpm', ['exec', 'tsx', 'scripts/check-linux-package.ts', unpacked, arch])
  const git = bundledGit(platform, { packaged: true, resourcesPath: join(unpacked, 'resources'), appPath: '' })
  checkGit(git)
  const files = names.map((name) => join(DESKTOP, OUT, name))
  if (platform === 'win32') files.push(...(await fetchWindowsSources(join(DESKTOP, OUT, 'sources'), git)))
  checkFiles(names, version)

  if (upload) run('gh', ['release', 'upload', tag, ...files, '--clobber', '--repo', REPO])
  console.log(`${platform} ${arch}: ${files.length} files${upload ? ` added to the draft of ${tag}` : ' built and checked'}.`)
}

await main()
