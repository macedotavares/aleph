import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import type { LibraryNodeUsage } from '@aleph/shared'
import { ConfirmDialog } from '../components/ConfirmDialog.js'
import { localDataService } from '../services/local-data-service.js'
import { Button } from '../components/buttons/Button.js'

/** One Library row about to be deleted, with what it leaves behind. */
interface Pending {
  labels: string[]
  usage: LibraryNodeUsage
  run: (everywhere: boolean) => Promise<void>
}

/**
 * Deleting a top-level Library row deletes the node (O7, Q1), one of two
 * ways (the user's answer of 2026-11-14): Delete everywhere, the dialog's
 * main button, takes it out of every place, its rows to the Trash with it;
 * Keep plain copies, beside it, leaves each place an ordinary row with its
 * text and a copy of its rows. Both ways each mention keeps its label and
 * each property value its name, as plain text. That reaches places the user
 * is not looking at, so it asks first, with the counts. A row nothing uses
 * (an orphan, a node only the Library holds) goes without asking, as any
 * row does.
 *
 * `requestDissolve(blockIds, labels, run)` looks up the usage and calls
 * `run` straight away, or once the user picks a way.
 */
export function useLibraryDissolve(): {
  requestDissolve: (blockIds: string[], labels: string[], run: (everywhere: boolean) => Promise<void>) => Promise<'done' | 'confirming'>
  confirmDialog: ReactNode
} {
  const [pending, setPending] = useState<Pending | null>(null)

  const requestDissolve = useCallback(
    async (blockIds: string[], labels: string[], run: (everywhere: boolean) => Promise<void>): Promise<'done' | 'confirming'> => {
      const usages = await Promise.all(blockIds.map((id) => localDataService.libraryNodeUsage(id)))
      const usage = usages.reduce(
        (sum, u) => ({ places: sum.places + u.places, mentions: sum.mentions + u.mentions, values: sum.values + u.values }),
        { places: 0, mentions: 0, values: 0 },
      )
      if (usage.places + usage.mentions + usage.values === 0) {
        await run(true)
        return 'done'
      }
      setPending({ labels, usage, run })
      return 'confirming'
    },
    [],
  )

  const go = (everywhere: boolean) => {
    if (pending === null) return
    const { run } = pending
    setPending(null)
    void run(everywhere)
  }

  const confirmDialog = pending && (
    <ConfirmDialog
      title={
        pending.labels.length === 1
          ? `Delete “${pending.labels[0] || 'Untitled'}”?`
          : `Delete ${pending.labels.length} nodes?`
      }
      body={<LibraryDeleteWarning count={pending.labels.length} usage={pending.usage} />}
      confirmLabel="Delete everywhere"
      destructive
      other={
        pending.usage.places > 0 ? (
          <Button onClick={() => go(false)}>Keep plain copies</Button>
        ) : undefined
      }
      onCancel={() => setPending(null)}
      onConfirm={() => go(true)}
    />
  )

  return { requestDissolve, confirmDialog }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The counts, in sentences; a zero drops its clause. Then what each button leaves. */
function LibraryDeleteWarning({ count, usage }: { count: number; usage: LibraryNodeUsage }) {
  const one = count === 1
  const it = one ? 'It' : 'They'
  const its = one ? 'its' : 'their'
  const clauses: ReactNode[] = []
  if (usage.places > 0) {
    clauses.push(
      <span key="places">{one ? 'appears' : 'appear'} in <strong>{plural(usage.places, 'place', 'places')}</strong></span>,
    )
  }
  if (usage.mentions > 0) {
    clauses.push(
      <span key="mentions">{one ? 'is' : 'are'} mentioned in <strong>{plural(usage.mentions, 'block', 'blocks')}</strong></span>,
    )
  }
  if (usage.values > 0) {
    clauses.push(
      <span key="values">
        {one ? 'is' : 'are'} used by <strong>{plural(usage.values, 'property value', 'property values')}</strong>
      </span>,
    )
  }
  return (
    <>
      <p>
        {one ? 'It ' : 'Between them, they '}
        {clauses.map((c, i) => (
          <span key={i}>
            {i > 0 && (i === clauses.length - 1 ? ', and ' : ', ')}
            {c}
          </span>
        ))}
        .
      </p>
      <p>
        {usage.places > 0 && `Delete everywhere takes ${one ? 'it' : 'them'} out of every place, ${its} rows with ${one ? 'it' : 'them'}. Keep plain copies leaves each place a plain copy of ${its} text and rows. `}
        {usage.mentions > 0 && 'Mentions keep their label as plain text. '}
        {usage.values > 0 && `Property values keep ${its} name as plain text. `}
        {it} can be brought back with Undo.
      </p>
    </>
  )
}
