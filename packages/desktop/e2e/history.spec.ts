// The history store in the packaged app (H1, docs/plans/history.md): the
// app's own git, shipped in Resources, commits every version of the org file
// to a repo in app data. An edit, then a quit: the last version names the
// block, and holds the file as Aleph left it. A relaunch with nothing new
// adds no version. And the folder carries a copy (V2,
// docs/plans/v2-self-contained-workspace.md): a relaunch with fresh app data
// finds every version in `.aleph/history/`, a bundle a month (EA12d).

import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { APP, gotoSection, launchWith, workspaceText, workspaceFiles, quitApp } from './workspace.js'
import { present } from '@aleph/shared'

// The git the build carries: in the Mac's bundle, `Contents/Resources` beside
// `Contents/MacOS`; in a Linux build, `resources` beside the binary.
const GIT = process.platform === 'darwin'
  ? join(dirname(dirname(APP)), 'Resources/git/bin/git')
  : join(dirname(APP), 'resources/git/bin/git')

const STAMP = '[2026-10-08 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const NOTE = 'h1000000-0000-4000-a000-000000000001'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A first thought
${drawer(NOTE)}`

test('an edit, then a quit, is a version that names the block', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.block-editor-input', { hasText: /^A first thought$/ }).click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(', kept')
    await page.waitForTimeout(1_500)
    await quitApp(ws.app)

    const workspaces = join(ws.dir, 'userdata', 'workspaces')
    const repo = join(workspaces, present(readdirSync(workspaces)[0]), 'history.git')
    const git = (...args: string[]) =>
      execFileSync(GIT, args, { env: { GIT_DIR: repo, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }, encoding: 'utf8' })
    const subjects = git('log', '--format=%s', 'main').trim().split('\n')
    expect(subjects[subjects.length - 1]).toBe('History starts')
    expect(git('log', '-1', '--format=%B', 'main')).toContain(`Blocks: ${NOTE}`)
    const file = workspaceText(ws.dir)
    expect(file).toContain('A first thought, kept')
    // Each of HEAD's files is the folder's (EA12a).
    for (const [path, text] of workspaceFiles(ws.dir)) expect(git('cat-file', 'blob', `main:${path}`)).toBe(text)

    // Nothing new: the relaunch's open finds the file as HEAD holds it.
    await ws.relaunch()
    await quitApp(ws.app)
    expect(git('log', '--format=%s', 'main').trim().split('\n')).toHaveLength(subjects.length)
  } finally {
    await ws.close()
  }
})

test('a relaunch with fresh app data finds every version in the folder’s copy', async () => {
  const ws = await launchWith(SOURCE)
  try {
    // The open's versions: the file as found, then what the open wrote.
    await quitApp(ws.app)
    const workspaces = join(ws.dir, 'userdata', 'workspaces')
    const repo = join(workspaces, present(readdirSync(workspaces)[0]), 'history.git')
    const git = (...args: string[]) =>
      execFileSync(GIT, args, { env: { GIT_DIR: repo, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }, encoding: 'utf8' })
    const versions = git('log', '--format=%H %s', 'main')
    expect(versions.trim().split('\n').length).toBeGreaterThan(1)
    // Written at quit, after the last commit: its branch is the repo's.
    // This month's: the versions start here.
    const bundles = join(ws.dir, '.aleph', 'history')
    const months = readdirSync(bundles).filter(name => /^\d{4}-\d{2}\.bundle$/.test(name))
    expect(months).toHaveLength(1)
    expect(git('bundle', 'list-heads', join(bundles, present(months[0])))).toContain(`${git('rev-parse', 'main').trim()} refs/heads/main`)
    // Built in app data and renamed in: no lock and no temporary file in the folder.
    expect(readdirSync(bundles).filter(name => /\.(lock|tmp)$/.test(name))).toEqual([])

    // The index and the repo go with app data; the folder brings the versions back.
    await ws.reopen()
    await quitApp(ws.app)
    expect(git('log', '--format=%H %s', 'main')).toBe(versions)
  } finally {
    await ws.close()
  }
})
