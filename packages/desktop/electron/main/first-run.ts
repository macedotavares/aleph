// The first workspace on a Mac starts with tips (docs/plans/first-run-tips.md).
//
// The Welcome screen shows while Aleph has no workspace, and the workspace
// it creates gets `first-run.org` in place of an empty file. Each tip is a
// row that shows its feature in place: a tagged row, a link, a search node.
//
// The template is plain org, and the open reads it like a file written in
// Emacs: a heading with no `:ID:` gets a fresh one, and the write after the
// load gives every heading its drawer. Only what a link or the calendar
// needs is filled in here:
//   {{id:name}}   a fresh id, the same one for each use of the name
//   {{year}} {{month}} {{day}}   today on the user's clock, as the calendar
//                                heads it ("2026", "2026-10 October",
//                                "2026-10-12 Monday")
//   {{today}}     today as a link to it is labelled ("Monday, 12 October")
// Lines before the first heading are notes for whoever edits the template,
// and are dropped.

import { MONTH_NAMES, newBlockId, dayHeading, formatDayLabel, monthHeading, present } from '@aleph/shared'
import template from './first-run.org?raw'

export function firstRunOrg(today: Date = new Date(), newId: () => string = () => newBlockId(today.getTime())): string {
  const ids = new Map<string, string>()
  const body = template.slice(Math.max(0, template.search(/^\* /m)))
  const month = present(MONTH_NAMES[today.getMonth()])
  return body.replace(/\{\{(id:[\w-]+|year|month|day|today)\}\}/g, (_match, key: string) => {
    if (key === 'year') return String(today.getFullYear())
    if (key === 'month') return monthHeading(today.getFullYear(), today.getMonth() + 1)
    if (key === 'day') return dayHeading(today.getFullYear(), today.getMonth() + 1, today.getDate())
    if (key === 'today') return formatDayLabel(today.getDate(), month, today.getFullYear())
    const name = key.slice('id:'.length)
    let id = ids.get(name)
    if (id === undefined) {
      id = newId()
      ids.set(name, id)
    }
    return id
  })
}
