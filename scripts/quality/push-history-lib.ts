// What a push would send, judged by where its history starts (macedotavares/aleph-backlog#1689).
// The repository was rebuilt on 2026-12-18 from a cleaned history, and is public. A clone or a
// branch from before that day still holds the names and addresses the rebuild removed. GitHub
// refuses such a branch over `main` as a forced push, and takes it under a new name, or merged
// into the new history. Both show in the first commits a ref reaches: the clean history has one.

import { git } from './files'

/** The first commits a pushed ref may reach: the cleaned history's, and the website's (`gh-pages`). */
export const CLEAN_ROOTS: readonly string[] = ['691c2dccc0bf7ca233443e867eea9007d9a97076', '2c90e124a34906b40e32b6c0e4f99b93194deabd']

/** The private repository that keeps the old history: a push to it is no leak. */
const ARCHIVE = 'aleph-archive'

export interface PushedRef {
  local: string
  sha: string
  remote: string
}

/** The refs git hands a pre-push hook, one a line: `<local ref> <sha> <remote ref> <remote sha>`. A deletion sends no commit, and is left out. */
export function parsePushed(stdin: string): PushedRef[] {
  const refs: PushedRef[] = []
  for (const line of stdin.split('\n')) {
    const [local, sha, remote] = line.trim().split(/\s+/)
    if (local === undefined || sha === undefined || remote === undefined || /^0+$/.test(sha)) continue
    refs.push({ local, sha, remote })
  }
  return refs
}

/** Whether `url` is the archive's, by the repository's name alone. */
export function isArchive(url: string): boolean {
  const name = url
    .replace(/\/+$/, '')
    .replace(/\.git$/, '')
    .split(/[/:]/)
    .pop()
  return name === ARCHIVE
}

/**
 * Why each ref may not be pushed from the repository at `root`; empty when all
 * may. A shallow clone can't show where its history starts, so it is refused
 * with the command that fetches the rest.
 */
export function pushFindings(root: string, refs: readonly PushedRef[], clean: readonly string[] = CLEAN_ROOTS): string[] {
  if (refs.length === 0) return []
  if (git(root, ['rev-parse', '--is-shallow-repository']).trim() === 'true')
    return ["this clone is shallow, so where its history starts can't be read. Run git fetch --unshallow, then push again."]
  const findings: string[] = []
  for (const { local, sha, remote } of refs) {
    const roots = git(root, ['rev-list', '--max-parents=0', sha]).split('\n').filter(Boolean)
    const old = roots.filter((r) => !clean.includes(r))
    if (old.length === 0) continue
    const how = old.length < roots.length ? 'has another history merged into it' : 'is on another history'
    findings.push(`${local} (to ${remote}) ${how}, which starts at ${old.map((r) => r.slice(0, 9)).join(', ')}.`)
  }
  return findings
}
