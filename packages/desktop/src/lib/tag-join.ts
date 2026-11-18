import { useSyncExternalStore } from 'react'

// A tag renamed to a name another tag has joins the two, once asked (your
// answer of 2026-11-18, `commitTagName`): the other tag's rows take this
// one, which then takes the name, keeping its colour, fields and what Aleph
// uses it for. One question at a time, asked by `TagJoinDialog`, mounted
// once, as the sort-off question is (`lib/sort-off.ts`).

export interface TagJoinQuestion {
  /** The tag being renamed, by its name before. */
  from: string
  /** The name it was given, another tag's. */
  into: string
  /** The rows that other tag is on. */
  rows: number
}

let asking: { question: TagJoinQuestion; resolve: (yes: boolean) => void } | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

export function useTagJoinQuestion(): TagJoinQuestion | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => asking?.question ?? null,
  )
}

export function answerTagJoin(yes: boolean): void {
  const a = asking
  asking = null
  changed()
  a?.resolve(yes)
}

/** Asks whether to join `from` into `into`; true on Join. */
export function askTagJoin(question: TagJoinQuestion): Promise<boolean> {
  asking?.resolve(false)
  return new Promise((resolve) => {
    asking = { question, resolve }
    changed()
  })
}
