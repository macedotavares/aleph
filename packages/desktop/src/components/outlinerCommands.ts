import { TextSelection } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/react'
import { LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

const PROTECTED_IDS = new Set([ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID])

function getOutlineItemDepth(editor: Editor): number | null {
  const { $from } = editor.state.selection
  for (let d = $from.depth; d >= 0; d--) {
    if ($from.node(d).type.name === 'outlineItem') return d
  }
  return null
}

// Enter: create empty sibling outlineItem after current one
export async function handleEnterKey(editor: Editor): Promise<boolean> {
  const depth = getOutlineItemDepth(editor)
  if (depth === null) return false

  const { state } = editor
  const { $from } = state.selection
  const itemNode = $from.node(depth)
  const { parentBlockId, position } = itemNode.attrs as {
    parentBlockId: string
    position: number
  }

  const newItem = await localDataService.createBlock('', null, parentBlockId, position + 0.001)

  const { schema } = state
  const outlineItemType = schema.nodes['outlineItem']
  const paragraphType = schema.nodes['paragraph']
  if (!outlineItemType || !paragraphType) return false

  const newNode = outlineItemType.create(
    {
      blockId: newItem.block.id,
      placementId: newItem.placement.id,
      parentBlockId,
      position: position + 0.001,
    },
    paragraphType.create(),
  )

  const insertPos = $from.after(depth)
  const tr = state.tr
  tr.insert(insertPos, newNode)
  try {
    tr.setSelection(TextSelection.near(tr.doc.resolve(insertPos + 2)))
  } catch {
    // ignore — ProseMirror will place cursor somewhere valid
  }
  editor.view.dispatch(tr)
  return true
}

// Tab: make current outlineItem the last child of the sibling above it
export async function handleTabKey(editor: Editor): Promise<boolean> {
  const depth = getOutlineItemDepth(editor)
  if (depth === null) return false

  const { state } = editor
  const { $from } = state.selection
  const itemNode = $from.node(depth)
  const itemPos = $from.before(depth)

  const parentNode = $from.node(depth - 1)
  const parentContentStart = $from.start(depth - 1)
  const childIndexInParent = $from.index(depth - 1)

  // Can't indent if first child
  if (childIndexInParent === 0) return true

  const prevSiblingNode = parentNode.child(childIndexInParent - 1)

  // Only indent into another outlineItem (not into the paragraph that is first child of outlineItem)
  if (prevSiblingNode.type.name !== 'outlineItem') return true

  // Calculate position of the previous sibling
  let prevSiblingPos = parentContentStart
  for (let i = 0; i < childIndexInParent - 1; i++) {
    prevSiblingPos += parentNode.child(i).nodeSize
  }

  const newParentBlockId = prevSiblingNode.attrs.blockId as string

  let newPosition = 1000
  if (prevSiblingNode.childCount > 1) {
    const lastChild = prevSiblingNode.child(prevSiblingNode.childCount - 1)
    newPosition = (lastChild.attrs.position as number) + 1
  }

  // Insert inside prevSibling, just before its closing tag
  const insertPos = prevSiblingPos + prevSiblingNode.nodeSize - 1

  const updatedNode = itemNode.type.create(
    { ...itemNode.attrs, parentBlockId: newParentBlockId, position: newPosition },
    itemNode.content,
  )

  // Delete from current position first (prevSiblingPos < itemPos, so no interference)
  const tr = state.tr
  tr.delete(itemPos, itemPos + itemNode.nodeSize)
  // insertPos is before itemPos so it's unaffected by the deletion
  tr.insert(insertPos, updatedNode)
  try {
    tr.setSelection(TextSelection.near(tr.doc.resolve(insertPos + 2)))
  } catch {
    // ignore
  }
  editor.view.dispatch(tr)

  await localDataService.movePlacement(
    itemNode.attrs.placementId as string,
    newParentBlockId,
    newPosition,
  )

  return true
}

// Shift-Tab: move current outlineItem to be a sibling after its parent outlineItem
export async function handleShiftTabKey(editor: Editor): Promise<boolean> {
  const depth = getOutlineItemDepth(editor)
  if (depth === null || depth <= 1) return true

  const { state } = editor
  const { $from } = state.selection
  const itemNode = $from.node(depth)
  const itemPos = $from.before(depth)
  const parentNode = $from.node(depth - 1)
  const parentPos = $from.before(depth - 1)

  // The new parentBlockId is the parent's parentBlockId (i.e., the grandparent block)
  const newParentBlockId = parentNode.attrs.parentBlockId as string
  const newPosition = (parentNode.attrs.position as number) + 0.5

  // Insert just after the parent's closing tag
  const insertPos = parentPos + parentNode.nodeSize

  const updatedNode = itemNode.type.create(
    { ...itemNode.attrs, parentBlockId: newParentBlockId, position: newPosition },
    itemNode.content,
  )

  // Delete current item (it's inside parent, so insertPos shifts by -itemNode.nodeSize)
  const tr = state.tr
  tr.delete(itemPos, itemPos + itemNode.nodeSize)
  const adjustedInsertPos = insertPos - itemNode.nodeSize
  tr.insert(adjustedInsertPos, updatedNode)
  try {
    tr.setSelection(TextSelection.near(tr.doc.resolve(adjustedInsertPos + 2)))
  } catch {
    // ignore
  }
  editor.view.dispatch(tr)

  await localDataService.movePlacement(
    itemNode.attrs.placementId as string,
    newParentBlockId || null,
    newPosition,
  )

  return true
}

// Backspace: trash the block if its paragraph is empty
export async function handleBackspaceKey(editor: Editor): Promise<boolean> {
  const depth = getOutlineItemDepth(editor)
  if (depth === null) return false

  const { state } = editor
  const { $from } = state.selection
  const itemNode = $from.node(depth)
  const paragraph = itemNode.firstChild

  if (paragraph && paragraph.textContent.length > 0) return false

  const blockId = itemNode.attrs.blockId as string
  if (PROTECTED_IDS.has(blockId)) return true

  const itemPos = $from.before(depth)

  const tr = state.tr
  tr.delete(itemPos, itemPos + itemNode.nodeSize)
  const cursorPos = Math.max(1, itemPos - 1)
  try {
    tr.setSelection(TextSelection.near(tr.doc.resolve(cursorPos), -1))
  } catch {
    // ignore
  }
  editor.view.dispatch(tr)

  await localDataService.trashBlock(blockId)
  return true
}
