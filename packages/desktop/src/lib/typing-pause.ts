// The pause a list waits after a key before it asks for what was typed. Every
// list that searches as you type waits here, so an Enter that has to wait for
// the list (`lib/pick-hold.ts`) ends the pause at once.

const waiting = new Set<() => void>()

/** Runs `run` once `ms` pass, or sooner when an Enter is waiting on it. Returns what calls it off. */
export function afterPause(run: () => void, ms: number): () => void {
  const now = () => {
    off()
    run()
  }
  const timer = setTimeout(now, ms)
  const off = () => {
    clearTimeout(timer)
    waiting.delete(now)
  }
  waiting.add(now)
  return off
}

/** Ends every pause still running. */
export function hurryPauses(): void {
  for (const now of [...waiting]) now()
}
