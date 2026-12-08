// The two context hooks' own test (docs/plans/ch2-readmes-and-repo-map.md, step H1).
// `new-file-reminder.mjs` tells a session that creates a file in a lib/, utils/ or
// services/ folder to search first; `session-scoreboard.mjs` puts the ratchet's
// scoreboard in front of a session at its start. Each script is run with the JSON
// Claude Code sends it on stdin. Neither refuses anything: a hook that cannot do
// its work is silent.
//
// The reminder cases name paths under the real repository and write nothing.
// The scoreboard cases run in a throwaway directory with a fake `tsx`.

import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const hooks = path.join(root, '.claude/hooks')

function hook(script: string, input: unknown, opts: { raw?: string; cwd?: string } = {}): { status: number; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [path.join(hooks, script)], {
    cwd: opts.cwd ?? root,
    input: opts.raw ?? JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, ALEPH_GATES_OVERRIDE: '' },
  })
  return { status: r.status ?? -1, stdout: r.stdout, stderr: r.stderr }
}

interface Context {
  hookSpecificOutput: { hookEventName: string; additionalContext: string }
}
const context = (stdout: string): Context['hookSpecificOutput'] => (JSON.parse(stdout) as Context).hookSpecificOutput

const write = (file: string, tool = 'Write'): unknown => ({
  hook_event_name: 'PreToolUse',
  tool_name: tool,
  tool_input: { file_path: path.join(root, file), content: 'x' },
  cwd: root,
})

describe('new-file-reminder', () => {
  for (const folder of ['lib', 'utils', 'services']) {
    it(`reminds a session that creates a file in ${folder}/, and does not refuse`, () => {
      const r = hook('new-file-reminder.mjs', write(`packages/org/src/${folder}/zzz-new.ts`))
      expect(r.status).toBe(0)
      const c = context(r.stdout)
      expect(c.hookEventName).toBe('PreToolUse')
      expect(c.additionalContext).toContain('pnpm find-similar')
      expect(c.additionalContext).toContain('docs/repo-map.md')
      expect(r.stdout).not.toContain('permissionDecision')
    })
  }

  it('reminds for a .tsx file too', () => {
    const r = hook('new-file-reminder.mjs', write('packages/desktop/src/lib/zzz-new.tsx'))
    expect(context(r.stdout).additionalContext).toContain('pnpm find-similar')
  })

  const silent: Array<[string, unknown]> = [
    ['a file that exists', write('packages/desktop/src/lib/ipc.ts')],
    ['a folder with another name', write('packages/org/src/hooks/new.ts')],
    ['a test file', write('packages/org/src/lib/new.test.ts')],
    ['a declaration file', write('packages/org/src/lib/new.d.ts')],
    ['a markdown file', write('packages/org/src/lib/new.md')],
    ['a path outside packages/', write('scripts/lib/new.ts')],
    ['an Edit on a new path', write('packages/org/src/lib/zzz-new.ts', 'Edit')],
  ]
  for (const [title, input] of silent) {
    it(`stays silent for ${title}`, () => {
      const r = hook('new-file-reminder.mjs', input)
      expect(r.status).toBe(0)
      expect(r.stdout).toBe('')
    })
  }

  it('stays silent when stdin is empty', () => {
    const r = hook('new-file-reminder.mjs', null, { raw: '' })
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('')
  })
})

describe('session-scoreboard', () => {
  const dirs: string[] = []
  afterAll(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true })
  })

  function project(opts: { ratchetJson: boolean; tsx: string | null }): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'aleph-scoreboard-'))
    dirs.push(dir)
    mkdirSync(path.join(dir, '.git'))
    if (opts.ratchetJson) {
      mkdirSync(path.join(dir, 'docs/quality'), { recursive: true })
      writeFileSync(path.join(dir, 'docs/quality/ratchet.json'), '{}')
    }
    if (opts.tsx !== null) {
      mkdirSync(path.join(dir, 'node_modules/.bin'), { recursive: true })
      writeFileSync(path.join(dir, 'node_modules/.bin/tsx'), opts.tsx)
      chmodSync(path.join(dir, 'node_modules/.bin/tsx'), 0o755)
    }
    return dir
  }
  const input = (cwd: string, event = 'SessionStart'): unknown => ({ hook_event_name: event, source: 'startup', cwd })
  const TABLE = '#!/bin/sh\nprintf "counter  now  ceiling\\nasAny    3    4\\n"\n'

  it('puts the table and the rule in front of a session at its start', () => {
    const dir = project({ ratchetJson: true, tsx: TABLE })
    const r = hook('session-scoreboard.mjs', input(dir))
    expect(r.status).toBe(0)
    const c = context(r.stdout)
    expect(c.hookEventName).toBe('SessionStart')
    expect(c.additionalContext).toContain('counter  now  ceiling')
    expect(c.additionalContext).toContain('asAny    3    4')
    expect(c.additionalContext).toContain('ratchet:')
  })

  it('is silent with no ratchet.json', () => {
    const r = hook('session-scoreboard.mjs', input(project({ ratchetJson: false, tsx: TABLE })))
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('')
  })

  it('is silent with no tsx to run', () => {
    const r = hook('session-scoreboard.mjs', input(project({ ratchetJson: true, tsx: null })))
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('')
  })

  it('is silent when the scoreboard fails', () => {
    const r = hook('session-scoreboard.mjs', input(project({ ratchetJson: true, tsx: '#!/bin/sh\nexit 1\n' })))
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('')
  })

  it('is silent on any other event', () => {
    const dir = project({ ratchetJson: true, tsx: TABLE })
    const r = hook('session-scoreboard.mjs', input(dir, 'UserPromptSubmit'))
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('')
  })

  it('gives the real repository its scoreboard', () => {
    const r = hook('session-scoreboard.mjs', input(root))
    expect(r.status).toBe(0)
    expect(context(r.stdout).additionalContext).toContain('files over the limit')
  })
})

describe('the settings wiring', () => {
  const settings = JSON.parse(readFileSync(path.join(root, '.claude/settings.json'), 'utf8')) as {
    hooks: Record<string, Array<{ matcher?: string; hooks: Array<{ command: string }> }>>
  }

  it('runs the scoreboard at the session start', () => {
    const commands = settings.hooks.SessionStart?.[0]?.hooks.map((h) => h.command) ?? []
    expect(commands.some((c) => c.includes('session-scoreboard.mjs'))).toBe(true)
  })

  it('runs the reminder before a Write', () => {
    const group = settings.hooks.PreToolUse?.find((g) => g.matcher === 'Write')
    expect(group?.hooks.some((h) => h.command.includes('new-file-reminder.mjs'))).toBe(true)
  })
})
