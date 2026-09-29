// Reading the org file Aleph writes, in tests. Pure, so both the main
// process's unit tests and the e2e specs (which can't load SQLite's native
// module) import it.
//
// Every row carries a property drawer (docs/plans/row-ids-and-times.md), so a
// test about the outline's shape (order, notes, planning lines) compares the
// text with the property drawers taken out. Other drawers, a LOGBOOK say,
// stay: they are the user's text.

export function withoutPropertyDrawers(text: string): string {
  return text.replace(/^:PROPERTIES:\n(?:.*\n)*?:END:\n/gmu, '')
}
