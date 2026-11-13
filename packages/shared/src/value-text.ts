// How a search compares a field's value with the text a clause names ("is",
// "is not", "is one of", "is all of"), as Notion and Airtable compare a
// filter's text: letter case and the space around it left out. Accents
// count, so "Lá" and "La" are two values. The search's statements call it as
// `aleph_fold` (desktop `db/query-functions.ts`), and the value picker
// groups the values in use by it, so each count is what its clause returns.

/** A value's text as a search compares it. */
export function foldValueText(text: string): string {
  return text.normalize('NFC').trim().toLowerCase()
}
