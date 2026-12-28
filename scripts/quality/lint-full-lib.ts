// What the full lint found (backlog #2138; docs/quality/gates.md, Lint): the
// violations over a frozen count, and the frozen counts a fix left too high.
// `lint-full.ts` runs ESLint and prints these; this file holds what can be tested
// without running it.

/** `eslint-suppressions.json`: each file's frozen count, by rule. */
export type Suppressions = Record<string, Record<string, { count: number }>>

/** A frozen count higher than what the file holds today: the file could take that many new violations unseen. */
export interface Stale {
  file: string
  rule: string
  frozen: number
  found: number
}

/** A violation ESLint reports: one over the frozen count, or in a file or rule with none. */
export interface Violation {
  file: string
  line: number
  rule: string
  message: string
}

/** One finding as a GitHub annotation would place it: the file and line it points at, and what it says. */
export interface Finding {
  path: string
  line: number
  title: string
  message: string
}

/** ESLint's JSON report, the fields read here. */
export interface EslintResult {
  filePath: string
  messages: { ruleId: string | null; severity: number; message: string; line?: number }[]
}

/**
 * The counts `before` holds that `after` lowered or dropped. `after` is the list
 * ESLint wrote with `--prune-suppressions`, which only ever lowers a count.
 */
export function staleCounts(before: Suppressions, after: Suppressions): Stale[] {
  const out: Stale[] = []
  for (const [file, rules] of Object.entries(before)) {
    for (const [rule, { count }] of Object.entries(rules)) {
      const found = after[file]?.[rule]?.count ?? 0
      if (found < count) out.push({ file, rule, frozen: count, found })
    }
  }
  return out.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0))
}

/** The errors of ESLint's report, with paths from the repository's root. */
export function violations(results: EslintResult[], root: string): Violation[] {
  const prefix = root.endsWith('/') ? root : `${root}/`
  return results.flatMap((r) =>
    r.messages
      .filter((m) => m.severity === 2)
      .map((m) => ({
        file: r.filePath.startsWith(prefix) ? r.filePath.slice(prefix.length) : r.filePath,
        line: m.line ?? 1,
        rule: m.ruleId ?? 'parse',
        message: m.message.split('\n')[0] ?? '',
      })),
  )
}

/** The line of `text` (the frozen list as written) that holds `rule`'s count under `file`, or 1. */
export function entryLine(text: string, file: string, rule: string): number {
  const lines = text.split('\n')
  const at = lines.findIndex((l) => l.trimStart().startsWith(`${JSON.stringify(file)}:`))
  if (at < 0) return 1
  for (let i = at + 1; i < lines.length; i++) {
    const l = lines[i] as string
    if (l.trimStart().startsWith(`${JSON.stringify(rule)}:`)) return i + 1
    if (/^ {2}"/.test(l)) break
  }
  return at + 1
}

/** Both kinds of finding, each where a reader should look: the frozen list's entry, or the violation's line. */
export function findings(stale: Stale[], found: Violation[], listText: string, listPath: string): Finding[] {
  return [
    ...stale.map((s) => ({
      path: listPath,
      line: entryLine(listText, s.file, s.rule),
      title: 'A frozen count went stale',
      message: `${s.file} › ${s.rule}: frozen ${s.frozen}, found ${s.found}. The Gates session lowers it with pnpm lint:prune.`,
    })),
    ...found.map((v) => ({
      path: v.file,
      line: v.line,
      title: `ESLint: ${v.rule}`,
      message: `${v.rule}: ${v.message}`,
    })),
  ]
}

/** A finding as GitHub's workflow command, its text escaped as the runner reads it. */
export function annotation(f: Finding): string {
  const data = (s: string): string => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
  const property = (s: string): string => data(s).replace(/:/g, '%3A').replace(/,/g, '%2C')
  return `::error file=${property(f.path)},line=${f.line},title=${property(f.title)}::${data(f.message)}`
}
