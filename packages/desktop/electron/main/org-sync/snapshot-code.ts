// A code block's language in the phone's snapshot (backlog #1781, #1791): the
// id of the bundled language the phone colours it with, which it paints with
// the Mac's token colours. A header that names a language the Mac colours
// gives that one. A header naming none gives the language the Mac's renderer
// guesses from the code (`detectLanguage`, the same grammars, options and
// thresholds), or none when the guess is too weak. A header naming a
// language the Mac doesn't colour gives none, as it does on the Mac.
// The headers come with the one read `loadSerializeData` makes.
//
// A guess costs time, so each block's answer is kept with a hash of its text,
// in memory for the session, and made again only when the text changed.

import { createHash } from 'node:crypto'
import { CODE_KIND, codeLanguageByName, headerLanguage, type BlockKind } from '@aleph/shared'
import { detectLanguage } from '@aleph/shared/code-detect'

/** A block's last guess, and the hash of the text it was made from. */
const guesses = new Map<string, { hash: string; language: string | null }>()
/** Blocks kept before the cache starts over: a guess is cheap to make again. */
const KEPT_LIMIT = 50_000

/** The language the renderer guesses for the block `id` holding `text`, made again only when `text` changed. */
function guessedLanguage(id: string, text: string): string | null {
  const hash = createHash('sha1').update(text).digest('hex')
  const kept = guesses.get(id)
  if (kept?.hash === hash) return kept.language
  const language = detectLanguage(text)
  if (guesses.size >= KEPT_LIMIT) guesses.clear()
  guesses.set(id, { hash, language })
  return language
}

/** Forget every kept guess. For tests. */
export function forgetGuesses(): void {
  guesses.clear()
}

/**
 * `{ codeLanguage }` for the code block `id` holding `text`, whose header is `header`: the bundled
 * language the header names, else the one the Mac guesses from `text`; `{}` for none.
 */
export function snapshotCode(kind: BlockKind | undefined, header: string | undefined, id: string, text: string): { codeLanguage?: string } {
  if (kind !== CODE_KIND) return {}
  const named = headerLanguage(header)
  const language = named === null ? guessedLanguage(id, text) : (codeLanguageByName(named)?.id ?? null)
  return language === null ? {} : { codeLanguage: language }
}
