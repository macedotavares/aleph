// A code block's language in the phone's snapshot (backlog #1781): the id of
// the bundled language its header names, which the phone colours with the
// Mac's token colours. A header naming none, or one the app doesn't colour,
// gives none; the Mac's guess from the code is not made for the phone.
// The headers come with the one read `loadSerializeData` makes.

import { CODE_KIND, codeLanguageByName, headerLanguage, type BlockKind } from '@aleph/shared'

/** `{ codeLanguage }` for a code block whose header `header` names a bundled language, else `{}`. */
export function snapshotCode(kind: BlockKind | undefined, header: string | undefined): { codeLanguage?: string } {
  const language = kind === CODE_KIND ? codeLanguageByName(headerLanguage(header)) : null
  return language === null ? {} : { codeLanguage: language.id }
}
