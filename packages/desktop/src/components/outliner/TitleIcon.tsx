import { useRef, useState, type ReactNode } from 'react'
import { useNodeIcon } from '../../contexts/NodeIconsContext.js'
import { useInSidePane } from '../../contexts/SidePaneContext.js'
import { useProvideActions } from '../../lib/action-registry.js'
import { NodeIconPicker } from '../NodeIconPicker.js'
import { Button } from '../buttons/Button.js'
import { Icon } from '../Icon.js'

// A page's icon at its title (docs/plans/page-icons-and-covers.md,
// design-system D163): the emoji before the title, a ghost button the caret
// never enters, a press on it opening the emoji panel with Remove; and,
// while the page has none, Add icon beside View at the title's top right,
// shown under the pointer. The palette opens the same panel for the main
// pane's page: "Add icon…", or "Change icon…" once it has one.

/**
 * A ghost button at the title that opens the emoji panel for `blockId`,
 * pressed while the panel is open, and offered to the palette as `action`
 * while it shows in the main pane.
 */
function IconPanelButton({
  blockId,
  className,
  label,
  action,
  children,
}: {
  blockId: string
  className: string
  label: string
  action: string
  children: ReactNode
}) {
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const inSidePane = useInSidePane()
  useProvideActions('page-icon', () =>
    inSidePane
      ? []
      : [
          {
            id: 'app.page-icon',
            name: action,
            group: 'App',
            run: () => {
              setOpen(true)
            },
          },
        ],
  )
  return (
    <>
      <Button
        ref={button}
        variant="ghost"
        size="chrome"
        iconOnly
        className={className}
        title={label}
        aria-label={label}
        aria-expanded={open}
        pressed={open}
        // The caret stays where it was, and the title's wrapper takes no press.
        onMouseDown={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        onClick={() => {
          setOpen((o) => !o)
        }}
      >
        {children}
      </Button>
      {open && (
        <NodeIconPicker
          blockId={blockId}
          anchorEl={button.current}
          trigger={button.current}
          onClose={() => {
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

/** The icon before the title, when the page has one, its own or its tags' (docs/plans/tag-icons.md); a button where the page is the user's to change. */
export function TitleIcon({ blockId, tags, editable }: { blockId: string; tags: readonly string[]; editable: boolean }) {
  const icon = useNodeIcon(blockId, tags)
  if (icon === undefined) return null
  const glyph = (
    <span className="node-icon node-icon--title" aria-hidden="true">
      {icon}
    </span>
  )
  if (!editable) return <span className="title-icon-static">{glyph}</span>
  return (
    <IconPanelButton blockId={blockId} className="title-icon" label="Change icon" action="Change icon…">
      {glyph}
    </IconPanelButton>
  )
}

/** Add icon, at the title's top right while the page has none. */
export function AddIconButton({ blockId, tags }: { blockId: string; tags: readonly string[] }) {
  const icon = useNodeIcon(blockId, tags)
  if (icon !== undefined) return null
  return (
    <IconPanelButton blockId={blockId} className="page-add-icon" label="Add icon" action="Add icon…">
      <Icon name="emoji" size={16} />
    </IconPanelButton>
  )
}
