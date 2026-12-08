// The outline's rows as the specs find them: by the block's id, or by the
// row's whole text. A row ending in a pill keeps a zero-width space after it
// for the caret, which the match by text allows.

import type { Locator, Page } from '@playwright/test'

/** Matches a row's whole text, read as plain text, with the zero-width space a row ending in a pill keeps. */
export const exactly = (text: string): RegExp => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\u200B?$`)

/** The first editor showing the block `id`. */
export const editorOf = (page: Page, id: string): Locator => page.locator(`.block-editor-input[data-block-id="${id}"]`).first()

/** The first editor whose whole text is `text`. */
export const editorWithText = (page: Page, text: string): Locator => page.locator('.block-editor-input', { hasText: exactly(text) }).first()

/** The first row showing the block `id`. */
export const rowOf = (page: Page, id: string): Locator => page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()

/** The first row whose whole text is `text`, in its editor or, for a clone, its pill. */
export const rowWithText = (page: Page, text: string): Locator =>
  page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input, .clone-pill', { hasText: exactly(text) }) }).first()
