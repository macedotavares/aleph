import { createContext, useContext, useMemo, useState } from 'react'

// Writing mode (docs/plans/writing-mode.md): whether this window shows its
// node alone. It is a view state the person sets for as long as the window is
// open, so it lives in the window's memory and nowhere else: no file, no
// setting, no main process. A relaunch opens outside it, and another window
// isn't changed. `AppShell` holds the state and provides it.

export interface WritingMode {
  on: boolean
  set: (on: boolean) => void
}

const OUT: WritingMode = { on: false, set: () => {} }

const WritingModeContext = createContext<WritingMode>(OUT)

export const WritingModeProvider = WritingModeContext.Provider

/** The window's state: `AppShell` calls it once and provides the answer. */
export function useWritingModeState(): WritingMode {
  const [on, set] = useState(false)
  return useMemo(() => ({ on, set }), [on])
}

/** Whether the window is in the mode; out of it where no provider stands (a test, quick capture). */
export function useWritingMode(): WritingMode {
  return useContext(WritingModeContext)
}

/**
 * The attributes of a piece of chrome the mode hides: `inert`, so Tab, the
 * pointer and a screen reader reach nothing hidden. The piece stays mounted
 * and keeps its state, and comes back in a frame.
 */
export function useChromeInert(): { inert?: '' } {
  return useWritingMode().on ? { inert: '' } : {}
}
