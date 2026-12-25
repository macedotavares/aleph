// A test release (docs/plans/test-releases.md), in two steps
// (docs/plans/windows-releases.md). The first builds the candidate, every
// platform of it, into a hidden draft release on GitHub. It makes the draft and
// starts the Installers workflow, which builds the Windows and Linux installers
// from the same commit on GitHub's machines and adds them to the draft
// (scripts/release-installer.ts). Meanwhile it builds Aleph for the Mac, signed
// with the Developer ID and notarized by Apple, checks it and uploads it to the
// draft. Once the workflow has succeeded, it records every file of the draft in
// the candidate's marker (release-candidate.ts). Nothing is public yet, and the
// author tests that candidate. The second step checks that the draft still holds
// exactly those files and makes it public with one request, so the release
// appears whole, where the update service looks. Run from packages/desktop:
//
//   pnpm release --check     what is missing, changing nothing
//   pnpm release             builds the candidate into a hidden draft on GitHub, publishes nothing
//   pnpm release --publish   publishes the draft the author tested, builds nothing
//
// A release is made when the author says so, from a clean tree at a commit
// tagged `v<version>` (the root package.json's version) that is on GitHub's main.
// Any other option is refused: since the first step acts on GitHub, a mistyped
// or retired option never falls through to it.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

import { bundledGit } from '../electron/main/platform'
import { checkGit } from './check-bundled-git'
import { readCandidate, remoteTagRefusal, sha256, writeCandidate } from './release-candidate'
import { draftOf, draftRefusal, findRun, missingInstallers, publishedOf, runTitle, type Draft, type ListedRelease, type Run } from './release-draft'
import { outsidePulls, releaseNotes, type PullRequest } from './release-notes'
import { fetchSources } from './release-sources'

const HERE = dirname(fileURLToPath(import.meta.url))
const DESKTOP = resolve(HERE, '..')
const ROOT = resolve(DESKTOP, '../..')
const OUT = join(DESKTOP, 'release-signed')
const REPO = 'macedotavares/aleph'
const GH_USER = 'macedotavares'
const WORKFLOW = 'installers.yml'

const args = new Set(process.argv.slice(2))
const checkOnly = args.has('--check')
const publishing = args.has('--publish')
const unknownOptions = [...args].filter((a) => a !== '--check' && a !== '--publish')

const out = (cmd: string, argv: string[], cwd = ROOT): string => execFileSync(cmd, argv, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const tryOut = (cmd: string, argv: string[], cwd = ROOT): string | null => {
  try {
    return out(cmd, argv, cwd)
  } catch {
    // why: a missing tool or a failed lookup is a missing prerequisite, said below.
    return null
  }
}
const run = (cmd: string, argv: string[], env: NodeJS.ProcessEnv = process.env, cwd = DESKTOP): void => {
  const r = spawnSync(cmd, argv, { cwd, env, stdio: 'inherit' })
  if (r.status !== 0) throw new Error(`${cmd} ${argv.slice(0, 2).join(' ')} failed (${String(r.status)})`)
}

/** Stops the run with a sentence saying why. */
function stop(sentence: string): never {
  console.error(sentence)
  process.exit(1)
}

const version = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }).version
const tag = `v${version}`

/** The Developer ID's name in the keychain, as codesign takes it, or null. */
function identity(): string | null {
  const found = tryOut('security', ['find-identity', '-v', '-p', 'codesigning'])
  const line = found?.split('\n').find((l) => l.includes('Developer ID Application'))
  return line?.match(/"([^"]+)"/)?.[1] ?? null
}

interface NotaryKey {
  APPLE_API_KEY: string
  APPLE_API_KEY_ID: string
  APPLE_API_ISSUER: string
}

/**
 * The App Store Connect API key for notarization, from the environment or the
 * login keychain (`security add-generic-password -s aleph-notary-key-id -a aleph -w <value>`,
 * and `-issuer`, `-key-path`). Never in the repository.
 */
function notaryKey(): NotaryKey | null {
  const get = (envName: string, item: string): string | null => process.env[envName] ?? tryOut('security', ['find-generic-password', '-s', item, '-w'])
  const key = get('APPLE_API_KEY', 'aleph-notary-key-path')
  const id = get('APPLE_API_KEY_ID', 'aleph-notary-key-id')
  const issuer = get('APPLE_API_ISSUER', 'aleph-notary-issuer')
  return key !== null && id !== null && issuer !== null && existsSync(key) ? { APPLE_API_KEY: key, APPLE_API_KEY_ID: id, APPLE_API_ISSUER: issuer } : null
}

function repoProblem(): string | null {
  if (tryOut('gh', ['api', `repos/${REPO}`, '--jq', '.visibility']) === 'public') return null
  return `${REPO} is missing or not public, or gh is on another account (gh auth switch --user ${GH_USER})`
}

function problems(id: string | null, key: unknown): string[] {
  const found: string[] = []
  if (out('git', ['status', '--porcelain']) !== '') found.push('the working tree has changes: commit or set them aside')
  if (tryOut('git', ['rev-parse', '-q', '--verify', `refs/tags/${tag}`]) === null) found.push(`no local tag ${tag}: tag the release commit`)
  else if (out('git', ['rev-parse', `${tag}^{commit}`]) !== out('git', ['rev-parse', 'HEAD'])) found.push(`${tag} is not on HEAD`)
  if (id === null) found.push('no "Developer ID Application" certificate in the keychain (Xcode › Settings › Accounts › Manage Certificates)')
  if (key === null)
    found.push(
      'no notarization key: APPLE_API_KEY (the .p8 path), APPLE_API_KEY_ID and APPLE_API_ISSUER, or the keychain items aleph-notary-key-path, -key-id and -issuer',
    )
  const repo = repoProblem()
  if (repo !== null) found.push(repo)
  else found.push(...githubProblems())
  return found
}

/** The releases of the repository, the newest hundred, drafts among them; null when they can't be read. */
function listReleases(): ListedRelease[] | null {
  const listed = tryOut('gh', ['api', `repos/${REPO}/releases?per_page=100`])
  return listed === null ? null : (JSON.parse(listed) as ListedRelease[])
}

/**
 * What GitHub lacks for a candidate: its commit on main, where the runners
 * fetch it; the workflow that builds a candidate's commit into its draft; and
 * the tag still unreleased.
 */
function githubProblems(): string[] {
  const found: string[] = []
  const head = out('git', ['rev-parse', 'HEAD'])
  const status = tryOut('gh', ['api', `repos/${REPO}/compare/${head}...main`, '--jq', '.status'])
  if (status !== 'ahead' && status !== 'identical') found.push("HEAD is not on GitHub's main: push it first")
  const workflow = tryOut('gh', ['api', `repos/${REPO}/contents/.github/workflows/${WORKFLOW}?ref=main`, '--jq', '.content'])
  if (workflow === null || !Buffer.from(workflow, 'base64').toString('utf8').includes('run-name: Installers for')) {
    found.push("the Installers workflow on GitHub's main can't build a candidate yet (backlog #1685)")
  }
  const releases = listReleases()
  if (releases === null) found.push(`the releases of ${REPO} can't be read`)
  else if (publishedOf(releases, tag)) found.push(`${tag} is published already: raise the version`)
  return found
}

/** The release's text, with the pull requests other people made since the tag before this one. */
function notes(): string {
  const previous = out('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*', `${tag}^`])
  const commits = new Set(out('git', ['rev-list', `${previous}..${tag}`]).split('\n'))
  const pulls: PullRequest[] = []
  for (let page = 1; ; page += 1) {
    const found = JSON.parse(out('gh', ['api', `repos/${REPO}/pulls?state=closed&per_page=100&page=${String(page)}`])) as PullRequest[]
    pulls.push(...found)
    if (found.length < 100) break
  }
  return releaseNotes(version, outsidePulls(pulls, commits, GH_USER))
}

/** Makes the candidate's hidden draft, after deleting any draft an earlier run left for the tag, and returns its id. */
function startDraft(text: string, commit: string): number {
  let left = listReleases()
  if (left === null) throw new Error(`the releases of ${REPO} can't be read`)
  // Only drafts are deleted: a published release with the tag was refused by problems().
  let old = draftOf(left, tag)
  while (old !== null) {
    const gone = old
    out('gh', ['api', '-X', 'DELETE', `repos/${REPO}/releases/${String(gone)}`])
    left = left.filter((r) => r.id !== gone)
    old = draftOf(left, tag)
  }
  const made = out('gh', [
    'api',
    '-X',
    'POST',
    `repos/${REPO}/releases`,
    '-f',
    `tag_name=${tag}`,
    '-f',
    `target_commitish=${commit}`,
    '-f',
    `name=Aleph ${version}`,
    '-f',
    `body=${text}`,
    '-F',
    'draft=true',
    '--jq',
    '.id',
  ])
  const id = Number(made)
  if (!Number.isSafeInteger(id)) throw new Error(`GitHub gave the draft for ${tag} no id it can be read by (${made})`)
  console.log(`The draft for ${tag} is made, hidden until the publish.`)
  return id
}

/** Starts the Installers workflow for the candidate's commit, and returns the id of the run it started. */
async function startInstallers(commit: string): Promise<number> {
  const since = new Date()
  run('gh', ['workflow', 'run', WORKFLOW, '--repo', REPO, '--ref', 'main', '-f', `tag=${tag}`, '-f', `commit=${commit}`])
  const title = runTitle(tag, commit)
  for (let tries = 0; tries < 24; tries += 1) {
    await sleep(5000)
    const listed = tryOut('gh', [
      'run',
      'list',
      '--repo',
      REPO,
      '--workflow',
      WORKFLOW,
      '--event',
      'workflow_dispatch',
      '--limit',
      '20',
      '--json',
      'databaseId,displayTitle,createdAt',
    ])
    const found = listed === null ? null : findRun(JSON.parse(listed) as Run[], title, since)
    if (found !== null) {
      console.log(`The Windows and Linux builds run at https://github.com/${REPO}/actions/runs/${String(found)}`)
      return found
    }
  }
  throw new Error("The Installers run didn't start within two minutes. Nothing is published, and the draft stays hidden.")
}

/** Waits for the Installers run, and stops the release when a build failed. */
function waitForInstallers(runId: number): void {
  console.log('Waiting for the Windows and Linux builds…')
  const r = spawnSync('gh', ['run', 'watch', String(runId), '--repo', REPO, '--exit-status', '--interval', '30'], { cwd: DESKTOP, stdio: 'inherit' })
  if (r.status !== 0) {
    stop(
      `The Windows and Linux builds failed: https://github.com/${REPO}/actions/runs/${String(runId)}. Nothing is published, and the draft stays hidden. Fix the cause, then run pnpm release again.`,
    )
  }
}

/** The release `id` as GitHub holds it, or null when it is gone. A request that fails otherwise stops the run. */
function readDraft(id: number): Draft | null {
  let text: string
  try {
    text = out('gh', ['api', `repos/${REPO}/releases/${String(id)}`])
  } catch (err) {
    // why: a draft deleted since is refused by draftRefusal, in words that say what to do; any other failure stops with gh's own.
    if (err instanceof Error && 'stderr' in err && String(err.stderr).includes('HTTP 404')) return null
    throw err
  }
  const release = JSON.parse(text) as Draft
  return { draft: release.draft, tag_name: release.tag_name, assets: release.assets.map((a) => ({ name: a.name, digest: a.digest ?? null })) }
}

/** The Mac's files as the draft holds them: by their base name, with their SHA-256. */
const macAssets = (files: readonly string[]): Array<{ name: string; sha256: string }> => files.map((f) => ({ name: basename(f), sha256: sha256(f) }))

/**
 * Reads the draft back once every build is in, and records the candidate only
 * when the draft holds exactly the Mac's files and the installers. Returns how
 * many files the draft holds.
 */
function recordCandidate(draftId: number, commit: string, text: string, files: string[]): number {
  const draft = readDraft(draftId)
  const missing = missingInstallers(draft?.assets.map((a) => a.name) ?? [], version)
  if (draft !== null && missing.length > 0) {
    stop(`The Windows and Linux builds left no ${missing.join(', ')} on the draft. Nothing is published, and the draft stays hidden. Run pnpm release again.`)
  }
  const mac = new Set(files.map((f) => basename(f)))
  const installers = (draft?.assets ?? []).filter((a) => !mac.has(a.name)).map((a) => ({ name: a.name, sha256: (a.digest ?? '').replace(/^sha256:/, '') }))
  const refusal = draftRefusal(draft, [...macAssets(files), ...installers], tag)
  if (refusal !== null) stop(refusal)
  writeCandidate(OUT, { version, tag, commit, notes: text, files, draftId, installers })
  return files.length + installers.length
}

/** Publishes the draft the candidate recorded, while it holds exactly the files that were built. It needs no certificate and no notarization key. */
function publish(): void {
  const checked = readCandidate(OUT, version, (rev) => tryOut('git', ['rev-parse', '-q', '--verify', `${rev}^{commit}`]))
  if (!checked.ok) stop(checked.refusal)
  const repo = repoProblem()
  if (repo !== null) stop(`  missing: ${repo}`)
  const { files, commit, draftId, installers } = checked.candidate
  const refusal = draftRefusal(readDraft(draftId), [...macAssets(files), ...installers], tag)
  if (refusal !== null) stop(refusal)
  // The tag goes to GitHub only now, at the author's word. A tag already there
  // on another commit makes the push fail, and it is never moved by force.
  run('git', ['push', 'origin', `refs/tags/${tag}`], process.env, ROOT)
  const tagRefusal = remoteTagRefusal(tryOut('git', ['ls-remote', '--tags', 'origin', tag]) ?? '', tag, commit)
  if (tagRefusal !== null) stop(tagRefusal)
  // One request makes the whole release public: every platform's files appear together.
  const url = out('gh', ['api', '-X', 'PATCH', `repos/${REPO}/releases/${String(draftId)}`, '-F', 'draft=false', '--jq', '.html_url'])
  console.log(`Published ${url}`)
}

/** Builds, signs, notarizes and checks the Mac's app, and gathers its files and the sources that go with them. */
async function buildMac(id: string, key: NotaryKey): Promise<{ app: string; files: string[] }> {
  const env = { ...process.env, ...key }
  // A folder left by an earlier run would put its files into this release.
  rmSync(OUT, { recursive: true, force: true })
  const versionArgs = out('node', ['scripts/aleph-version.mjs', '--builder'], DESKTOP).split(' ')
  run('node', ['scripts/fetch-model.mjs'])
  run('pnpm', ['exec', 'tsx', 'scripts/map-world.ts'])
  run('pnpm', ['exec', 'electron-vite', 'build'])
  run(
    'pnpm',
    [
      'exec',
      'electron-builder',
      '--mac',
      '--config',
      'electron-builder.release.yml',
      '--publish',
      'never',
      ...versionArgs,
      `--config.directories.output=${OUT}`,
      `--config.mac.identity=${id.replace(/^Developer ID Application: /, '')}`,
      '--config.mac.hardenedRuntime=true',
      '--config.mac.entitlements=resources/entitlements.mac.plist',
      '--config.mac.entitlementsInherit=resources/entitlements.mac.plist',
      '--config.mac.notarize=true',
    ],
    env,
  )

  const app = join(OUT, 'mac-arm64', 'Aleph.app')
  console.log('Checking the signature and the notarization…')
  run('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app])
  run('spctl', ['--assess', '--type', 'execute', '--verbose=2', app])
  run('xcrun', ['stapler', 'validate', app])
  const git = bundledGit('darwin', { packaged: true, resourcesPath: join(app, 'Contents', 'Resources'), appPath: '' })
  console.log(`The bundled git runs: ${checkGit(git)}`)
  const built = readdirSync(OUT)
    .filter((f) => /\.(dmg|zip|blockmap)$/.test(f) || f === 'latest-mac.yml')
    .map((f) => join(OUT, f))
  if (!built.some((f) => f.endsWith('Aleph.dmg'))) throw new Error(`the disk image is not named Aleph.dmg in ${OUT}: the fixed download link would break`)
  // The source of the copyleft parts goes with every release (release-sources.ts).
  const files = [...built, ...(await fetchSources(join(OUT, 'sources')))]
  if (!built.some((f) => f.endsWith('latest-mac.yml')) || !built.some((f) => f.endsWith('.zip'))) {
    throw new Error(`the build left no zip and latest-mac.yml in ${OUT}`)
  }
  return { app, files }
}

async function main(): Promise<void> {
  console.log(`Release ${tag}`)
  if (unknownOptions.length > 0) {
    console.error(`pnpm release doesn’t take ${unknownOptions.join(', ')}. It takes --check, --publish or no option.`)
    process.exit(1)
  }
  if (publishing) {
    if (args.size > 1) {
      console.error('--publish takes no other option.')
      process.exit(1)
    }
    publish()
    return
  }
  const id = identity()
  const key = notaryKey()
  const missing = problems(id, key)
  if (missing.length > 0) {
    for (const m of missing) console.error(`  missing: ${m}`)
    process.exit(1)
  }
  if (checkOnly) {
    console.log('Everything a release needs is there.')
    return
  }
  if (id === null || key === null) return
  // Both are read before the build: a failed lookup costs no build, and a commit
  // made while it runs leaves a candidate that --publish refuses.
  const text = notes()
  const commit = out('git', ['rev-parse', 'HEAD'])
  // The runners build Windows and Linux into the draft while the Mac builds here.
  const draftId = startDraft(text, commit)
  const runId = await startInstallers(commit)
  const { app, files } = await buildMac(id, key)
  run('gh', ['release', 'upload', tag, ...files, '--clobber', '--repo', REPO])
  waitForInstallers(runId)
  const count = recordCandidate(draftId, commit, text, files)
  console.log(`\nRelease notes:\n\n${text}\n`)
  console.log(`Candidate: ${app}`)
  console.log(`Windows and Linux: the draft at https://github.com/${REPO}/releases (signed in to GitHub). Aleph-Setup.exe is there to try on a PC.`)
  console.log(`Nothing is published. Test the candidate, then run pnpm release --publish to publish the draft's ${String(count)} files.`)
}

await main()
