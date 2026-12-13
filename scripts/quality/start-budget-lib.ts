// The start budget's measures (docs/plans/lighter-process.md, items 6 and 11), apart from the
// command in start-budget.ts so its test reads them without running the hooks. A token is
// counted as four characters, the usual estimate for English prose and code.

export const MAX_LINES = 200
export const MAX_TOKENS = 12_000

export const tokens = (text: string): number => Math.ceil(text.length / 4)

export const lines = (text: string): number => text.replace(/\n$/, '').split('\n').length

/** What a session's start reads: CLAUDE.md and the text each SessionStart hook printed. */
export const startTokens = (claudeMd: string, printed: Record<string, string>): number =>
  tokens(claudeMd) + Object.values(printed).reduce((sum, t) => sum + tokens(t), 0)

/** The findings for CLAUDE.md's text and the text each start hook printed. Empty: within both budgets. */
export function startFindings(claudeMd: string, printed: Record<string, string>): string[] {
  const findings: string[] = []
  const n = lines(claudeMd)
  if (n > MAX_LINES) findings.push(`CLAUDE.md has ${n} lines, past ${MAX_LINES}: move what an area needs to its doc`)
  const total = startTokens(claudeMd, printed)
  if (total > MAX_TOKENS) findings.push(`a session's start reads about ${total} tokens, past ${MAX_TOKENS}`)
  return findings
}
