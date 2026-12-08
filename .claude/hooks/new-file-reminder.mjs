#!/usr/bin/env node
// PreToolUse hook on Write (docs/quality/gates.md, Finding what exists): a session that
// creates a new file in a lib/, utils/ or services/ folder is reminded to search first.
// Never denies. A file made through a shell command is out of its reach.
import fs from 'node:fs'
import path from 'node:path'
import { findRoot, readInput } from './io.mjs'

try {
  const input = await readInput()
  const file = input?.tool_input?.file_path
  if (input === null || input.tool_name !== 'Write' || typeof file !== 'string') process.exit(0)
  const root = findRoot(path.dirname(file))
  if (root === null) process.exit(0)
  const rel = path.relative(root, path.resolve(file)).split(path.sep).join('/')
  const folder = /^packages\/(?:[^/]+\/)(?:.+\/)?(lib|utils|services)\/[^/]+\.tsx?$/.exec(rel)?.[1]
  if (folder === undefined || /\.(test|spec)\.tsx?$|\.d\.ts$/.test(rel) || fs.existsSync(path.resolve(file))) process.exit(0)
  const text = `You are creating ${rel}, a new file in a ${folder}/ folder, where helpers collect and get written again. Before writing it: run pnpm find-similar <words for what it does> (by name, by signature, or --like <file>), look the area up in docs/repo-map.md, and read the README.md of the folder. If something already does the job, use it or extend it.`
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: text } }))
} catch (e) {
  console.error(`new-file-reminder: the hook failed (${e instanceof Error ? e.message : String(e)}). No reminder was given.`)
  process.exit(1)
}
process.exit(0)
