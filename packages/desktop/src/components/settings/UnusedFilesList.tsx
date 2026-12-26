import { figureKindOf } from '@aleph/shared'
import { assetUrl } from '../../lib/render-links.js'
import { pdfChipThumb } from '../../lib/chip-thumbs.js'
import { formatBytes } from '../../lib/byte-size.js'
import { CLEAR_SELECTION, SELECT_ALL, moveFileLabel, selectedLine } from '../../lib/storage-words.js'
import { Button } from '../buttons/Button.js'
import { TaskCheckbox } from '../TaskCheckbox.js'

// The clean-up dialog's list (Settings › Storage, backlog #1354): each unused
// file with its preview, its name, its size and a tick box, and the two buttons
// that tick all of them or none. The preview is what a file's chip draws
// (`chipLead` in `lib/render-links.ts`: the picture, a PDF's first page, a
// video's first frame, or a mark of its kind), at a larger size.
// Motion: the tick box's own (fill over `quick`, the check drawn over `base`);
// the buttons and the count change in place with no tween.

/** The unused file's preview, drawn with the chip's classes. */
function Preview({ name }: { name: string }) {
  const path = `assets/${name}`
  const url = assetUrl(path)
  switch (figureKindOf(name)) {
    case 'image':
      return <img className="file-chip-thumb" src={url} alt="" draggable={false} />
    case 'pdf': {
      const page = pdfChipThumb(path, url)
      return (
        <span
          className="file-chip-thumb file-chip-thumb--pdf"
          data-thumb-for={path}
          style={page === null ? undefined : { backgroundImage: `url("${page}")` }}
        />
      )
    }
    case 'video':
      return (
        <span className="file-chip-thumb file-chip-thumb--video">
          <video src={`${url}#t=0.1`} muted preload="metadata" tabIndex={-1} />
        </span>
      )
    case 'audio':
      return <span className="file-chip-mark file-chip-mark--audio" />
    default:
      return <span className="file-chip-mark file-chip-mark--file" />
  }
}

export function UnusedFilesList({
  files,
  ticked,
  onToggle,
  onSelectAll,
  onClear,
}: {
  files: ReadonlyArray<{ name: string; bytes: number }>
  ticked: ReadonlySet<string>
  onToggle: (name: string) => void
  onSelectAll: () => void
  onClear: () => void
}) {
  return (
    <div className="unused-files">
      <div className="unused-files-head">
        <span className="settings-item-value">{selectedLine(ticked.size, files.length)}</span>
        <span className="unused-files-actions">
          <Button variant="ghost" disabled={ticked.size === files.length} onClick={onSelectAll}>
            {SELECT_ALL}
          </Button>
          <Button variant="ghost" disabled={ticked.size === 0} onClick={onClear}>
            {CLEAR_SELECTION}
          </Button>
        </span>
      </div>
      <ul className="unused-files-list overlay-scroll">
        {files.map((file) => (
          <li
            key={file.name}
            className="unused-file"
            onClick={() => {
              onToggle(file.name)
            }}
          >
            <TaskCheckbox
              className="unused-file-check"
              state={ticked.has(file.name) ? 'done' : 'todo'}
              label={moveFileLabel(file.name)}
              onToggle={() => {
                onToggle(file.name)
              }}
            />
            <span className="unused-file-preview">
              <Preview name={file.name} />
            </span>
            <span className="unused-file-name" title={file.name}>
              {file.name}
            </span>
            <span className="unused-file-size">{formatBytes(file.bytes)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
