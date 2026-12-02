#!/usr/bin/env node
// PreToolUse hook (docs/quality/gates.md, The Claude Code hooks): refuses what
// would loosen a gate. An edit to a protected file, a shell command that
// writes one, `--no-verify`, `LEFTHOOK=0`, `eslint --suppress-all` and a
// `ratchet:` commit are denied with the reason, which the session reads. The
// rules are in gate-lib.mjs. The override (ALEPH_GATES_OVERRIDE, set by the
// person who starts Claude Code) lets a protected file be edited; it never
// lets the commit hooks be skipped.
//
// Contract (Claude Code hooks reference): input on stdin as JSON
// (`tool_name`, `tool_input`, `cwd`); a denial is exit 0 with
// `hookSpecificOutput.permissionDecision: "deny"` and a reason on stdout.
import { toolVerdict } from './gate-lib.mjs'
import { findRoot, readInput } from './io.mjs'

try {
  const input = await readInput()
  if (input === null) {
    console.error('pre-tool-use: no input to read. The tool call was not checked.')
    process.exit(1)
  }
  const file = input.tool_input?.file_path ?? input.tool_input?.notebook_path
  const root = typeof file === 'string' ? findRoot(file) : null
  const why = toolVerdict(input, root)
  if (why !== null) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why } }))
  }
  process.exit(0)
} catch (e) {
  // A failure of the hook itself must not stop all work: it is a notice (any exit but 0 and 2 lets the call run), and the commit hooks and the ratchet still stand.
  console.error(`pre-tool-use: the hook failed (${e instanceof Error ? e.message : String(e)}). The tool call was not checked.`)
  process.exit(1)
}
