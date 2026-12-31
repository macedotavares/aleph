// @vitest-environment jsdom
// A box that eases to its content's new height (design-system Motion, rule 2;
// U4 Step 27): each change at the same width starts one move from where the
// edge stands, clipped while it runs.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { followHeight } from './follow-height.js'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('./motion.js', () => ({ prefersReducedMotion: () => motion.reduced }))

let report: (() => void) | null = null

class StubObserver implements ResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    report = () => {
      callback([], this)
    }
  }
  observe(): void {
    /* the test reports changes by hand */
  }
  unobserve(): void {
    /* nothing is watched */
  }
  disconnect(): void {
    report = null
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', StubObserver)
  document.documentElement.style.setProperty('--motion-base', '180ms')
  document.documentElement.style.setProperty('--ease-out', 'cubic-bezier(0.16, 0.84, 0.28, 1)')
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('style')
  report = null
  motion.reduced = false
})

/** A box and its one child, their sizes read from what the test sets; `animate` records each move. */
function setup() {
  const box = document.createElement('div')
  const content = document.createElement('div')
  box.appendChild(content)
  document.body.appendChild(box)
  const size = { box: 160, width: 500 }
  Object.defineProperty(box, 'offsetHeight', { get: () => size.box })
  Object.defineProperty(content, 'offsetWidth', { get: () => size.width })
  const moves: Array<{ finish: () => void; cancel: ReturnType<typeof vi.fn> }> = []
  const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => {
    let finish: () => void = () => {
      /* replaced below */
    }
    const finished = new Promise<void>((resolve) => {
      finish = resolve
    })
    const cancel = vi.fn()
    moves.push({ finish, cancel })
    return { finished, cancel }
  })
  Object.assign(box, { animate })
  return { box, content, size, animate, moves }
}

const say = () => {
  if (report === null) throw new Error('nothing observes')
  report()
}

describe('followHeight', () => {
  it('eases from the old height to the new one when what it holds changes', () => {
    const { box, content, size, animate } = setup()
    followHeight(box, content)
    say()
    expect(animate).not.toHaveBeenCalled()
    size.box = 80
    say()
    expect(animate).toHaveBeenCalledTimes(1)
    const [frames, options] = animate.mock.calls[0] ?? []
    expect(frames).toEqual([{ height: '160px' }, { height: '80px' }])
    expect(options).toEqual({ duration: 180, easing: 'cubic-bezier(0.16, 0.84, 0.28, 1)' })
    expect(box.style.overflow).toBe('clip')
  })

  it('a change during a move starts from where the edge stands', () => {
    const { box, content, size, animate, moves } = setup()
    followHeight(box, content)
    size.box = 80
    say()
    size.box = 120
    const first = moves[0]
    first?.cancel.mockImplementation(() => {
      size.box = 116
    })
    say()
    expect(first?.cancel).toHaveBeenCalled()
    expect(animate).toHaveBeenCalledTimes(2)
    expect(animate.mock.calls[1]?.[0]).toEqual([{ height: '120px' }, { height: '116px' }])
  })

  it('settles when the move ends', async () => {
    const { box, content, size, moves } = setup()
    box.style.overflow = 'visible'
    followHeight(box, content)
    size.box = 80
    say()
    moves[0]?.finish()
    await Promise.resolve()
    await Promise.resolve()
    expect(box.style.overflow).toBe('visible')
  })

  it('a change of width lands at once', () => {
    const { box, content, size, animate } = setup()
    followHeight(box, content)
    size.box = 200
    size.width = 400
    say()
    expect(animate).not.toHaveBeenCalled()
    expect(box.style.overflow).toBe('')
  })

  it('the duration follows the token', () => {
    const { box, content, size, animate } = setup()
    followHeight(box, content)
    document.documentElement.style.setProperty('--motion-base', '120ms')
    size.box = 80
    say()
    expect(animate.mock.calls[0]?.[1]).toMatchObject({ duration: 120 })
    document.documentElement.style.setProperty('--motion-base', '0ms')
    size.box = 100
    say()
    expect(animate).toHaveBeenCalledTimes(1)
  })

  it('under reduced motion the new height stands at once', () => {
    const { box, content, size, animate } = setup()
    followHeight(box, content)
    motion.reduced = true
    size.box = 80
    say()
    expect(animate).not.toHaveBeenCalled()
    expect(box.style.overflow).toBe('')
    expect(box.style.height).toBe('')
    expect(box.offsetHeight).toBe(80)
  })

  it('stop disconnects and cancels a move', () => {
    const { box, content, size, moves } = setup()
    const stop = followHeight(box, content)
    size.box = 80
    say()
    stop()
    expect(moves[0]?.cancel).toHaveBeenCalled()
    expect(box.style.overflow).toBe('')
    expect(report).toBeNull()
  })

  it('nothing plays where nothing animates', () => {
    const box = document.createElement('div')
    const content = document.createElement('div')
    box.appendChild(content)
    expect(followHeight(box, content)).toBeTypeOf('function')
    expect(report).toBeNull()
  })
})
