import { describe, expect, it } from 'vitest'
import type { IdentityView, PublishedView } from '@aleph/shared'
import { nextStep, targetDomain } from './publish-checks.js'

// The order of the checks before the Share window (docs/plans/n4-publish.md, 4.7):
// nothing reaches the Share window before the identity exists, the key is open,
// the computer is approved and the sheet is checked. Every key and domain is
// invented.

const PERSON = 'a'.repeat(64)
const VIEW: PublishedView = {
  on: true,
  defaultInstance: 'instance.test',
  accounts: [],
  name: null,
  changed: [],
  takenDown: [],
  left: 0,
  progress: null,
  operates: [],
}
const ACCOUNT = { domain: 'instance.test', handle: 'ana', author: PERSON, registration: 'open' as const }
const NONE: IdentityView = {
  available: true,
  status: 'none',
  keyStore: 'system',
  locked: false,
  workspaceOpen: true,
  folderIdentity: null,
  request: null,
  requestLocked: false,
}
const READY: IdentityView = {
  available: true,
  status: 'ready',
  keyStore: 'system',
  locked: false,
  person: PERSON,
  holdsKey: true,
  holders: 1,
  sheetConfirmed: true,
  canShare: true,
  devices: [],
}
const NODE = { blockId: 'n', at: 'share' } as const

describe('the checks before the Share window', () => {
  it('opens nothing while publishing is off', () => {
    expect(nextStep(READY, { ...VIEW, on: false }, NODE)).toEqual({ step: 'off' })
    expect(nextStep({ available: false }, VIEW, NODE)).toEqual({ step: 'off' })
  })

  it('sets up an identity first, and sends a person whose workspace has one to Settings', () => {
    expect(nextStep(NONE, VIEW, NODE)).toEqual({ step: 'set-up' })
    expect(nextStep({ ...NONE, folderIdentity: { person: PERSON, madeOn: 'Studio Mac' } }, VIEW, NODE)).toEqual({ step: 'settings' })
    expect(nextStep({ available: true, status: 'unreadable', keyStore: 'system' }, VIEW, NODE)).toEqual({ step: 'settings' })
  })

  it('unlocks a locked key before it looks at anything else', () => {
    const locked: IdentityView = { ...READY, keyStore: 'passphrase', locked: true, sheetConfirmed: false, canShare: false }
    expect(nextStep(locked, VIEW, NODE)).toEqual({ step: 'unlock' })
  })

  it('stops a removed computer before it asks for the sheet', () => {
    expect(nextStep({ ...READY, status: 'removed', canShare: false }, VIEW, NODE)).toEqual({ step: 'removed' })
  })

  it('asks for the sheet before any account, so nothing goes public before it is checked', () => {
    const unchecked: IdentityView = { ...READY, sheetConfirmed: false, canShare: false }
    expect(nextStep(unchecked, { ...VIEW, accounts: [ACCOUNT] }, NODE)).toEqual({ step: 'sheet' })
  })

  it('asks the instance when no account is kept there, and opens the window when one is', () => {
    expect(nextStep(READY, VIEW, NODE)).toEqual({ step: 'look', domain: 'instance.test' })
    expect(nextStep(READY, { ...VIEW, accounts: [ACCOUNT] }, NODE)).toEqual({ step: 'share' })
    // The instance said it holds no handle, whatever is kept here.
    expect(nextStep(READY, { ...VIEW, accounts: [ACCOUNT] }, { ...NODE, askHandle: true })).toEqual({ step: 'look', domain: 'instance.test' })
  })

  it('looks at the instance the node’s mark names, whatever account is kept elsewhere', () => {
    const other = { ...ACCOUNT, domain: 'second.test' }
    expect(nextStep(READY, { ...VIEW, accounts: [other] }, { ...NODE, domain: 'instance.test' })).toEqual({ step: 'look', domain: 'instance.test' })
    expect(targetDomain({ ...VIEW, accounts: [other] }, {})).toBe('second.test')
    expect(targetDomain(VIEW, {})).toBe('instance.test')
  })

  it('takes a node down with an open key, whether or not the sheet is checked', () => {
    const unchecked: IdentityView = { ...READY, sheetConfirmed: false, canShare: false }
    expect(nextStep(unchecked, VIEW, { blockId: 'n', at: 'take-down' })).toEqual({ step: 'take-down' })
    expect(nextStep(NONE, VIEW, { blockId: 'n', at: 'take-down' })).toEqual({ step: 'settings' })
  })
})
