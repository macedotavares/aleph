// The two checked helpers SQL text is built from. `aleph/no-sql-interpolation`
// lets a template hold a call to either one, since each checks its argument
// before the text exists. A value goes in as a bound `?`, never in the text.

/** A list of `n` `?`, joined by `separator`: `placeholders(3)` is `?, ?, ?`. `placeholders(0)` is the empty string, the list SQLite reads as no value (`IN ()`). Throws unless `n` is a whole number of at least 0. */
export function placeholders(n: number, separator = ', '): string {
  if (!Number.isInteger(n) || n < 0) throw new Error(`placeholders needs a whole number of at least 0, got ${String(n)}`)
  return Array.from({ length: n }, () => '?').join(separator)
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?$/

/** A table or column name taken from code at run time, with at most a schema before it (`main.blocks`, `temp.document_change`). Throws unless it is a plain identifier. */
export function quoteIdent(name: string): string {
  if (!IDENTIFIER.test(name)) throw new Error(`quoteIdent needs a plain identifier, got ${JSON.stringify(name)}`)
  return name
}
