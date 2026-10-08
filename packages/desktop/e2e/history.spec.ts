// The history store in the packaged app (H1, docs/plans/history.md): the
// app's own git, shipped in Resources, commits every version of the org file
// to a repo in app data. An edit, then a quit: the last version names the
// block, and holds the file as Aleph left it. A relaunch with nothing new
// adds no version.

import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gotoSection, launchWith } from './workspace.js'

const GIT = fileURLToPath(new URL('../release/mac-arm64/Aleph.app/Contents/Resources/git/bin/git', import.meta.url))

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
    await gotoSection(page, 'Home')
    await page.locator('.block-editor-input', { hasText: /^A first thought$/ }).click()
    await page.keyboard.press('Meta+ArrowRight')
    await page.keyboard.type(', kept')
    await page.waitForTimeout(1_500)
    await ws.app.close()

    const workspaces = join(ws.dir, 'userdata', 'workspaces')
    const repo = join(workspaces, readdirSync(workspaces)[0]!, 'history.git')
    const git = (...args: string[]) =>
      execFileSync(GIT, args, { env: { GIT_DIR: repo, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }, encoding: 'utf8' })
    const subjects = git('log', '--format=%s', 'main').trim().split('\n')
    expect(subjects[subjects.length - 1]).toBe('History starts')
    expect(git('log', '-1', '--format=%B', 'main')).toContain(`Blocks: ${NOTE}`)
    const file = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
    expect(file).toContain('A first thought, kept')
    expect(git('cat-file', 'blob', 'main:workspace.org')).toBe(file)

    // Nothing new: the relaunch's open finds the file as HEAD holds it.
    await ws.relaunch()
    await ws.app.close()
    expect(git('log', '--format=%s', 'main').trim().split('\n')).toHaveLength(subjects.length)
  } finally {
    await ws.close()
  }
})
