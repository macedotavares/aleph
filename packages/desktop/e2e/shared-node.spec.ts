// The Aleph Server build's shared text (docs/plans/multiplayer-spike.md): what the window can do for it. Runs against
// the Server build alone (`E2E_APP` under `release-server`): playwright.config.ts leaves this file out of every other run.
import { expect, test } from '@playwright/test'
import { launchWith } from './workspace.js'

const ORG = `* Root
:PROPERTIES:
:ID: 11111111-1111-4111-8111-111111111111
:END:
`

test('the Server build window compiles WebAssembly', async () => {
  const ws = await launchWith(ORG)
  try {
    const compiled = await ws.page.evaluate(() => new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])) instanceof WebAssembly.Module)
    expect(compiled).toBe(true)
  } finally {
    await ws.close()
  }
})
