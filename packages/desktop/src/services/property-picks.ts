import type { Block, PrimitiveType, ValuesMode } from '@aleph/shared'
import { generateKeyBetween } from '@aleph/shared'
import { contentToPlainText, parseSoleLink } from '../lib/render-links.js'
import { resolveOptions } from '../lib/property-options.js'
import { historyStore, recordRebindPropertyValueRef } from './history/index.js'
import { localDataService, rawLocalDataService } from './local-data-service.js'

// Picking a value for a property with fixed options
// (docs/plans/select-property-picker.md). A value is its own block: typing
// fills a draft block, and a pick rebinds the value onto the option's
// block. `prior` is the pick an edit replaced, so a pick can be undone back
// to it and an edit left without one can put it back.

export interface ValueRef {
  id: string
  label: string
}

const norm = (content: string) => contentToPlainText(content).trim().toLowerCase()

/**
 * Rebind a value onto `target`, as one undo step back to `prior`. With no
 * prior pick, undo lands on an empty value, which leaving the cell
 * removes: the draft still holds the typed text, and a fixed property
 * keeps none. `entered`, what the cell held when it was entered: the value
 * the pick replaces goes to the Trash's list with it (2026-11-20).
 */
export async function pickValue(valueId: string, prior: ValueRef | undefined, target: Block, entered: string | null = null): Promise<void> {
  const from = prior ?? (await emptyValue())
  await recordRebindPropertyValueRef(valueId, from.id, from.label, target.id, target.content, entered)
}

/**
 * The blocks `pickValue` made to stand for "nothing picked", for an undo to
 * land on. Such a block holds no text and is in no file until a value points
 * at it, which is why a cell showing one must be left, or never entered, to
 * remove its value (`PropertyValueOutlineItem`).
 */
const madeEmpty = new Set<string>()

/** Whether `blockId` is an empty block `pickValue` made for an undo to land on. */
export function isMadeEmpty(blockId: string): boolean {
  return madeEmpty.has(blockId)
}

async function emptyValue(): Promise<ValueRef> {
  const empty = await rawLocalDataService.createBlock('', null, null, generateKeyBetween(null, null))
  madeEmpty.add(empty.block.id)
  return { id: empty.block.id, label: '' }
}

/**
 * Add `text` at the end of the definition's Options and pick it, as one
 * undo step. False when the definition has no Options container.
 */
export async function addOptionAndPick(
  valueId: string,
  defId: string,
  text: string,
  prior: ValueRef | undefined,
): Promise<boolean> {
  const containerId = await localDataService.getOptionsContainer(defId)
  if (containerId === null) return false
  await historyStore.batch('add-option', async () => {
    const options = await localDataService.getChildren(containerId)
    const last = options[options.length - 1]?.placement.position ?? null
    const option = await localDataService.createBlock(text, null, containerId, generateKeyBetween(last, null))
    await pickValue(valueId, prior, option.block)
  }, valueId)
  return true
}

/**
 * A new node carrying `tag`, named `text`, picked, as one undo step: a
 * name typed into a field whose values are nodes, whose source asks for
 * that tag (docs/plans/property-types.md). The tag files it in the Library.
 */
export async function createTaggedAndPick(
  valueId: string,
  tag: string,
  text: string,
  prior: ValueRef | undefined,
): Promise<void> {
  await historyStore.batch('new-tagged-value', async () => {
    const node = await localDataService.createBlock(text, null, null, generateKeyBetween(null, null))
    await localDataService.addTag(node.block.id, tag)
    await pickValue(valueId, prior, node.block)
  }, valueId)
}

/**
 * A node outside the search's results, given the tag and picked, as one
 * undo step: a node made inline and never tagged, picked by name from the
 * cell's list. The tag puts it among the search's results.
 */
export async function tagAndPick(
  valueId: string,
  tag: string,
  node: Block,
  prior: ValueRef | undefined,
): Promise<void> {
  await historyStore.batch('tag-and-pick-value', async () => {
    await localDataService.addTag(node.id, tag)
    await pickValue(valueId, prior, node)
  }, valueId)
}

/**
 * Typing on a pick starts over: a draft holding the typed character, bound
 * to the value outside history. Only the pick that ends the edit is an
 * undo step.
 */
export async function draftOverPick(valueId: string, char: string): Promise<Block> {
  const draft = await rawLocalDataService.createBlock(char, null, null, generateKeyBetween(null, null))
  await rawLocalDataService.rebindPropertyValueRef(valueId, draft.block.id, char)
  return draft.block
}

/** Put back what the value held before the edit, outside history. */
export async function restoreValue(valueId: string, from: ValueRef): Promise<void> {
  await rawLocalDataService.rebindPropertyValueRef(valueId, from.id, from.label)
}

/**
 * A new plain node named `text`, picked, as one undo step: a name typed into
 * a field that takes any node. It lives in its field, as a value typed in a
 * Freeform field does, and nothing is filed in the Library (your rule of
 * 2026-11-14, docs/plans/one-field-type-for-writing.md).
 */
export async function createNodeAndPick(
  valueId: string,
  text: string,
  prior: ValueRef | undefined,
): Promise<void> {
  await historyStore.batch('new-node-value', async () => {
    const node = await localDataService.createBlock(text, null, null, generateKeyBetween(null, null))
    await pickValue(valueId, prior, node.block)
  }, valueId)
}

/**
 * The option a finished edit names: a link to one, or its name typed out,
 * ignoring case. Null when it names none.
 */
export async function optionNamedBy(defId: string, type: PrimitiveType | undefined, mode: ValuesMode | undefined, content: string): Promise<Block | null> {
  const options = (await resolveOptions(defId, type, mode)).map((o) => o.block.block)
  const link = parseSoleLink(content)
  if (link) return options.find((o) => o.id === link.id) ?? null
  const typed = norm(content)
  if (typed === '') return null
  return options.find((o) => norm(o.content) === typed) ?? null
}

/** Whether `text` is already one of `options`, ignoring case. */
export function isOptionName(options: Block[], text: string): boolean {
  const typed = norm(text)
  return options.some((o) => norm(o.content) === typed)
}
