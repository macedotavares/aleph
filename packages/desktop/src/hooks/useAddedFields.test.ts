import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BlockProperty } from '@aleph/shared'

const field = { propertyId: 'p1', key: 'mood', values: [] } as Partial<BlockProperty> as BlockProperty

vi.mock('../services/local-data-service.js', () => ({
  localDataService: { getEmptyField: vi.fn(async () => field) },
}))

const { addFieldToNode, addedFieldsOf, dropAddedFields, forgetAddedField, withAddedFields } = await import('./useAddedFields.js')

describe('a field given by hand that waits for a value', () => {
  afterEach(() => {
    dropAddedFields('b1')
  })

  it('is drawn after the read, and gone from the list once the user removes it', async () => {
    await addFieldToNode('b1', 'p1')
    expect(withAddedFields([], addedFieldsOf('b1'))).toEqual([field])
    forgetAddedField('b1', 'p1')
    expect(addedFieldsOf('b1')).toEqual([])
    expect(withAddedFields([], addedFieldsOf('b1'))).toEqual([])
  })

  it('leaves other fields and other nodes alone', async () => {
    await addFieldToNode('b1', 'p1')
    forgetAddedField('b1', 'p2')
    forgetAddedField('b2', 'p1')
    expect(addedFieldsOf('b1')).toEqual([field])
  })
})
