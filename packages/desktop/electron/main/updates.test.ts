import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdateSettings, UpdateState } from '@aleph/shared'
import { CHECK_EVERY_MS, FIRST_CHECK_MS, createUpdateService, failureLine, type UpdaterHandlers, type UpdaterPort } from './updates.js'

// The update service's states (docs/plans/test-releases.md), held with a fake
// updater: no network and no signed build.

function fake() {
  let handlers!: UpdaterHandlers
  const port = {
    subscribe: (h: UpdaterHandlers) => {
      handlers = h
    },
    setAutoDownload: vi.fn<(on: boolean) => void>(),
    check: vi.fn<() => Promise<unknown>>(() => Promise.resolve()),
    download: vi.fn<() => Promise<unknown>>(() => Promise.resolve()),
    install: vi.fn<() => void>(),
  } satisfies UpdaterPort
  return { port, tell: () => handlers }
}

function setup(settings: UpdateSettings = { auto: true }, withPort = true) {
  const f = fake()
  const seen: UpdateState[] = []
  let saved = settings
  const service = createUpdateService({
    port: withPort ? f.port : null,
    settings: () => saved,
    saveSettings: (s) => {
      saved = s
    },
    changed: (s) => seen.push(s),
    now: () => 1000,
  })
  return { ...f, service, seen }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the update service', () => {
  it('is off on a build that cannot update itself', () => {
    const { service } = setup({ auto: true }, false)
    expect(service.state()).toEqual({ phase: 'off' })
    service.check()
    service.start()
    expect(service.state()).toEqual({ phase: 'off' })
  })

  it('checks, finds a newer build, downloads it and is ready', () => {
    const { service, port, tell, seen } = setup()
    service.check()
    expect(service.state()).toEqual({ phase: 'checking' })
    expect(port.check).toHaveBeenCalledOnce()
    tell().found('0.2.0')
    expect(service.state()).toEqual({ phase: 'downloading', version: '0.2.0', percent: 0 })
    tell().progress(41.6)
    expect(service.state()).toEqual({ phase: 'downloading', version: '0.2.0', percent: 42 })
    tell().downloaded('0.2.0')
    expect(service.state()).toEqual({ phase: 'ready', version: '0.2.0' })
    expect(seen.map((s) => s.phase)).toEqual(['checking', 'downloading', 'downloading', 'ready'])
  })

  it('goes back to idle, with the time, when the build is current', () => {
    const { service, tell } = setup()
    service.check()
    tell().none()
    expect(service.state()).toEqual({ phase: 'idle', checkedAt: 1000 })
  })

  it('waits for the person when Update automatically is off', () => {
    const { service, port, tell } = setup({ auto: false })
    expect(port.setAutoDownload).toHaveBeenCalledWith(false)
    service.check()
    tell().found('0.2.0')
    expect(service.state()).toEqual({ phase: 'available', version: '0.2.0' })
    expect(port.download).not.toHaveBeenCalled()
    service.download()
    expect(port.download).toHaveBeenCalledOnce()
    expect(service.state()).toEqual({ phase: 'downloading', version: '0.2.0', percent: 0 })
  })

  it('starts the waiting download when Update automatically is turned on', () => {
    const { service, port, tell } = setup({ auto: false })
    service.check()
    tell().found('0.2.0')
    service.setAuto(true)
    expect(service.settings()).toEqual({ auto: true })
    expect(port.setAutoDownload).toHaveBeenLastCalledWith(true)
    expect(port.download).toHaveBeenCalledOnce()
  })

  it('shows a failure in one line and tries again at the next check', async () => {
    const { service, port } = setup()
    port.check.mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED\n    at somewhere'))
    service.check()
    await Promise.resolve()
    await Promise.resolve()
    expect(service.state()).toEqual({ phase: 'failed', reason: 'net::ERR_INTERNET_DISCONNECTED', checkedAt: 1000 })
    service.check()
    expect(service.state()).toEqual({ phase: 'checking' })
    expect(port.check).toHaveBeenCalledTimes(2)
  })

  it('keeps a ready build ready through a later failure and a later check', () => {
    const { service, port, tell } = setup()
    service.check()
    tell().found('0.2.0')
    tell().downloaded('0.2.0')
    tell().failed(new Error('later'))
    service.check()
    expect(service.state()).toEqual({ phase: 'ready', version: '0.2.0' })
    expect(port.check).toHaveBeenCalledOnce()
  })

  it('installs only a build that is ready', () => {
    const { service, port, tell } = setup()
    service.install()
    expect(port.install).not.toHaveBeenCalled()
    service.check()
    tell().found('0.2.0')
    tell().downloaded('0.2.0')
    service.install()
    expect(port.install).toHaveBeenCalledOnce()
  })

  it('checks 30 s after opening and every 6 hours, and stops', () => {
    const { service, port } = setup()
    service.start()
    vi.advanceTimersByTime(FIRST_CHECK_MS - 1)
    expect(port.check).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(port.check).toHaveBeenCalledOnce()
    service.stop()
    vi.advanceTimersByTime(CHECK_EVERY_MS)
    expect(port.check).toHaveBeenCalledOnce()
  })

  it('says a failure in a sentence even with no message', () => {
    expect(failureLine('')).toBe('The update check failed.')
    expect(failureLine('x'.repeat(300))).toHaveLength(160)
  })
})
