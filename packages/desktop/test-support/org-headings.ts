// Writing a fixture's org text, in tests: a block's property drawer and its
// heading, as Aleph writes them (CLAUDE.md, Org File Serialization Rules, 1).
// Pure, so the main process's unit tests and the e2e specs both import it.
// Reading what Aleph wrote back is `org-text.ts`.

/** When a fixture's blocks were made, for a test that reads no block's time. */
export const STAMP = '[2026-10-06 Tue 09:00]'

/** A fixture's two builders, every block made at one time. */
interface OrgHeadings {
  /** A block's property drawer: its `:ID:`, its `:CREATED:`, its `:UPDATED:` when the fixture has one, then `extra`, whole lines each ending in a newline. */
  drawer: (id: string, extra?: string) => string
  /** A heading at `level` with its title and its drawer. */
  heading: (level: number, title: string, id: string, extra?: string) => string
}

/** The builders for a fixture whose blocks were made at `created`, and changed at `updated` when given. */
export function madeAt(created: string, updated?: string): OrgHeadings {
  const times = `:CREATED: ${created}\n${updated === undefined ? '' : `:UPDATED: ${updated}\n`}`
  const drawer = (id: string, extra = ''): string => `:PROPERTIES:\n:ID: ${id}\n${times}${extra}:END:\n`
  return { drawer, heading: (level, title, id, extra = '') => `${'*'.repeat(level)} ${title}\n${drawer(id, extra)}` }
}

/** The builders at `STAMP`, for a test that reads no block's time. */
export const { drawer, heading } = madeAt(STAMP)
