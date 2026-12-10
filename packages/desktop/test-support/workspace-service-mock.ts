// The workspace service's calls as mocks, for the component tests of the
// workspace switcher and the failure card (RA10 of the test audit). A test
// builds it inside `vi.hoisted`, so `vi.mock` can hand it to the module:
//
//   const service = await vi.hoisted(async () => (await import('../../test-support/workspace-service-mock.js')).workspaceServiceMock())

import { vi, type Mock } from 'vitest'

export function workspaceServiceMock(): Record<
  'getStatus' | 'open' | 'create' | 'listRecent' | 'forgetRecent' | 'reveal' | 'revealStartupLog' | 'pickExisting' | 'pickNewFolder',
  Mock
> {
  return {
    getStatus: vi.fn(),
    open: vi.fn(),
    create: vi.fn(),
    listRecent: vi.fn(),
    forgetRecent: vi.fn(),
    reveal: vi.fn(),
    revealStartupLog: vi.fn(),
    pickExisting: vi.fn(),
    pickNewFolder: vi.fn(),
  }
}
