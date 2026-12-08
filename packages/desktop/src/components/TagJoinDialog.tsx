import { answerTagJoin, useTagJoinQuestion } from '../lib/tag-join.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { TagName } from './TagName.js'

// The question a tag's rename asks when its new name is another tag's
// (`lib/tag-join.ts`). Mounted once, in the app.
export function TagJoinDialog() {
  const question = useTagJoinQuestion()
  if (question === null) return null
  const { from, into, rows } = question
  return (
    <ConfirmDialog
      title={
        <>
          Join <TagName tag={from} /> into <TagName tag={into} />?
        </>
      }
      body={
        // A whole sentence per count (docs/plans/copy-rewrite.md).
        <p>
          {rows === 0 ? (
            <><TagName tag={into} /> is already a tag.</>
          ) : rows === 1 ? (
            <><TagName tag={into} /> is already a tag, on 1 node.</>
          ) : (
            <><TagName tag={into} /> is already a tag, on {rows.toLocaleString('en')} nodes.</>
          )}{' '}
          Joined, they’re one tag named <TagName tag={into} />, with <TagName tag={from} />’s colour and properties, on the
          nodes of both. Undo splits them again.
        </p>
      }
      confirmLabel="Join"
      onConfirm={() => { answerTagJoin(true) }}
      onCancel={() => { answerTagJoin(false) }}
    />
  )
}
