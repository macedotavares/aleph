// A reload by file reads in part and by window (EA15b part 4, parts c and d; split of reload.test.ts, docs/plans/split-reload.md, step 8): a month of
// 2,000 pages read for the headings that differ, the trash entries that ask for a page by heading, and the files none of it reads whole. The cases
// run the reload by file of `reload-files.ts` over the cuts of `reload-parts.ts` and the Trash's asks of `reload-trash.ts`, and hold each to a full load.
import { describe, expect, it } from 'vitest'
import type { WorkspaceTexts } from './reload-types.js'
import { splitText } from '@aleph/org'
import { dayHeading, hostTimeZone, monthHeading, present, yearBlockId } from '@aleph/shared'
import {
  NOW,
  rng,
  headings,
  HOME,
  LIBRARY,
  CALENDAR,
  stepped,
  reads,
  compareByFiles,
  compareByFilesInSteps,
  removed,
  idsOf,
} from '../../../test-support/reload-harness.js'

describe('a reload by file builds what a full load of the folder builds (EA12a)', () => {
  it('a word changed in a month of 2,000 pages of 5 rows reads two headings', () => {
    const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-01-05 Mon 10:00]\n:END:\n`
    const id = (page: number, row: number) => `99999999-0000-4000-a000-${String(page * 10 + row).padStart(12, '0')}`
    const pages: string[] = []
    for (let page = 1; page <= 2000; page++) {
      pages.push(`*** Page ${page}\n${drawer(id(page, 0))}`)
      for (let row = 1; row <= 5; row++) pages.push(`**** Row ${row} of page ${page}\n${drawer(id(page, row))}`)
    }
    const source = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer(HOME)}** Library\n${drawer(LIBRARY)}${pages.join('')}`
    const diff = compareByFiles(
      (texts) => {
        const text = texts.text.replace('* Row 3 of page 1200\n', '* Row 3 of page 1200, edited\n')
        if (text === texts.text) throw new Error('the month holds no such row')
        return { ...texts, text }
      },
      { text: source, trash: '' },
    )
    expect(diff).toBe('')
    expect(reads.kept).toBe(2)
    expect(reads.whole).toBe(0)
  }, 120_000)

  // A list read by its window (EA15b part 4c): the pages before the new one
  // read alike in both texts and are left out, but for the last of them, the
  // neighbour the Library's list is written after.
  it('a page added to a month of 2,000 pages reads 3 headings of it', async () => {
    const drawer = (id: string, day = '05 Mon') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-01-${day} 10:00]\n:END:\n`
    const id = (page: number, row: number) => `99999999-0000-4000-a000-${String(page * 10 + row).padStart(12, '0')}`
    const pages: string[] = []
    for (let page = 1; page <= 2000; page++) {
      pages.push(`*** Page ${page}\n${drawer(id(page, 0))}`)
      for (let row = 1; row <= 5; row++) pages.push(`**** Row ${row} of page ${page}\n${drawer(id(page, row))}`)
    }
    const source = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer(HOME)}** Library\n${drawer(LIBRARY)}${pages.join('')}`
    const diff = await compareByFilesInSteps(
      (texts) => {
        const lines = texts.text.split('\n')
        const last = headings(lines).find((h) => h.id === id(2000, 0))
        if (last === undefined) throw new Error('the month holds no such page')
        const stars = '*'.repeat(last.level)
        const added = `${stars} Page 2001\n${drawer(id(2001, 0), '06 Tue')}${stars}* Row 1 of page 2001\n${drawer(id(2001, 1), '06 Tue')}`
        lines.splice(last.end, 0, ...added.split('\n').slice(0, -1))
        return { ...texts, text: lines.join('\n') }
      },
      { text: source, trash: '' },
    )
    expect(diff).toBe('')
    expect(reads.kept).toBe(3)
    expect(reads.whole).toBe(0)
  }, 120_000)

  // Asks by heading (EA15b part 4c, E54): what a try needs of a file it
  // left out it asks by the headings it can name, and the file is cut down
  // to them and the ones above them.

  const pageDrawer = (id: string, at: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [${at}]\n:END:\n`
  const pageId = (m: number, page: number, row: number) => `99999999-0000-4000-a00${m}-${String(page * 10 + row).padStart(12, '0')}`
  /** A Library month of 30 pages of 2 rows, each page made two minutes after the one before; the page `tagged` carries a tag. */
  const monthOfPages = (m: number, day: string, tagged = 0): string => {
    const out: string[] = []
    for (let page = 1; page <= 30; page++) {
      const at = `2026-0${m}-${day} 10:${String(2 * (page - 1)).padStart(2, '0')}`
      out.push(`*** Page ${page} of month ${m}${page === tagged ? '  :topic:' : ''}\n${pageDrawer(pageId(m, page, 0), at)}`)
      for (let row = 1; row <= 2; row++) out.push(`**** Row ${row} of page ${page} of month ${m}\n${pageDrawer(pageId(m, page, row), at)}`)
    }
    return out.join('')
  }
  const rootAndHome = `* Root\n${pageDrawer('00000000-0000-0000-0000-000000000001', '2026-01-05 Mon 10:00')}** Home\n${pageDrawer(HOME, '2026-01-05 Mon 10:00')}`
  /** The ids of the headings a text holds, in its order. */

  // The Trash holds a page that went from the Library after a page of
  // February. January's last page is removed outside: the Library's list is
  // read, the entry is grafted into it after the page its place names, and
  // February, which nothing changed in, is read for that page alone.
  it('a trash entry after a page of another month reads that page alone', async () => {
    const after = pageId(2, 20, 0)
    const source = `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}${monthOfPages(1, '05 Mon')}${monthOfPages(2, '03 Tue')}`
    const trash =
      '* A page trashed from the Library\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000021\n' +
      ':CREATED: [2026-02-03 Tue 10:39]\n:UPDATED: [2026-02-03 Tue 10:39]\n:TRASHED: [2026-02-10 Tue 10:00]\n' +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${after}][Page 20 of month 2]]\n:END:\n`
    const diff = await compareByFilesInSteps(
      (before) => {
        if (!before.trash.includes(`[[id:${LIBRARY}][Library]] after [[id:${after}]`)) throw new Error('the trash entry went after another page')
        return removed(pageId(1, 30, 0))(before)
      },
      { text: source, trash },
    )
    expect(diff).toBe('')
    expect(reads.tries).toBe(2)
    // Both months in part: January by its window, February by the page asked for.
    expect([...reads.parts].sort()).toEqual(['library/2026-01.org', 'library/2026-02.org'])
    expect(idsOf(reads.after.get('library/2026-02.org'))).toEqual([after])
    expect(reads.whole).toBe(0)
  }, 120_000)

  // A page of the Library's January, tagged, so the Library keeps it, is
  // placed under a day of another year's October as well. The page's
  // heading is removed outside: its other place says where it is written
  // now, so that place is asked for, and October is cut down to the day and
  // the page's line under it.
  it('a block placed again reads its day’s place alone', () => {
    const page = pageId(1, 12, 0)
    const days: string[] = []
    for (let day = 1; day <= 20; day++) {
      days.push(`***** ${dayHeading(2025, 10, day)}\n`)
      for (let row = 1; row <= 3; row++) days.push(`****** Row ${row} of day ${day}\n${pageDrawer(pageId(9, day, row), '2025-10-01 Wed 09:00')}`)
      if (day === 7) days.push(`****** [[id:${page}][Page 12 of month 1]]\n`)
    }
    const calendar =
      `** Calendar\n:PROPERTIES:\n:ID: ${CALENDAR}\n:END:\n*** 2025\n:PROPERTIES:\n:ID: ${yearBlockId(2025)}\n:END:\n` +
      `**** ${monthHeading(2025, 10)}\n${days.join('')}`
    const source = `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}${monthOfPages(1, '05 Mon', 12)}${calendar}`
    const october = 'calendar/2025-10.org'
    const diff = compareByFiles(
      (before) => {
        if (!splitText(before.text, hostTimeZone(), NOW).get(october)?.includes(`[[id:${page}]`)) throw new Error('the day holds no place of the page')
        return removed(page)(before)
      },
      { text: source, trash: '' },
    )
    expect(diff).toBe('')
    expect(reads.tries).toBe(2)
    expect([...reads.parts].sort()).toEqual([october, 'library/2026-01.org'])
    // The day, and the page's line under it.
    expect((reads.after.get(october) ?? '').split('\n').filter((line) => /^\*+ /u.test(line))).toEqual([
      `* ${dayHeading(2025, 10, 7)}`,
      `** [[id:${page}][Page 12 of month 1]]`,
    ])
    expect(reads.whole).toBe(0)
  }, 120_000)

  // One round of asks (EA15b part 4c, step 4). The Trash holds a page that
  // went from the Library after a page of February with no rows, and a row
  // that went from under that page and from under a page of March, which
  // has none either. January's last page is removed outside. The first
  // entry names February's page; the second touches nothing the texts hold
  // until that page is asked for, and then names March's. Both are asked in
  // the first try, each month cut down to its page.
  it('a trash entry that reaches a third file through a page asked for is asked in the same try', async () => {
    const bare = (m: number) => pageId(m, 40, 0)
    const bareOf = (m: number, day: string) => `*** A page with no rows of month ${m}\n${pageDrawer(bare(m), `2026-0${m}-${day} 11:30`)}`
    const source =
      `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}` +
      `${monthOfPages(1, '05 Mon')}${monthOfPages(2, '03 Tue')}${bareOf(2, '03 Tue')}${monthOfPages(3, '03 Tue')}${bareOf(3, '03 Tue')}`
    const times = ':CREATED: [2026-03-04 Wed 10:39]\n:UPDATED: [2026-03-04 Wed 10:39]\n:TRASHED: [2026-03-10 Tue 10:00]\n'
    const trash =
      `* A page trashed from the Library\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000031\n${times}` +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${bare(2)}][A page with no rows of month 2]]\n:END:\n` +
      `* A row trashed from under two pages\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000032\n${times}` +
      `:TRASHED_FROM: [[id:${bare(2)}][A page with no rows of month 2]]\n` +
      `:TRASHED_FROM+: [[id:${bare(3)}][A page with no rows of month 3]]\n:END:\n`
    const diff = await compareByFilesInSteps(
      (before) => {
        if (!before.trash.includes(`:TRASHED_FROM+: [[id:${bare(3)}]`)) throw new Error('the row went from under one page')
        return removed(pageId(1, 30, 0))(before)
      },
      { text: source, trash },
    )
    expect(diff).toBe('')
    expect(reads.tries).toBe(2)
    expect([...reads.parts].sort()).toEqual(['library/2026-01.org', 'library/2026-02.org', 'library/2026-03.org'])
    expect(idsOf(reads.after.get('library/2026-02.org'))).toEqual([bare(2)])
    expect(idsOf(reads.after.get('library/2026-03.org'))).toEqual([bare(3)])
    expect(reads.whole).toBe(0)
  }, 120_000)

  // The comparison beside the Trash's asks (EA15b part 4c, step 4). The
  // Trash holds a page that went from the Library after a page of February,
  // and a tagged page of January is placed under a day of another year's
  // October as well. That page's heading is removed outside. The Trash asks
  // for February's page, and the comparison, run in the same try, for the
  // page's place under the day: one more read holds both.
  it('a trash entry’s page and a block’s other place are asked in the same try', () => {
    const page = pageId(1, 12, 0)
    const after = pageId(2, 20, 0)
    const days: string[] = []
    for (let day = 1; day <= 20; day++) {
      days.push(`***** ${dayHeading(2025, 10, day)}\n`)
      for (let row = 1; row <= 3; row++) days.push(`****** Row ${row} of day ${day}\n${pageDrawer(pageId(9, day, row), '2025-10-01 Wed 09:00')}`)
      if (day === 7) days.push(`****** [[id:${page}][Page 12 of month 1]]\n`)
    }
    const calendar =
      `** Calendar\n:PROPERTIES:\n:ID: ${CALENDAR}\n:END:\n*** 2025\n:PROPERTIES:\n:ID: ${yearBlockId(2025)}\n:END:\n` +
      `**** ${monthHeading(2025, 10)}\n${days.join('')}`
    const source = `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}${monthOfPages(1, '05 Mon', 12)}${monthOfPages(2, '03 Tue')}${calendar}`
    const trash =
      '* A page trashed from the Library\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000041\n' +
      ':CREATED: [2026-02-03 Tue 10:39]\n:UPDATED: [2026-02-03 Tue 10:39]\n:TRASHED: [2026-02-10 Tue 10:00]\n' +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${after}][Page 20 of month 2]]\n:END:\n`
    const october = 'calendar/2025-10.org'
    expect(compareByFiles(removed(page), { text: source, trash })).toBe('')
    expect(reads.tries).toBe(2)
    expect([...reads.parts].sort()).toEqual([october, 'library/2026-01.org', 'library/2026-02.org'])
    expect(idsOf(reads.after.get('library/2026-02.org'))).toEqual([after])
    expect(reads.whole).toBe(0)
  }, 120_000)

  // Asked with its rows (EA15b part 4d). The Trash holds a node that went
  // from the Library after a page of February and from under a page of
  // January, after that page's first row. A page is added at January's end
  // outside. The entry's place under January's page is read with that
  // page's rows, and no file whole.
  const trashedFromTwo = (parent: string, row: string, after: string) =>
    '* A node trashed from the Library and from under a page\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000051\n' +
    ':CREATED: [2026-02-03 Tue 10:39]\n:UPDATED: [2026-02-03 Tue 10:39]\n:TRASHED: [2026-02-10 Tue 10:00]\n' +
    `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${after}][Page 20 of month 2]]\n` +
    `:TRASHED_FROM+: [[id:${parent}][Page 10 of month 1]] after [[id:${row}][Row 1 of page 10 of month 1]]\n:END:\n`
  const twoMonths = `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}${monthOfPages(1, '05 Mon')}${monthOfPages(2, '03 Tue')}`
  const pageAddedToJanuary = (before: WorkspaceTexts): WorkspaceTexts => {
    const lines = before.text.split('\n')
    const last = headings(lines).find((h) => h.id === pageId(1, 30, 0))
    if (last === undefined) throw new Error('the month holds no such page')
    const stars = '*'.repeat(last.level)
    const added = `${stars} A page made outside\n${pageDrawer(pageId(1, 31, 0), '2026-01-05 Mon 11:20')}${stars}* Its row\n${pageDrawer(pageId(1, 31, 1), '2026-01-05 Mon 11:20')}`
    lines.splice(last.end, 0, ...added.split('\n').slice(0, -1))
    return { ...before, text: lines.join('\n') }
  }
  it('a trash entry under a page left out of a month, and a page added at the month’s end: the page is read with its rows', async () => {
    const parent = pageId(1, 10, 0)
    const trash = trashedFromTwo(parent, pageId(1, 10, 1), pageId(2, 20, 0))
    stepped.kinds = []
    const diff = await compareByFilesInSteps(pageAddedToJanuary, { text: twoMonths, trash })
    expect(diff).toBe('')
    expect(reads.tries).toBe(2)
    // The first try's task ends at its read: the comparison run beside the Trash's asks is a task of its own, in pieces.
    expect(stepped.kinds[0]).toBe('plan')
    expect(stepped.kinds.indexOf('part')).toBeLessThan(stepped.kinds.indexOf('try'))
    expect(stepped.kinds.filter((kind) => kind === 'try')).toHaveLength(1)
    expect([...reads.parts].sort()).toEqual(['library/2026-01.org', 'library/2026-02.org'])
    expect(reads.whole).toBe(0)
    // January: the page the entry stood under with its two rows, the last page before the new one, the new page and its row.
    expect(idsOf(reads.after.get('library/2026-01.org'))).toEqual([
      parent,
      pageId(1, 10, 1),
      pageId(1, 10, 2),
      pageId(1, 30, 0),
      pageId(1, 31, 0),
      pageId(1, 31, 1),
    ])
  }, 120_000)

  // The same Trash, and a row added outside at the end of a page of 40 rows
  // the entry stood under: the page's list is read in full, each row by its
  // own lines, and its month stays in part (part 4c read it whole).
  it('a row added to a long page a trash entry stood under reads the page’s rows, and no file whole', () => {
    const parent = pageId(1, 10, 0)
    const long = (before: WorkspaceTexts): WorkspaceTexts => {
      const lines = before.text.split('\n')
      const page = headings(lines).find((h) => h.id === parent)
      if (page === undefined) throw new Error('the month holds no such page')
      const stars = '*'.repeat(page.level + 1)
      const rowsOf: string[] = []
      for (let row = 3; row <= 40; row++)
        rowsOf.push(...`${stars} Row ${row} of page 10 of month 1\n${pageDrawer(pageId(1, 10, 100 + row), '2026-01-05 Mon 10:18')}`.split('\n').slice(0, -1))
      lines.splice(page.end, 0, ...rowsOf)
      return { ...before, text: lines.join('\n') }
    }
    const from = long({ text: twoMonths, trash: trashedFromTwo(parent, pageId(1, 10, 1), pageId(2, 20, 0)) })
    const diff = compareByFiles((before) => {
      const lines = before.text.split('\n')
      const page = headings(lines).find((h) => h.id === parent)
      if (page === undefined) throw new Error('the month holds no such page')
      lines.splice(
        page.end,
        0,
        ...`${'*'.repeat(page.level + 1)} A row made outside\n${pageDrawer(pageId(1, 10, 999), '2026-01-06 Tue 09:00')}`.split('\n').slice(0, -1),
      )
      return { ...before, text: lines.join('\n') }
    }, from)
    expect(diff).toBe('')
    expect(reads.whole).toBe(0)
    expect(reads.tries).toBeLessThanOrEqual(3)
    expect([...reads.parts]).toContain('library/2026-01.org')
  }, 120_000)

  // And a row removed outside from that page, the month's pages the same:
  // the Library is held with pages left out, the entry's place under it
  // reads alike in both texts, and no file is read whole for it.
  it('a row removed from a page a trash entry stood under, its month’s pages the same, reads no file whole', () => {
    const parent = pageId(1, 10, 0)
    const trash = trashedFromTwo(parent, pageId(1, 10, 1), pageId(2, 20, 0))
    const diff = compareByFiles(removed(pageId(1, 10, 2)), { text: twoMonths, trash })
    expect(diff).toBe('')
    expect(reads.whole).toBe(0)
    expect([...reads.parts]).toContain('library/2026-01.org')
  }, 120_000)

  // A Library month's window does not widen (part 4d): a page asked for in
  // the run it leaves out stays alone. The hard cases write the Library's
  // list from a neighbour far from the window, and the refile places what moved.
  const trashedAfter = (after: string, n: number) =>
    `* A page trashed from the Library\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-0000000000${n}\n` +
    ':CREATED: [2026-01-05 Mon 10:09]\n:UPDATED: [2026-01-05 Mon 10:09]\n:TRASHED: [2026-02-10 Tue 10:00]\n' +
    `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${after}][Page 5 of month 1]]\n:END:\n`
  it('a page put back outside at the month’s end, its trash entry far from there, and a page trashed outside from after a page far from it', async () => {
    const far = pageId(1, 5, 0)
    // Put back: the entry leaves the trash file, and its heading is typed at January's end.
    const putBack = (before: WorkspaceTexts): WorkspaceTexts => {
      const lines = before.text.split('\n')
      const last = headings(lines).find((h) => h.id === pageId(1, 30, 0))
      if (last === undefined) throw new Error('the month holds no such page')
      lines.splice(
        last.end,
        0,
        ...`${'*'.repeat(last.level)} A page trashed from the Library\n${pageDrawer('44444444-0000-4000-a000-000000000061', '2026-01-05 Mon 10:09')}`
          .split('\n')
          .slice(0, -1),
      )
      return { text: lines.join('\n'), trash: '' }
    }
    expect(await compareByFilesInSteps(putBack, { text: twoMonths, trash: trashedAfter(far, 61) })).toBe('')
    expect(reads.whole).toBe(0)
    // Trashed outside: January's last page leaves the file, and the trash file gains it, after a page far from it.
    const trashedOutside = (before: WorkspaceTexts): WorkspaceTexts => {
      const gone = removed(pageId(1, 30, 0))(before)
      const entry =
        `* Page 30 of month 1\n:PROPERTIES:\n:ID: ${pageId(1, 30, 0)}\n:CREATED: [2026-01-05 Mon 10:58]\n:TRASHED: [2026-02-11 Wed 10:00]\n` +
        `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${far}][Page 5 of month 1]]\n:END:\n`
      return { text: gone.text, trash: before.trash + entry }
    }
    expect(compareByFiles(trashedOutside, { text: twoMonths, trash: '' })).toBe('')
    expect(reads.whole).toBe(0)
    // And with an entry already after the far page.
    expect(compareByFiles(trashedOutside, { text: twoMonths, trash: trashedAfter(far, 62) })).toBe('')
    expect(reads.whole).toBe(0)
  }, 120_000)

  // A walk of its own (part 4d): Trash entries with a place under the
  // Library and one under a page of rows, and edits outside to that page, to
  // another page, and to the month's pages.
  it('after random edits near pages the Trash’s entries stood under, no file whole for an entry that reads alike', async () => {
    const seeds = Number(process.env['TRASH_SEEDS'] ?? 120)
    const failures: string[] = []
    const whole: string[] = []
    for (let seed = Number(process.env['TRASH_FROM'] ?? 1); seed <= seeds; seed++) {
      const next = rng(seed * 7919)
      const pick = (n: number) => 1 + Math.floor(next() * n)
      const entries: string[] = []
      const parents: string[] = []
      for (let e = 0; e < pick(3); e++) {
        const parent = pageId(1, pick(30), 0)
        parents.push(parent)
        const afterPage = pageId(pick(2), pick(30), 0)
        const row = next() < 0.3 ? null : parent.slice(0, -1) + String(pick(2))
        const both = next() < 0.8
        entries.push(
          `* A node trashed, ${e}\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-0000000007${seed % 10}${e}\n` +
            `:CREATED: [2026-01-05 Mon 10:${String(10 + pick(40)).padStart(2, '0')}]\n:TRASHED: [2026-02-1${e} Tue 10:00]\n` +
            (both ? `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${afterPage}][a page]]\n:TRASHED_FROM+: ` : ':TRASHED_FROM: ') +
            `[[id:${parent}][a page]]${row === null ? '' : ` after [[id:${row}][a row]]`}\n:END:\n`,
        )
      }
      const done: string[] = []
      const change = (before: WorkspaceTexts): WorkspaceTexts => {
        let texts = before
        for (let k = 0; k < pick(3); k++) {
          const target = next() < 0.7 ? present(parents[pick(parents.length) - 1]) : pageId(pick(2), pick(30), 0)
          const kind = pick(6)
          const lines = texts.text.split('\n')
          const page = headings(lines).find((h) => h.id === target)
          if (page === undefined) continue
          const kids = headings(lines).filter((h) => h.at > page.at && h.at < page.end && h.level === page.level + 1)
          const stars = '*'.repeat(page.level + 1)
          const fresh = (n: number) =>
            `${stars} A row made outside ${seed} ${k}\n${pageDrawer(`55555555-0000-4000-a000-00000000${String(seed).padStart(3, '0')}${k}${n}`, '2026-01-06 Tue 09:00')}`
              .split('\n')
              .slice(0, -1)
          if (kind === 1 && kids.length > 0) {
            const kid = present(kids[pick(kids.length) - 1])
            lines.splice(kid.at, kid.end - kid.at)
            done.push(`a row removed from ${target}`)
          } else if (kind === 2) {
            lines.splice(page.end, 0, ...fresh(1))
            done.push(`a row added at the end of ${target}`)
          } else if (kind === 3 && kids.length > 0) {
            lines.splice(present(kids[0]).at, 0, ...fresh(2))
            done.push(`a row added at the start of ${target}`)
          } else if (kind === 4 && kids.length > 1) {
            const moved = lines.splice(present(kids[0]).at, present(kids[0]).end - present(kids[0]).at)
            lines.splice(present(kids[1]).end - moved.length, 0, ...moved)
            done.push(`the first row of ${target} moved after the second`)
          } else if (kind === 5 && kids.length > 0) {
            lines[present(kids[0]).at] = `${String(lines[present(kids[0]).at])}, edited`
            done.push(`a word changed in a row of ${target}`)
          } else {
            const last = headings(lines).find((h) => h.id === pageId(1, 30, 0))
            if (last === undefined) continue
            const top = '*'.repeat(last.level)
            lines.splice(
              last.end,
              0,
              ...`${top} A page made outside ${seed} ${k}\n${pageDrawer(`66666666-0000-4000-a000-00000000${String(seed).padStart(3, '0')}${k}0`, '2026-01-05 Mon 11:2' + k)}`
                .split('\n')
                .slice(0, -1),
            )
            done.push('a page added at the end of the month')
          }
          texts = { ...texts, text: lines.join('\n') }
        }
        return texts
      }
      const diff =
        seed % 5 === 0
          ? await compareByFilesInSteps(change, { text: twoMonths, trash: entries.join('') })
          : compareByFiles(change, { text: twoMonths, trash: entries.join('') })
      if (diff !== '') failures.push(`seed ${seed} (${done.join('; ')}):\n${diff}`)
      if (reads.whole > 0) whole.push(`seed ${seed} (${done.join('; ')})`)
    }
    expect(`${failures.length} differ\n${failures.slice(0, 3).join('\n\n')}`).toBe(`0 differ\n`)
    // No file whole in any of them: every entry reads alike in both trash files.
    expect(whole).toEqual([])
  }, 600_000)

  // F15 (EA15b part 4d). Seven pages of January are made in one minute,
  // and three pages of that minute are in the Trash, one of them standing
  // after another. The first is put back outside, under Home. The entry
  // that stood after it now goes last under the Library, so the Library's
  // list is written from the page before them on, and the pages kept by
  // their headings for the Trash's places stand among pages the texts
  // leave out. Pages made in one minute stand in the order a load makes
  // their blocks: the pages between are asked for, by their headings.
  it('a trashed page put back outside, another entry standing after it, among pages made in one minute', () => {
    const out: string[] = []
    for (let page = 1; page <= 30; page++) {
      const at = `2026-01-05 Mon 10:${String(page >= 10 && page <= 16 ? 18 : 2 * (page - 1)).padStart(2, '0')}`
      out.push(`*** Page ${page} of month 1\n${pageDrawer(pageId(1, page, 0), at)}`)
      for (let row = 1; row <= 2; row++) out.push(`**** Row ${row} of page ${page} of month 1\n${pageDrawer(pageId(1, page, row), at)}`)
    }
    const source = `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}${out.join('')}${monthOfPages(2, '03 Tue')}`
    const entry = (n: number, made: string, trashedAt: string, after: string | null) =>
      `* A page trashed from the Library, ${n}\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-0000000000${n}\n:CREATED: [${made}]\n:TRASHED: [${trashedAt}]\n` +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]]${after === null ? '' : ` after [[id:${after}][a page]]`}\n:END:\n`
    const trash =
      entry(81, '2026-01-05 Mon 10:18', '2026-02-10 Tue 10:00', pageId(1, 12, 0)) +
      entry(82, '2026-01-05 Mon 10:18', '2026-02-11 Wed 10:00', '44444444-0000-4000-a000-000000000081') +
      entry(83, '2026-01-05 Mon 10:18', '2026-02-12 Thu 10:00', pageId(1, 14, 0))
    const putBackUnderHome = (before: WorkspaceTexts): WorkspaceTexts => {
      const lines = before.text.split('\n')
      const home = headings(lines).find((h) => h.id === HOME)
      if (home === undefined) throw new Error('no Home')
      lines.splice(
        home.end,
        0,
        ...`${'*'.repeat(home.level + 1)} A page trashed from the Library, 81\n${pageDrawer('44444444-0000-4000-a000-000000000081', '2026-01-05 Mon 10:18')}`
          .split('\n')
          .slice(0, -1),
      )
      const entries = before.trash.split(/^(?=\* )/mu).filter((e) => !e.includes(':ID: 44444444-0000-4000-a000-000000000081'))
      if (!before.trash.includes('after [[id:44444444-0000-4000-a000-000000000081]')) throw new Error('no entry stands after the page put back')
      return { text: lines.join('\n'), trash: entries.join('') }
    }
    const diff = compareByFiles(putBackUnderHome, { text: source, trash })
    expect(diff).toBe('')
    // January in part still, with the pages between asked for in a third try.
    expect(reads.whole).toBe(0)
    expect(reads.tries).toBe(3)
    expect([...reads.parts]).toContain('library/2026-01.org')
  }, 120_000)

  // Two months changed in one reload (part 4d): a page added at January's
  // end, and a word changed in a row of a page of February. February's
  // pages read alike, and the Library's list is read as changed in January:
  // it is written between neighbours, and February stays in part.
  it('a page added to one month and a word changed in another read neither month whole', () => {
    const both = (before: WorkspaceTexts): WorkspaceTexts => {
      const added = pageAddedToJanuary(before)
      const text = added.text.replace('* Row 1 of page 12 of month 2\n', '* Row 1 of page 12 of month 2, edited\n')
      if (text === added.text) throw new Error('February holds no such row')
      return { ...added, text }
    }
    expect(compareByFiles(both, { text: twoMonths, trash: '' })).toBe('')
    expect(reads.whole).toBe(0)
    expect(reads.tries).toBe(1)
    expect([...reads.parts].sort()).toEqual(['library/2026-01.org', 'library/2026-02.org'])
    // With an entry of the Trash under the Library, after a page of February.
    const trash =
      '* A page trashed from the Library\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000091\n' +
      ':CREATED: [2026-02-03 Tue 10:39]\n:UPDATED: [2026-02-03 Tue 10:39]\n:TRASHED: [2026-02-10 Tue 10:00]\n' +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${pageId(2, 20, 0)}][Page 20 of month 2]]\n:END:\n`
    expect(compareByFiles(both, { text: twoMonths, trash })).toBe('')
    expect(reads.whole).toBe(0)
  }, 120_000)

  // EA15b part 4b, step 7b: a try's read and its comparison run in pieces
  // between its turns. A month of 6,000 pages read whole on both sides, a
  // text of about two million characters, ends its task six times or more.
})
