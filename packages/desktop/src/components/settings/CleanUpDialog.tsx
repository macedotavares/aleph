import { useCallback, useState } from 'react'
import { cleanUpBody, cleanUpTitle } from '../../lib/storage-words.js'
import { ConfirmDialog } from '../ConfirmDialog.js'
import { UnusedFilesList } from './UnusedFilesList.js'

// Settings › Storage's clean-up dialog (backlog #1354): the unused files it
// can move, each ticked until the person unticks it, and Move to Trash for the
// ticked ones alone, which waits while none is. A file is ticked until it is
// named in `skipped`, so one that turns up while the dialog is open arrives
// ticked. States: files listed (all, some or none ticked; many scroll). The
// dialog closes itself if the list empties (`StorageSection`).
export function CleanUpDialog({
  files,
  onConfirm,
  onCancel,
}: {
  files: ReadonlyArray<{ name: string; bytes: number }>
  onConfirm: (names: string[]) => void
  onCancel: () => void
}) {
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set())
  const tickedFiles = files.filter((f) => !skipped.has(f.name))
  const ticked = new Set(tickedFiles.map((f) => f.name))
  const bytes = tickedFiles.reduce((sum, f) => sum + f.bytes, 0)

  const toggle = useCallback((name: string) => {
    setSkipped((prev) => {
      const next = new Set(prev)
      if (!next.delete(name)) next.add(name)
      return next
    })
  }, [])

  return (
    <ConfirmDialog
      title={cleanUpTitle(ticked.size)}
      body={
        <>
          <p>{cleanUpBody(ticked.size, bytes)}</p>
          <UnusedFilesList
            files={files}
            ticked={ticked}
            onToggle={toggle}
            onSelectAll={() => {
              setSkipped(new Set())
            }}
            onClear={() => {
              setSkipped(new Set(files.map((f) => f.name)))
            }}
          />
        </>
      }
      confirmLabel="Move to Trash"
      confirmDisabled={ticked.size === 0}
      wide
      destructive
      onConfirm={() => {
        onConfirm(tickedFiles.map((f) => f.name))
      }}
      onCancel={onCancel}
    />
  )
}
