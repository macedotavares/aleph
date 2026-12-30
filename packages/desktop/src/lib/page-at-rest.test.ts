// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { pageAtRest, PageNotReadyError } from './page-at-rest.js'

beforeAll(() => {
  Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true })
})

const page = () => {
  const el = document.createElement('div')
  document.body.append(el)
  return el
}

afterEach(() => {
  document.body.replaceChildren()
  document.documentElement.classList.remove('view-fading')
})

describe('pageAtRest', () => {
  it('waits for a page to stop changing', async () => {
    const el = page()
    let writes = 0
    const move = () => {
      el.style.transform = `translateY(${String(10 - ++writes)}px)`
      if (writes < 10) requestAnimationFrame(move)
    }
    requestAnimationFrame(move)
    await pageAtRest(
      () => el,
      () => false,
      5_000,
    )
    expect(writes).toBe(10)
  })

  it('waits while a list is still being read and a view is fading', async () => {
    const el = page()
    let frames = 0
    document.documentElement.classList.add('view-fading')
    const tick = () => {
      if (++frames === 5) document.documentElement.classList.remove('view-fading')
      if (frames < 10) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    await pageAtRest(
      () => el,
      () => frames < 10,
      5_000,
    )
    expect(frames).toBe(10)
  })

  it('gives a long list the time it takes while its rows keep arriving, and refuses one that stops', async () => {
    const el = page()
    let rows = 0
    const arrive = (last: number) => {
      el.append(document.createElement('p'))
      if (++rows < last) setTimeout(arrive, 100, last)
    }
    arrive(8)
    // 700 ms of rows, past a limit of 400.
    await pageAtRest(
      () => el,
      () => rows < 8,
      400,
    )
    expect(rows).toBe(8)
    await expect(
      pageAtRest(
        () => el,
        () => true,
        200,
      ),
    ).rejects.toBeInstanceOf(PageNotReadyError)
  })

  it('refuses a page that never stops changing, once the limit is reached', async () => {
    const el = page()
    let live = true
    const move = () => {
      el.toggleAttribute('data-moved')
      if (live) requestAnimationFrame(move)
    }
    requestAnimationFrame(move)
    await expect(
      pageAtRest(
        () => el,
        () => false,
        200,
      ),
    ).rejects.toBeInstanceOf(PageNotReadyError)
    live = false
  })
})
