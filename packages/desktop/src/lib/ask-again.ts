// Asking something again and again while the window can be seen: soon after an
// answer that changed something, and less and less often while nothing does.
// A window that comes to the front asks at once.

/** How long after an answer that changed something the next ask goes. */
export const FIRST_WAIT_MS = 5000
/** The longest wait between two asks. */
export const LONGEST_WAIT_MS = 30_000

/** Runs `ask` now and again until the answer's return is called; `ask` says whether anything changed. */
export function askAgain(ask: () => Promise<boolean>): () => void {
  let live = true
  let asking = false
  let wait = FIRST_WAIT_MS
  let timer: ReturnType<typeof setTimeout> | undefined
  const run = async (): Promise<void> => {
    // A hidden window asks nothing: showing it starts the asking again.
    if (!live || asking || document.visibilityState !== 'visible') return
    clearTimeout(timer)
    asking = true
    const moved = await ask().catch(() => {
      // why: an ask that failed found nothing new; the next one goes after its wait.
      return false
    })
    asking = false
    wait = moved ? FIRST_WAIT_MS : Math.min(wait * 1.5, LONGEST_WAIT_MS)
    // Stopped meanwhile, the next run asks nothing.
    timer = setTimeout(() => void run(), wait)
  }
  const front = (): void => {
    wait = FIRST_WAIT_MS
    void run()
  }
  document.addEventListener('visibilitychange', front)
  window.addEventListener('focus', front)
  void run()
  return () => {
    live = false
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', front)
    window.removeEventListener('focus', front)
  }
}
