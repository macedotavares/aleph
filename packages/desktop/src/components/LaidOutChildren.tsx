import type { MouseEvent, ReactNode } from 'react'
import { DocumentLayoutContext, type DocumentLayout } from '../contexts/DocumentLayoutContext.js'
import { ListLayoutContext, type ListDress, type ListLayout } from '../contexts/ListLayoutContext.js'
import type { TabsOfNode } from '../hooks/useNodeTabs.js'
import { NodeTabs } from './NodeTabs.js'

interface LaidOutChildrenProps {
  nodeId: string
  /** The document its rows stand in, if any (docs/plans/document-view.md). */
  document?: DocumentLayout | null
  layout: ListLayout | null
  tabs: TabsOfNode | null
  /** The rows as drawn: every card, or the open tab's row. */
  children: ReactNode
}

/**
 * A node's children as its view lays them out (docs/plans/page-layouts.md):
 * a grid of cards, the tabs' strip over the open tab's row, or as they are.
 * Each card and the open tab are the child's own row, dressed (rule §10).
 */
export function LaidOutChildren({ nodeId, document = null, layout, tabs, children }: LaidOutChildrenProps) {
  return (
    <DocumentLayoutContext.Provider value={document}>
      <ListLayoutContext.Provider value={layout}>
        <Frame nodeId={nodeId} layout={layout?.layout ?? null} tabs={tabs}>
          {children}
        </Frame>
      </ListLayoutContext.Provider>
    </DocumentLayoutContext.Provider>
  )
}

function Frame({ nodeId, layout, tabs, children }: { nodeId: string; layout: ListLayout['layout'] | null; tabs: TabsOfNode | null; children: ReactNode }) {
  if (layout === 'cards') return <div className="card-grid">{children}</div>
  if (layout === 'tabs' && tabs !== null) {
    const add = tabs.add
    return (
      <NodeTabs nodeId={nodeId} tabs={tabs.rows} chosenId={tabs.chosenId} onChoose={tabs.choose} onAdd={add === null ? null : () => void add()}>
        {children}
      </NodeTabs>
    )
  }
  return children
}

/** What a row draws below it besides its rows (its fields, references, a portal) stands in no document, tabs or cards. */
export function NoLayouts({ children }: { children: ReactNode }) {
  return (
    <DocumentLayoutContext.Provider value={null}>
      <ListLayoutContext.Provider value={null}>{children}</ListLayoutContext.Provider>
    </DocumentLayoutContext.Provider>
  )
}

/**
 * A card's click, for a row dressed as one: it opens its node from any part of it but its text and its controls (docs/plans/page-layouts.md).
 * A clone card's pill widget fills its title cell: the pill is its own, the room beside it is the card's (backlog #1718).
 */
export function openFromCard(
  dress: ListDress | null,
  open: (id: string, ancestors: string[]) => void,
  id: string,
  ancestors: string[],
): ((e: MouseEvent) => void) | undefined {
  if (dress !== 'card') return undefined
  return (e) => {
    const el = e.target instanceof Element ? e.target : null
    if (
      el?.closest(
        '.block-editor-input, .clone-pill, [data-pill-after], button, a, input, .chip, .outline-item-bullet, .task-checkbox, .outline-item-children',
      ) === null
    )
      open(id, ancestors)
  }
}

/**
 * A press on a card's blank, in its title cell beside the text or its tags:
 * it is the card's click, which opens its page. No caret is placed first,
 * and the focus the press would take is let go: the caret at the end of the
 * title showed for the frames before the page took over (backlog #1693). A
 * clone card's pill widget fills the cell, so its room beside the pill is
 * blank too (backlog #1718). A press on the text, a tag, the pill or the
 * control after it stays theirs.
 */
export function pressCardBlank(e: MouseEvent<HTMLDivElement>): void {
  if (e.defaultPrevented || e.button !== 0 || !(e.target instanceof Element)) return
  if (e.target.closest('.block-tag, .block-editor-input, .clone-pill, [data-pill-after]') !== null) return
  e.preventDefault()
  if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur()
}
