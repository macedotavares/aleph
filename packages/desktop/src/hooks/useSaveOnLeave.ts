import { useEffect, useRef } from 'react'
import { useHandOver } from './useHandOver.js'

interface LeftField {
  /** What the field holds now. */
  draft: string
  /** What is saved, as the field shows it at rest. */
  stored: string
  /** Saves the trimmed text; what it returns is waited for when the window hands over, and false says it was refused. */
  save: (text: string) => unknown
}

/**
 * A field saved when it is left. The window can go with the caret still in it,
 * at a quit, a close or another workspace, so the field hands over what it
 * holds first (`lib/hand-over.ts`), and stays as it is, since a switch can be
 * cancelled. Returns the save for a leave: it sends nothing the field has
 * already sent, so one edit is one undo step; `again` sends it once more, for
 * a value that was refused.
 */
export function useSaveOnLeave({ draft, stored, save }: LeftField): (again?: boolean) => Promise<unknown> | null {
  const sent = useRef(stored.trim())
  const refused = useRef(false)
  useEffect(() => {
    sent.current = stored.trim()
  }, [stored])
  const commit = (again = false): Promise<unknown> | null => {
    const text = draft.trim()
    if (text === sent.current && !again) return null
    sent.current = text
    // Typed back to what is saved after a refusal: there is nothing to write.
    if (refused.current && text === stored.trim()) return null
    return Promise.resolve(save(text)).then((answer) => {
      refused.current = answer === false
    })
  }
  useHandOver(() => commit())
  return commit
}
