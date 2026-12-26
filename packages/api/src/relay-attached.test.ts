// The relay of shared nodes on the instance's server (docs/plans/shared-node.md, D35): at
// `/v1/relay` when `ALEPH_RELAY` is `on`, and nowhere when it is `off`.

import { afterEach, describe, expect, it } from 'vitest'
import { startTestInstance } from './test-support/instance.js'

let instance: Awaited<ReturnType<typeof startTestInstance>> | undefined

afterEach(async () => {
  await instance?.close()
  instance = undefined
})

/** The first thing the server at `origin` says on a WebSocket at `/v1/relay`, or the close code when it refuses the connection. */
function firstWord(origin: string): Promise<unknown> {
  const socket = new WebSocket(`${origin.replace(/^http/, 'ws')}/v1/relay`)
  return new Promise((done) => {
    socket.addEventListener('message', (event) => {
      done(JSON.parse(String(event.data)))
      socket.close()
    })
    socket.addEventListener('error', () => {
      done('refused')
    })
  })
}

describe('the relay on the instance', () => {
  it('answers at /v1/relay with a challenge when ALEPH_RELAY is on', async () => {
    instance = await startTestInstance({ ALEPH_RELAY: 'on' })
    expect(await firstWord(instance.origin)).toMatchObject({ type: 'challenge', challenge: expect.stringMatching(/^[0-9a-f]{64}$/) as string })
    expect(await instance.client.instance({})).toMatchObject({ ok: true })
  })

  it('is not there when ALEPH_RELAY is off', async () => {
    instance = await startTestInstance()
    expect(await firstWord(instance.origin)).toBe('refused')
  })
})
