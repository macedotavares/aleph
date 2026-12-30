// What is typed reaches the main process before its window goes (backlog
// #2248). An editor saves a pause after the last key, so a quit, a close or a
// workspace switch inside that pause lost the text, from the index and from
// the file. Every such end asks the windows first: each sends what its editors
// have waiting and answers once those writes are in (`src/lib/hand-over.ts`).
// A window that hangs, crashes or closes holds nothing past the limit.

/** The longest a window is waited for. With nothing waiting it answers in a few milliseconds. */
export const HAND_OVER_MS = 2_000

type Gone = 'destroyed' | 'render-process-gone' | 'did-navigate'

/** A window's page, as the hand-over uses its `webContents`. */
export interface AskedPage {
  isDestroyed(): boolean
  isCrashed(): boolean
  /** A page still loading has nothing typed in it, and may not hear the question. */
  isLoadingMainFrame(): boolean
  send(channel: string, id: number): void
  on(event: Gone, listener: () => void): unknown
  off(event: Gone, listener: () => void): unknown
}

export interface HandOver {
  /** Ends once every page has answered, has gone, or has had its time. */
  ask(pages: readonly AskedPage[]): Promise<void>
  /** A page's answer to the question `id`. */
  answered(id: number): void
}

/** The ends of a page that can no longer answer: closed, crashed, or started over. */
const GONE: readonly Gone[] = ['destroyed', 'render-process-gone', 'did-navigate']

export function createHandOver(limitMs: number = HAND_OVER_MS): HandOver {
  let last = 0
  const waiting = new Map<number, () => void>()

  function askOne(page: AskedPage): Promise<void> {
    if (page.isDestroyed() || page.isCrashed() || page.isLoadingMainFrame()) return Promise.resolve()
    return new Promise((resolve) => {
      const id = ++last
      const done = () => {
        clearTimeout(limit)
        waiting.delete(id)
        if (!page.isDestroyed()) for (const event of GONE) page.off(event, done)
        resolve()
      }
      const limit = setTimeout(() => {
        console.error(`[hand-over] a window did not answer in ${limitMs} ms; text typed in it just before may be lost`)
        done()
      }, limitMs)
      waiting.set(id, done)
      for (const event of GONE) page.on(event, done)
      page.send('aleph:hand-over', id)
    })
  }

  return {
    async ask(pages) {
      await Promise.all(pages.map(askOne))
    },
    answered(id) {
      waiting.get(id)?.()
    },
  }
}

/** A window, as its close uses it. */
export interface ClosingWindow {
  readonly webContents: AskedPage
  on(event: 'close', listener: (event: { preventDefault(): void }) => void): unknown
  isDestroyed(): boolean
  close(): void
}

/**
 * A window hands over before it closes, however the close was asked for: its
 * button, Cmd+W, an update's restart. `over` says the app's quit has asked
 * every window already, and the close goes through.
 */
export function handOverBeforeClose(win: ClosingWindow, handOver: HandOver, over: () => boolean): void {
  let state: 'open' | 'asked' | 'handed' = 'open'
  win.on('close', (event) => {
    if (state === 'handed' || over()) return
    event.preventDefault()
    if (state === 'asked') return
    state = 'asked'
    void handOver.ask([win.webContents]).then(() => {
      state = 'handed'
      if (!win.isDestroyed()) win.close()
    })
  })
}
