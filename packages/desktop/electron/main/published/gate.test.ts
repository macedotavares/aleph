import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEV_NAME, RELEASE_NAME, SERVER_NAME } from '../channel'
import { PUBLISHING_WINDOW_ARG, publishingOn, publishingWindowArgs } from './gate'

describe('whether publishing is offered (backlog #2347)', () => {
  it.each([
    [SERVER_NAME, {}, true],
    [SERVER_NAME, { ALEPH_IDENTITY: '1' }, true],
    [SERVER_NAME, { ALEPH_IDENTITY: '0' }, true],
    [DEV_NAME, {}, false],
    [DEV_NAME, { ALEPH_IDENTITY: '1' }, true],
    [DEV_NAME, { ALEPH_IDENTITY: '0' }, false],
    [DEV_NAME, { ALEPH_IDENTITY: 'true' }, false],
    [RELEASE_NAME, {}, false],
    [RELEASE_NAME, { ALEPH_IDENTITY: '1' }, false],
    ['Something Else', { ALEPH_IDENTITY: '1' }, false],
  ] as const)('%s with %o: %s', (name, env, on) => {
    expect(publishingOn(name, env)).toBe(on)
  })

  it('reaches a window as its argument, which the preload reads, where publishing is offered alone', () => {
    expect(publishingWindowArgs(SERVER_NAME, {})).toEqual([PUBLISHING_WINDOW_ARG])
    expect(publishingWindowArgs(DEV_NAME, { ALEPH_IDENTITY: '1' })).toEqual([PUBLISHING_WINDOW_ARG])
    expect(publishingWindowArgs(RELEASE_NAME, { ALEPH_IDENTITY: '1' })).toEqual([])
    // The preload can import nothing of the main process, so it names the switch itself: the two must agree.
    expect(readFileSync(join(__dirname, '../../preload/index.ts'), 'utf8')).toContain(`process.argv.includes('${PUBLISHING_WINDOW_ARG}')`)
  })
})
