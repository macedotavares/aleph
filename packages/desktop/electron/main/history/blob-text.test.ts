// A version's text by its blob id (backlog #1855): History's object store gives back the text a mark names, and
// nothing for an id it lacks or one that is no blob id.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createGit } from './git.js'
import { historyBlobText } from './blob-text.js'
import { blobId } from '../org-file-state.js'
import { GIT } from '../../../test-support/session-waits.js'

let root: string
let repo: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-blob-text-'))
  repo = join(root, 'history.git')
  createGit(GIT, repo).runSync(['init', '--bare', '-q', repo])
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('a version read by its blob id', () => {
  it('gives back a text the store holds, under the id a mark names', () => {
    const text = '* Root\n** Home\n*** Films to watch\n'
    const id = createGit(GIT, repo).runSync(['hash-object', '-w', '--stdin'], text).trim()
    expect(id).toBe(blobId(text))
    expect(historyBlobText(GIT, repo, id)).toBe(text)
  })

  it('gives null for an id the store lacks, and for one that is no blob id', () => {
    expect(historyBlobText(GIT, repo, '0'.repeat(40))).toBeNull()
    expect(historyBlobText(GIT, repo, 'HEAD')).toBeNull()
    expect(historyBlobText(GIT, repo, `${'a'.repeat(39)}G`)).toBeNull()
  })
})
