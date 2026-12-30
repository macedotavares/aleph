// Set property's list in a workspace with no properties (backlog #2177): it
// says what to do before anything is typed.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { localDataService } from '../../services/local-data-service.js'
import { mockedMethod } from '../../../test-support/mocked-method.js'
import { SetFieldPicker } from './SetFieldPicker.js'

vi.mock('../../services/local-data-service.js', () => ({
  localDataService: { selectionFacts: vi.fn(), getPropertyDefinitions: vi.fn(), searchTags: vi.fn() },
}))
vi.mock('../../hooks/useSetField.js', () => ({ useSetField: () => vi.fn() }))

mockedMethod(localDataService, 'selectionFacts').mockResolvedValue({ takers: ['soup'], fields: [], tags: [] })
mockedMethod(localDataService, 'getPropertyDefinitions').mockResolvedValue([])

afterEach(cleanup)

describe('Set property with no properties', () => {
  it('says to type a name, before anything is typed', async () => {
    const anchor = document.createElement('div')
    document.body.appendChild(anchor)
    render(<SetFieldPicker anchorEl={anchor} blockIds={['soup']} onClose={() => {}} />)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(screen.getByText('No properties to set yet. Type a name to create one.')).toBeTruthy()
    expect(screen.queryByText('No properties match.')).toBeNull()
  })
})
