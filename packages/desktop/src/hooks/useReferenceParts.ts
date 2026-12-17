import { useCallback, useState } from 'react'
import type { ReferenceParts } from '@aleph/shared'
import { referenceParts } from '../lib/references-ipc.js'

/**
 * What a row's reference count is made of, read when `read` is called (the
 * pointer or the keyboard reaching the badge), so a list's rows carry one
 * number and read nothing more. Null until read, and if the read fails.
 */
export function useReferenceParts(blockId: string): { parts: ReferenceParts | null; read: () => void } {
  const [parts, setParts] = useState<ReferenceParts | null>(null)
  const read = useCallback(() => {
    referenceParts(blockId).then(setParts, () => /* why: the tooltip keeps its plain wording. */ undefined)
  }, [blockId])
  return { parts, read }
}
