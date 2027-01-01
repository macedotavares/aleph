import type { BlockWithPlacement, PrivateRowPlace } from '@aleph/shared'

// Where a list draws the private places a shared node keeps in it
// (docs/plans/private-rows.md): the grey "private node" rows. Each goes with
// the row it follows, by position, so a list held in part draws it beside
// that row; one ahead of every row goes with none. In a list a view sorts or
// groups they have no value to be placed by, and all follow the last row.

/** The private places to draw after each row, by its placement; under null, those ahead of the first. */
export type PrivatesAfter = ReadonlyMap<string | null, readonly PrivateRowPlace[]>

const NONE: PrivatesAfter = new Map()

/** Whether a view orders the list, so its rows' positions say nothing of where they show. */
const ordered = (rows: readonly BlockWithPlacement[]): boolean => rows.some((row) => row.view !== undefined && (row.view.sorted || row.view.group !== null))

/** `privates` by the row of `rows` each follows: after a row at the same position, and after the last one shown where a view orders them. */
export function privatesAfter(rows: readonly BlockWithPlacement[], privates: readonly PrivateRowPlace[]): PrivatesAfter {
  if (privates.length === 0) return NONE
  const places = [...privates].sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))
  if (ordered(rows)) {
    const last = rows.reduce((at, row) => ((row.view?.rank ?? 0) >= (at.view?.rank ?? 0) ? row : at))
    return new Map([[last.placement.id, places]])
  }
  const inFile = rows.map((row) => row.placement).sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))
  const out = new Map<string | null, PrivateRowPlace[]>()
  let next = 0
  for (const place of places) {
    while (next < inFile.length && (inFile[next]?.position ?? '') <= place.position) next++
    const after = inFile[next - 1]?.id ?? null
    const beside = out.get(after)
    if (beside === undefined) out.set(after, [place])
    else beside.push(place)
  }
  return out
}

/** Those of `privates` that follow a row still held, `held`, of the rows held before, `rows`; those ahead of every row go with the first. */
export function privatesWith(rows: readonly BlockWithPlacement[], privates: readonly PrivateRowPlace[], held: ReadonlySet<string>): readonly PrivateRowPlace[] {
  const first = rows[0]?.placement.id
  const kept = [...privatesAfter(rows, privates)].flatMap(([after, places]) => (held.has(after ?? first ?? '') ? places : []))
  return kept.length === privates.length ? privates : kept
}

/** As many private rows in a row as a list draws; the rest are counted in one row after them. */
const RUN_SHOWS = 50

/** What a run of private places draws: each of its first ones, and one entry that counts the rest. */
export type PrivateEntry = { kind: 'private'; id: string } | { kind: 'private-more'; id: string; count: number }

export function privateEntries(places: readonly PrivateRowPlace[] | undefined): PrivateEntry[] {
  if (places === undefined) return []
  const out: PrivateEntry[] = places.slice(0, RUN_SHOWS).map(({ id }) => ({ kind: 'private', id }))
  const first = places[RUN_SHOWS]
  if (first !== undefined) out.push({ kind: 'private-more', id: first.id, count: places.length - RUN_SHOWS })
  return out
}
