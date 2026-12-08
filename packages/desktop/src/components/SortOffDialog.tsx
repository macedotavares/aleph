import { answerSortOff, useSortOffQuestion } from '../lib/sort-off.js'
import { ConfirmDialog } from './ConfirmDialog.js'

// The question a move by hand asks in a sorted list (V1,
// docs/plans/views.md, `lib/sort-off.ts`). Mounted once, in the app.
export function SortOffDialog() {
  const question = useSortOffQuestion()
  if (question === null) return null
  return (
    <ConfirmDialog
      title="Turn the sort off?"
      body={
        <p>
          This list is sorted by {question.by}, so a node you move by hand wouldn’t show where you put it. With the
          sort off, the list shows your own order, with the move in it.
        </p>
      }
      confirmLabel="Turn sort off"
      onConfirm={() => { answerSortOff(true) }}
      onCancel={() => { answerSortOff(false) }}
    />
  )
}
