import { oneQuestion } from './one-question.js'

// A tag renamed to a name another tag has joins the two, once asked (your
// answer of 2026-11-18, `commitTagName`): the other tag's rows take this
// one, which then takes the name, keeping its colour, fields and what Aleph
// uses it for. One question at a time, asked by `TagJoinDialog`, mounted
// once, as the sort-off question is (`lib/sort-off.ts`).

interface TagJoinQuestion {
  /** The tag being renamed, by its name before. */
  from: string
  /** The name it was given, another tag's. */
  into: string
  /** The rows that other tag is on. */
  rows: number
}

const tagJoin = oneQuestion<TagJoinQuestion>()
export const useTagJoinQuestion = tagJoin.useQuestion
export const answerTagJoin = tagJoin.answer
/** Asks whether to join `from` into `into`; true on Join. */
export const askTagJoin = tagJoin.ask
