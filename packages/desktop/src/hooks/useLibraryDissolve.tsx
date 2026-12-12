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
 * Deleting a top-level Library row takes the node out of the Library (O7,
 * Q1), one of two ways (the user's answers of 2026-11-14 and 2026-12-12,
 * docs/plans/keep-plain-copies.md): Delete everywhere, the dialog's main
 * button, takes it out of every place, its rows to the Trash with it, each
 * mention left its label as plain text; Keep it where it is, beside it,
 * keeps the node at its first place with its tags and Library entry off,
 * and leaves each other place a copy with copies of its rows. Both ways
 * each property value keeps its name, as plain text. That reaches places
 * the user is not looking at, so it asks first, with the counts. A row nothing uses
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
        (sum, u) => ({
          places: sum.places + u.places,
          copies: sum.copies + u.copies,
          mentions: sum.mentions + u.mentions,
          values: sum.values + u.values,
        }),
        { places: 0, copies: 0, mentions: 0, values: 0 },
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
          : `Delete ${count(pending.labels.length)} nodes?`
      }
      body={<LibraryDeleteWarning count={pending.labels.length} usage={pending.usage} />}
      confirmLabel="Delete everywhere"
      destructive
      other={
        pending.usage.places > 0 ? (
          <Button onClick={() => { go(false) }}>Keep it where it is</Button>
        ) : undefined
      }
      onCancel={() => { setPending(null) }}
      onConfirm={() => { go(true) }}
    />
  )

  return { requestDissolve, confirmDialog }
}

const count = (n: number) => n.toLocaleString('en')

/**
 * Where it appears outside the Library, what mentions it and which
 * properties hold it as their value: a whole sentence per count, a zero
 * leaving its sentence out (docs/plans/copy-rewrite.md).
 */
function usageSentences(one: boolean, { places, mentions, values }: LibraryNodeUsage): ReactNode[] {
  const said: ReactNode[] = []
  if (places > 0) {
    said.push(
      one
        ? places === 1
          ? <>It appears in <strong>1 place</strong> outside the Library.</>
          : <>It appears in <strong>{count(places)} places</strong> outside the Library.</>
        : places === 1
          ? <>One of them appears in <strong>1 place</strong> outside the Library.</>
          : <>Between them, they appear in <strong>{count(places)} places</strong> outside the Library.</>,
    )
  }
  if (mentions > 0) {
    said.push(
      one
        ? mentions === 1
          ? <><strong>1 node</strong> mentions it.</>
          : <><strong>{count(mentions)} nodes</strong> mention it.</>
        : mentions === 1
          ? <><strong>1 node</strong> mentions one of them.</>
          : <><strong>{count(mentions)} nodes</strong> mention them.</>,
    )
  }
  if (values > 0) {
    said.push(
      one
        ? values === 1
          ? <>It is the value of <strong>1 property</strong>.</>
          : <>It is the value of <strong>{count(values)} properties</strong>.</>
        : values === 1
          ? <>One of them is the value of <strong>1 property</strong>.</>
          : <>They are the values of <strong>{count(values)} properties</strong>.</>,
    )
  }
  return said
}

/** What each button does to a node with places outside the Library, a sentence each. */
function bothButtons(one: boolean, copies: number): string[] {
  const said = one
    ? [
        'Delete everywhere moves it to the Trash, with whatever only it holds, and takes it out of every place.',
        'Keep it where it is takes off its tags and its Library entry, and keeps everything else.',
      ]
    : [
        'Delete everywhere moves them to the Trash, with whatever only they hold, and takes them out of every place.',
        'Keep it where it is takes off their tags and their Library entries, and keeps everything else.',
      ]
  if (copies > 0) {
    said.push(`${one ? 'It stays' : 'Each stays'} in its first place. Each other place gets a copy, with copies of the nodes under it.`)
  }
  return said
}

/** What each button does, and what becomes of the mentions and the values, a sentence each. */
function outcomeSentences(one: boolean, { places, copies, mentions, values }: LibraryNodeUsage): string[] {
  const said: string[] = []
  if (places > 0) {
    said.push(...bothButtons(one, copies))
    if (mentions > 0) said.push('Delete everywhere turns each mention into plain text. Keep it where it is keeps each mention’s link.')
  } else {
    said.push(one ? 'Delete everywhere moves it to the Trash, with whatever only it holds.' : 'Delete everywhere moves them to the Trash, with whatever only they hold.')
    if (mentions > 0) said.push('Each mention keeps its words, as plain text.')
  }
  if (values > 0) said.push('Each of those properties keeps its value’s name, as plain text.')
  said.push('Undo puts everything back.')
  return said
}

/** The counts, then what each button leaves and what Undo brings back. */
function LibraryDeleteWarning({ count: nodes, usage }: { count: number; usage: LibraryNodeUsage }) {
  const one = nodes === 1
  return (
    <>
      <p>
        {usageSentences(one, usage).map((s, i) => (
          <span key={i}>
            {i > 0 && ' '}
            {s}
          </span>
        ))}
      </p>
      <p>{outcomeSentences(one, usage).join(' ')}</p>
    </>
  )
}
