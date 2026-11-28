// A node many values name (EA15b part 9): `estado`'s value `done` on each of
// a number of rows, the node with a row of its own in Home. Values written in
// the holders' drawers, which a load still reads, so a source of 20,000
// holders stays small. The counting tests of part 9 measure a write or a read
// at two sizes of it.

const STAMP = '[2026-11-28 Sat 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

export const ROOT = '00000000-0000-0000-0000-000000000001'
export const HOME = '00000000-0000-0000-0000-000000000008'
export const DEFINITIONS = '00000000-0000-0000-0000-000000000005'
/** The node the values name. */
export const NAMED = 'a9000000-0000-4000-a000-000000000001'
/** The field's definition, `estado`. */
export const ESTADO = 'a9000000-0000-4000-a000-000000000002'
/** The parent of the holders. */
export const HOLDERS = 'a9000000-0000-4000-a000-000000000003'
/** A row under Home that holds no value. */
export const LOOSE = 'a9000000-0000-4000-a000-000000000004'
export const holder = (n: number): string => `a9100000-0000-4000-a000-${String(n).padStart(12, '0')}`

export const TAGS = '00000000-0000-0000-0000-000000000004'
/** A tag whose rows are tasks, their box mapped to `finished`. */
export const CHORE = 'a9000000-0000-4000-a000-000000000005'
/** A Boolean field. */
export const FINISHED = 'a9000000-0000-4000-a000-000000000006'

/**
 * The workspace: Home holds the node `done`, a loose row and `Tasks`, whose
 * `count` rows each name `done` in `estado`. With `boxes`, a tag `chore`
 * makes its rows tasks, their box mapped to the Boolean field `finished`.
 */
export function namedSource(count: number, { boxes = false }: { boxes?: boolean } = {}): string {
  let rows = ''
  for (let n = 0; n < count; n++) rows += `**** Task ${n}\n${drawer(holder(n), `:estado: [[id:${NAMED}][done]]\n`)}`
  return (
    `* Root\n${drawer(ROOT)}` +
    `** Home\n${drawer(HOME)}` +
    `*** done\n${drawer(NAMED)}` +
    `*** A loose row\n${drawer(LOOSE)}` +
    `*** Tasks\n${drawer(HOLDERS)}` +
    rows +
    (boxes
      ? `** Tags\n${drawer(TAGS)}` +
        `*** chore\n${drawer(CHORE, `:TASK: on\n:TASK_FIELD: [[id:${FINISHED}][finished]]\n`)}`
      : '') +
    `** Properties\n${drawer(DEFINITIONS)}` +
    `*** estado\n${drawer(ESTADO, ':TYPE: free\n')}` +
    (boxes ? `*** finished\n${drawer(FINISHED, ':TYPE: boolean\n')}` : '')
  )
}
