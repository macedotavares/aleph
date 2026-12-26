// `pnpm phone:workspace` (scripts/phone-workspace.ts): the folder it makes is
// one a phone joins and reads whole, holding the blocks it says.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { makePhoneWorkspace } from '../scripts/phone-workspace.js'
import { PhoneSession } from '../electron/main/phone-engine/session.js'
import { phoneAsk, stepped } from './phone-session.js'

it('makes a folder a phone reads whole, with the blocks it says', () => {
  const root = mkdtempSync(join(tmpdir(), 'aleph-phone-workspace-test-'))
  try {
    const blocks = makePhoneWorkspace(join(root, 'folder'), 900, { pages: 3, months: 1 })
    expect(blocks).toBeGreaterThanOrEqual(900)
    const phone = new PhoneSession(phoneAsk(join(root, 'folder'), join(root, 'phone')))
    try {
      const { state } = stepped(phone)
      expect(state.failure).toBeUndefined()
      expect(state).toMatchObject({ phase: 'ready', blocks })
    } finally {
      phone.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 60_000)
