// Print, PDF, Markdown and Word (docs/plans/document-view.md, parts 3 and 4).
// Each export asks where to save through the system's dialog and writes only
// the file chosen there. Print and PDF take the window's page as it is drawn,
// in its print stylesheet (`styles/print.css`); Markdown and Word are written
// from the node's rows (`services/document-export.ts`).

import { writeFile } from 'node:fs/promises'
import { dialog, type SaveDialogOptions, type WebContents } from 'electron'
import { blockTitleText } from '@aleph/shared'
import { getBlock } from './services/block-reads.js'
import { AppError, type Ctx } from './services/context.js'
import { exportNode, fileSafe } from './services/document-export.js'

/** What an export is asked to make. */
export type ExportKind = 'markdown' | 'word' | 'pdf'

/** Where a file went, or null when the dialog was closed with nothing chosen. */
export type ExportResult = { file: string } | null

const KINDS: Record<ExportKind, { extension: string; name: string }> = {
  markdown: { extension: 'md', name: 'Markdown' },
  word: { extension: 'docx', name: 'Word document' },
  pdf: { extension: 'pdf', name: 'PDF' },
}

export function isExportKind(value: unknown): value is ExportKind {
  return value === 'markdown' || value === 'word' || value === 'pdf'
}

/** The page margins of a printed page, in the print stylesheet's own `@page`. */
const PAGE = { preferCSSPageSize: true, printBackground: true } as const

/** Asks where `fileName` goes; the path chosen, or null when the person closes the dialog. */
async function chooseFile(fileName: string, kind: ExportKind): Promise<string | null> {
  const { extension, name } = KINDS[kind]
  const options: SaveDialogOptions = {
    title: `Export as ${name}`,
    defaultPath: fileName,
    filters: [{ name, extensions: [extension] }],
  }
  const chosen = await dialog.showSaveDialog(options)
  return chosen.canceled || chosen.filePath === '' ? null : chosen.filePath
}

/**
 * Exports the node `blockId` as `kind`, to the file the person chooses. A PDF
 * is the window's own page printed to a file; the renderer has made the page
 * whole before it asks (`lib/print-page.ts`).
 */
export async function exportDocument(sender: WebContents, ctx: Ctx, blockId: string, kind: ExportKind): Promise<ExportResult> {
  if (kind === 'pdf') {
    const title = blockTitleText(getBlock(ctx, blockId))
    const file = await chooseFile(`${fileSafe(title)}.pdf`, kind)
    if (file === null) return null
    await writeFile(file, await sender.printToPDF(PAGE))
    return { file }
  }
  const made = await exportNode(ctx, blockId, kind)
  const file = await chooseFile(made.fileName, kind)
  if (file === null) return null
  await writeFile(file, made.bytes)
  return { file }
}

/** Opens the system's print dialog for the window's page; true once it was printed, false when it was closed. */
export function printPage(sender: WebContents): Promise<boolean> {
  return new Promise((resolve, reject) => {
    sender.print({ printBackground: true }, (success, reason) => {
      if (success || reason === 'cancelled' || reason === 'Print job canceled') resolve(success)
      else reject(AppError.invalidInput(`The page could not be printed: ${reason}`))
    })
  })
}
