import { describe, expect, it } from 'vitest'
import {
  ROOT_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  DAYS_BLOCK_ID,
  TAGS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
} from '@aleph/shared'
import type { Block, Placement } from '@aleph/shared'
import { getBlockRole } from './block-role.js'

function block(id: string, kind: Block['kind'] = null): Pick<Block, 'id' | 'kind'> {
  return { id, kind }
}

function placement(parentId: string | null): Pick<Placement, 'parentId'> {
  return { parentId }
}

describe('getBlockRole', () => {
  it('detects anchor blocks by ID', () => {
    expect(getBlockRole(block(ROOT_BLOCK_ID), placement(null), [])).toEqual({
      role: 'anchor', anchor: 'root',
    })
    expect(getBlockRole(block(LIBRARY_BLOCK_ID), placement(null), [])).toEqual({
      role: 'anchor', anchor: 'library',
    })
    expect(getBlockRole(block(DAYS_BLOCK_ID), placement(null), [])).toEqual({
      role: 'anchor', anchor: 'days',
    })
    expect(getBlockRole(block(TAGS_BLOCK_ID), placement(null), [])).toEqual({
      role: 'anchor', anchor: 'tags',
    })
    expect(getBlockRole(block(PROPERTIES_BLOCK_ID), placement(null), [])).toEqual({
      role: 'anchor', anchor: 'properties',
    })
  })

  it('detects search nodes by block.kind', () => {
    expect(getBlockRole(block('regular-uuid', 'search'), placement(LIBRARY_BLOCK_ID), [])).toEqual({
      role: 'search',
    })
  })

  it('detects calendar year/month/day by depth below Days', () => {
    // Year: parent is Days. Ancestor chain ends at Days.
    expect(getBlockRole(block('year-uuid'), placement(DAYS_BLOCK_ID), [DAYS_BLOCK_ID])).toEqual({
      role: 'calendar', depth: 'year',
    })
    // Month: depth 2 below Days.
    expect(getBlockRole(block('month-uuid'), placement('year-uuid'), [DAYS_BLOCK_ID, 'year-uuid'])).toEqual({
      role: 'calendar', depth: 'month',
    })
    // Day: depth 3.
    expect(getBlockRole(block('day-uuid'), placement('month-uuid'), [DAYS_BLOCK_ID, 'year-uuid', 'month-uuid'])).toEqual({
      role: 'calendar', depth: 'day',
    })
  })

  it('treats children of a day block as regular (deeper than day)', () => {
    expect(
      getBlockRole(
        block('child-uuid'),
        placement('day-uuid'),
        [DAYS_BLOCK_ID, 'year-uuid', 'month-uuid', 'day-uuid'],
      ),
    ).toEqual({ role: 'regular' })
  })

  it('detects property definitions by placement under Properties anchor', () => {
    expect(
      getBlockRole(block('def-uuid'), placement(PROPERTIES_BLOCK_ID), [PROPERTIES_BLOCK_ID]),
    ).toEqual({ role: 'property-definition' })
  })

  it('falls through to regular for plain blocks', () => {
    expect(
      getBlockRole(block('regular-uuid'), placement('parent-uuid'), ['some-ancestor']),
    ).toEqual({ role: 'regular' })
  })

  it('anchor detection wins over search even if kind is set', () => {
    // Defensive: an anchor block should never have kind='search', but if
    // it did, the anchor role takes priority.
    expect(getBlockRole(block(ROOT_BLOCK_ID, 'search'), placement(null), [])).toEqual({
      role: 'anchor', anchor: 'root',
    })
  })

  it('search wins over calendar/property-def detection for a search node nested anywhere', () => {
    // A search node placed under Days shouldn't render as calendar.
    expect(
      getBlockRole(
        block('search-uuid', 'search'),
        placement('day-uuid'),
        [DAYS_BLOCK_ID, 'year-uuid', 'month-uuid', 'day-uuid'],
      ),
    ).toEqual({ role: 'search' })
  })

  it('handles null placement (e.g. orphan property-value blocks)', () => {
    expect(getBlockRole(block('orphan-uuid'), null, [])).toEqual({ role: 'regular' })
  })
})

describe('a property definition cloned into a tag', () => {
  it('is still a property definition inside a Fields container', () => {
    // The same block as the one under the Properties anchor, so it must
    // surface the same editors. Its placement parent is the container, so
    // the anchor check alone cannot see it — the parent's KIND can.
    expect(
      getBlockRole(
        block('def-uuid'),
        placement('fields-container-uuid'),
        [TAGS_BLOCK_ID, 'tag-uuid', 'fields-container-uuid'],
        'fields',
      ),
    ).toEqual({ role: 'property-definition' })
  })

  it('is an ordinary row anywhere else it is cloned', () => {
    // A definition pilled into a value field or a note is not being
    // configured there, so it carries no config chips.
    expect(
      getBlockRole(block('def-uuid'), placement('some-block'), ['some-block'], null),
    ).toEqual({ role: 'regular' })
  })

  it('is not confused by the Template container next door', () => {
    expect(
      getBlockRole(block('note-uuid'), placement('template-uuid'), [TAGS_BLOCK_ID], 'template'),
    ).toEqual({ role: 'regular' })
  })
})
