#!/usr/bin/env node
// Puts the session board in front of every session, on the Mac and in the
// cloud. The board is the open issues labelled `note` of
// macedotavares/aleph-backlog (CLAUDE.md, The session board): its rule is to
// read it at the start, before each task and before each push, and this hook
// does the reading, so no session has to remember to.
//
// Events (all wired in .claude/settings.json):
//   SessionStart      every open note, so the first reply can say what each holds
//   UserPromptSubmit  the notes new or changed since this session last looked
//   PreToolUse        the same, only for a Bash call that runs `git push`
//   PostToolUse       the same, at most every 45 seconds, so a long run of tool
//                     calls still meets a note posted meanwhile
//
// The same hook watches the user's Inbox (the rows he writes in Aleph under
// 🔘 Aleph › ✅ Tasks): a session on the Mac is told of each row it has not
// yet seen, so the Inbox is filed without his asking (docs/backlog.md, Filing).
// The cloud has no workspace, so there the read fails and stays silent.
//
// Silent when nothing is new and on any error: a hook that fails never gets in
// a session's way (errors go to <state dir>/error.log). Each session's record
// of what it has seen is <state dir>/<session id>.json, the state dir being
// ~/.claude/cache/session-board.
//
// The call is `gh api` (REST, the one way the cloud allows). On the Mac it uses
// the macedotavares token without switching the machine's active gh account;
// where that account is not there, as in the cloud, the ambient login serves.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readInput } from './io.mjs'

const REPO = 'macedotavares/aleph-backlog'
const ACCOUNT = 'macedotavares'
const STATE_DIR = process.env.ALEPH_BOARD_STATE_DIR ?? path.join(os.homedir(), '.claude', 'cache', 'session-board')
/** Seconds between two looks, by event. PostToolUse fires on every tool call. */
const THROTTLE = { SessionStart: 0, UserPromptSubmit: 0, PreToolUse: 0, PostToolUse: 45 }
/** Seconds between two Inbox reads on PostToolUse (a read costs about 1.3 s). */
const INBOX_THROTTLE = 90
const ROOT = process.env.CLAUDE_PROJECT_DIR ?? path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..')
const KINDS = new Set(['working', 'handoff', 'caution', 'report', 'ask'])
const PUSH = /\bgit\s+(?:-C\s+\S+\s+)?push\b/
const WEEK_MS = 7 * 86_400_000

const gh = (args, env) => execFileSync('gh', args, { encoding: 'utf8', timeout: 8000, env, stdio: ['ignore', 'pipe', 'ignore'] })

function fetchNotes() {
  let env = process.env
  try {
    const token = gh(['auth', 'token', '--user', ACCOUNT], process.env).trim()
    if (token !== '') env = { ...process.env, GH_TOKEN: token }
  } catch {
    // why: no such account here (the cloud); the ambient login is used
  }
  const out = gh(['api', '-X', 'GET', `repos/${REPO}/issues`, '-f', 'labels=note', '-f', 'state=open', '-f', 'per_page=100'], env)
  return JSON.parse(out).filter((i) => i.pull_request === undefined)
}

function age(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (s < 90) return 'just now'
  if (s < 5400) return `${Math.round(s / 60)} min ago`
  if (s < 129_600) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86_400)} d ago`
}

function line(issue, tag = '') {
  const shown = issue.labels.map((l) => l.name).filter((n) => KINDS.has(n) || n.startsWith('for:'))
  const first = (issue.body ?? '').trim().split('\n')[0]
  const sender = first.startsWith('From:') ? `\n    ${first.slice(0, 240)}` : ''
  const comments = issue.comments > 0 ? `, ${issue.comments} comments` : ''
  return `- ${tag}#${issue.number} [${shown.join(', ') || 'note'}] ${issue.title} (${age(issue.updated_at)}${comments})${sender}`
}

/** The Inbox's rows as `id text`, or null when it can't be read here. */
function readInbox() {
  try {
    const out = execFileSync('pnpm', ['--dir', path.join(ROOT, 'packages', 'desktop'), '--silent', 'backlog', 'show', 'inbox'], {
      encoding: 'utf8',
      timeout: 8000,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    const rows = {}
    for (const l of out.split('\n')) {
      const m = /^\s*(01[0-9a-f]{6}(?:-[0-9a-f]+)?) (.*)$/.exec(l)
      if (m !== null) rows[m[1]] = m[2].slice(0, 200)
    }
    return rows
  } catch {
    return null // why: no workspace here (the cloud), or the tool failed; the hook stays silent
  }
}

const emit = (event, text) => process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } }))

async function main() {
  const data = await readInput()
  const event = data?.hook_event_name
  if (data === null || !(event in THROTTLE)) return
  if (event === 'PreToolUse' && !(data.tool_name === 'Bash' && PUSH.test(data.tool_input?.command ?? ''))) return

  const sid = String(data.session_id ?? '').replace(/[^A-Za-z0-9_-]/g, '') || 'unknown'
  fs.mkdirSync(STATE_DIR, { recursive: true })
  const file = path.join(STATE_DIR, `${sid}.json`)
  let state = null
  if (event !== 'SessionStart' && fs.existsSync(file)) state = JSON.parse(fs.readFileSync(file, 'utf8'))
  const now = Date.now()
  if (state !== null && now - state.checked < THROTTLE[event] * 1000) return

  const notes = fetchNotes()
  const inbox =
    event === 'PreToolUse' || (state !== null && event === 'PostToolUse' && now - (state.inboxChecked ?? 0) < INBOX_THROTTLE * 1000) ? null : readInbox()
  const inboxSeen = inbox === null ? (state?.inboxSeen ?? []) : Object.keys(inbox)
  const inboxNew = inbox === null ? [] : Object.entries(inbox).filter(([id]) => !(state?.inboxSeen ?? []).includes(id))
  fs.writeFileSync(
    file,
    JSON.stringify({
      checked: now,
      inboxChecked: inbox === null ? (state?.inboxChecked ?? 0) : now,
      inboxSeen,
      seen: Object.fromEntries(notes.map((i) => [String(i.number), i.updated_at])),
    }),
  )
  if (event === 'SessionStart') {
    for (const name of fs.readdirSync(STATE_DIR)) {
      const p = path.join(STATE_DIR, name)
      if (name.endsWith('.json') && now - fs.statSync(p).mtimeMs > WEEK_MS) fs.rmSync(p) // records of sessions long gone
    }
  }

  const how = `Read a note: gh api repos/${REPO}/issues/<n> (and /comments).`
  const parts = []
  if (state === null) {
    // a session's first look: all of it
    if (notes.length > 0) {
      notes.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      parts.push(
        `Session board (${REPO}, label note): ${notes.length} open notes. Read each one aimed at you before the first task and say in your first reply what each holds and what you will do. Reply on the board when you act on one. Sessions running on the Mac can also be reached directly with SendMessage (global CLAUDE.md, Working as a team).\n${notes.map((i) => line(i)).join('\n')}\n${how}`,
      )
    }
  } else {
    const fresh = notes.filter((i) => !(String(i.number) in state.seen))
    const changed = notes.filter((i) => String(i.number) in state.seen && state.seen[String(i.number)] !== i.updated_at)
    if (fresh.length + changed.length > 0) {
      const rows = [...fresh.map((i) => line(i, 'NEW ')), ...changed.map((i) => line(i, 'UPDATED '))]
      parts.push(
        `Session board: ${rows.length} note(s) new or changed since your last look. Read the ones aimed at you now and act on them before going on. Two sessions can hold the same files, so a note naming files you are about to touch comes first.\n${rows.join('\n')}\n${how}`,
      )
    }
  }
  if (inboxNew.length > 0) {
    parts.push(
      `Inbox: ${inboxNew.length} row(s) the user wrote that this session has not seen. File them now, between tasks and without being asked (docs/backlog.md, Filing: re-read the Inbox right before apply, one issue per row, trash the row after). Check each against the Phase 1 exit tests (docs/plans/phase-1-exit.md) and any CRITICAL in his words: such a row goes to the top of Next up. Say in your next reply what was filed and whether any row skipped the list.\n${inboxNew.map(([id, text]) => `- ${id} ${text}`).join('\n')}`,
    )
  }
  if (parts.length > 0) emit(event, parts.join('\n\n'))
}

try {
  await main()
} catch (e) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true })
    fs.appendFileSync(path.join(STATE_DIR, 'error.log'), `${new Date().toISOString()} ${e instanceof Error ? e.message : String(e)}\n`)
  } catch {
    // why: nowhere left to say so, and the session must go on
  }
}
process.exit(0)
