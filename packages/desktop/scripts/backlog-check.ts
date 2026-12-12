// `pnpm backlog:check`: finds what keeps the backlog from staying clean (docs/backlog.md, Next up).
// Read-only. Run it at the start of "what's next?" and before a push.
import { execFileSync } from 'node:child_process'

const REPO = 'macedotavares/aleph-backlog'
const DAY = 86_400_000

interface Issue {
  number: number
  title: string
  body: string | null
  updated_at: string
  state: string
  labels: Array<{ name: string }>
  pull_request?: unknown
}

function gh(path: string): unknown {
  return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }))
}

function openIssues(): Issue[] {
  const all: Issue[] = []
  for (let page = 1; ; page++) {
    const rows = gh(`repos/${REPO}/issues?state=open&per_page=100&page=${page}`) as Issue[]
    all.push(...rows.filter((r) => !r.pull_request))
    if (rows.length < 100) return all
  }
}

const has = (i: Issue, label: string): boolean => i.labels.some((l) => l.name === label)
const age = (i: Issue): number => (Date.now() - Date.parse(i.updated_at)) / DAY

const open = openIssues()
const notes = open.filter((i) => has(i, 'note'))
const items = open.filter((i) => !has(i, 'note') && !has(i, 'board') && !has(i, 'queue'))
const problems: string[] = []

// 1. Open items a commit in main closes with a `Closes` line.
const log = execFileSync('git', ['log', 'main', '--format=%h%x09%B%x00'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
const closed = new Map<number, string>()
for (const entry of log.split('\0')) {
  const sha = entry.trim().split('\t')[0] ?? ''
  for (const c of entry.matchAll(/Closes macedotavares\/aleph-backlog#(\d+)/g)) closed.set(Number(c[1]), sha)
}
for (const i of items) {
  const sha = closed.get(i.number)
  if (sha) problems.push(`#${i.number} is open, and ${sha} in main closes it: close it with its Status`)
}

// 2. Notes: open only while someone must act on them.
for (const n of notes) {
  if (age(n) > 2) problems.push(`note #${n.number} is ${Math.floor(age(n))} days old: close it, or act on it`)
}

// 3. In-progress items nobody has touched.
for (const i of items) {
  if (has(i, 'in-progress') && age(i) > 3) {
    problems.push(`#${i.number} is in-progress and untouched for ${Math.floor(age(i))} days: finish it or take the label off`)
  }
}

// 4. Next up rows whose issue is closed or missing, and open ready items missing from nothing.
const queue = open.find((i) => has(i, 'queue'))
if (!queue) {
  problems.push('there is no open issue labelled queue (Next up)')
} else {
  const openNumbers = new Set(open.map((i) => i.number))
  for (const m of (queue.body ?? '').matchAll(/^- \[[ x]\] .*?#(\d+)/gm)) {
    const n = Number(m[1])
    if (!openNumbers.has(n)) problems.push(`Next up lists #${n}, whose issue is closed: delete the row`)
  }
}

// 5. Questions waiting on the user.
const waiting = items.filter((i) => has(i, 'question') || has(i, 'ask-first'))

console.log(`open items ${items.length}, open notes ${notes.length}, waiting on you ${waiting.length}`)
if (waiting.length > 0) console.log(`waiting on you: ${waiting.map((i) => `#${i.number}`).join(' ')}`)
if (problems.length === 0) console.log('backlog:check: clean')
else {
  console.log(problems.map((p) => `- ${p}`).join('\n'))
  process.exitCode = 1
}
