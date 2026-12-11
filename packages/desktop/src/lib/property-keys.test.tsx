// A field's settings open in one table only (backlog #1560): the key a
// Properties table's key cell folds under names the table, so opening Total
// on one invoice leaves every other table showing Total closed.

import { describe, expect, it } from 'vitest'
import { act, render } from '@testing-library/react'
import { present } from '@aleph/shared'
import { CollapseProvider, useCollapseContext, useCollapsed } from '../contexts/CollapseContext.js'
import { fieldSettingsCollapseKey } from './property-keys.js'

const TOTAL = 'total-def'

describe('fieldSettingsCollapseKey', () => {
  it('names the table: two nodes, or two placements of one node, fold the same field apart', () => {
    const first = fieldSettingsCollapseKey('invoice-a', 'placement-a', TOTAL)
    expect(fieldSettingsCollapseKey('invoice-a', 'placement-a', TOTAL)).toBe(first)
    expect(fieldSettingsCollapseKey('invoice-b', 'placement-b', TOTAL)).not.toBe(first)
    expect(fieldSettingsCollapseKey('invoice-a', 'placement-c', TOTAL)).not.toBe(first)
    expect(fieldSettingsCollapseKey('invoice-a', undefined, TOTAL)).not.toBe(first)
    expect(fieldSettingsCollapseKey('invoice-a', 'placement-a', 'price-def')).not.toBe(first)
  })

  for (const defaultCollapsed of [true, false]) {
    it(`starts closed, and opening it on one invoice leaves the other closed (view default ${defaultCollapsed ? 'closed' : 'open'})`, () => {
      const a = fieldSettingsCollapseKey('invoice-a', 'placement-a', TOTAL)
      const b = fieldSettingsCollapseKey('invoice-b', 'placement-b', TOTAL)
      let commands: ReturnType<typeof useCollapseContext> | null = null
      function Commands() {
        commands = useCollapseContext()
        return null
      }
      function Cell({ id }: { id: string }) {
        return <span data-id={id}>{useCollapsed(id) ? 'closed' : 'open'}</span>
      }
      const view = render(
        <CollapseProvider storageKey={null} defaultCollapsed={defaultCollapsed}>
          <Commands />
          <Cell id={a} />
          <Cell id={b} />
        </CollapseProvider>,
      )
      const text = (id: string) => present(view.container.querySelector(`[data-id="${CSS.escape(id)}"]`)).textContent
      expect([text(a), text(b)]).toEqual(['closed', 'closed'])
      act(() => {
        present(commands).toggleCollapsed(a)
      })
      expect([text(a), text(b)]).toEqual(['open', 'closed'])
      act(() => {
        present(commands).toggleCollapsed(b)
      })
      act(() => {
        present(commands).toggleCollapsed(a)
      })
      expect([text(a), text(b)]).toEqual(['closed', 'open'])
    })
  }
})
