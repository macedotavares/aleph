// Print, PDF, Markdown and Word from the page in front
// (docs/plans/document-view.md, parts 3 and 4). A page prints from itself, in
// its print stylesheet (`styles/print.css`): a long page's rows are drawn
// through a window of the ones on screen, so for the length of a print or a
// PDF the window opens (`usePrinting`) and the whole page is in the document.
// Markdown and Word are written by the main process from the node's rows.

import { useEffect, useSyncExternalStore } from 'react'
import { exportDocument, printPage } from './export-bridge.js'
import { pageAtRest, PageNotReadyError } from './page-at-rest.js'
import { clearSheet, drawSheet, sheetIsUp } from './print-sheet.js'
import { showToast } from './toast.js'

/** What the File menu and the palette ask for. */
export type PageExport = 'print' | 'pdf' | 'markdown' | 'word'

let printing = false
const listeners = new Set<() => void>()

function setPrinting(on: boolean): void {
  printing = on
  for (const listener of listeners) listener()
}

/** True while a print or a PDF is being made: the page draws every row. */
function usePrinting(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => printing,
  )
}

/** Pages that are still reading the rest of a long list for the print. */
let unfinished = 0

/**
 * What a page's list asks while it draws: true while a print or a PDF is
 * being made, so the window opens; a list held in part (`partial`) says so
 * until it has read every row, which the print waits for.
 */
export function useWholeForPrint(partial: boolean): boolean {
  const on = usePrinting()
  useEffect(() => {
    if (!on || !partial) return
    unfinished++
    return () => {
      unfinished--
    }
  }, [on, partial])
  return on
}

/** The page being printed: a node's sheet drawn out of sight, else the page in front. */
const printedPage = (): Element | null => document.querySelector('.print-sheet') ?? document.querySelector('.app-main:not(.app-main--side)')

async function pageDrawnWhole(): Promise<void> {
  setPrinting(true)
  await pageAtRest(printedPage, () => unfinished > 0)
}

const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

/**
 * Print or export a node from its row's menu (#2215), the page in front left
 * where it is. Markdown and Word are written from the node's rows; a print and
 * a PDF are the node's page, drawn out of sight for the length of it
 * (`lib/print-sheet.ts`). A second one asked while one is being made is left.
 */
export async function runNodeExport(kind: PageExport, blockId: string): Promise<void> {
  if (kind === 'markdown' || kind === 'word') {
    await runPageExport(kind, blockId)
    return
  }
  if (sheetIsUp()) return
  try {
    await drawSheet(blockId)
    await runPageExport(kind, blockId)
  } finally {
    clearSheet()
  }
}

/**
 * Prints or exports the node `blockId`, the page in front; null when no page
 * is open. Each asks where to go through the system's dialog and writes only
 * what it chooses; the toast says where the file went.
 */
export async function runPageExport(kind: PageExport, blockId: string | null): Promise<void> {
  if (blockId === null) {
    showToast(kind === 'print' ? 'Open a page to print it.' : 'Open a page to export it.')
    return
  }
  try {
    if (kind === 'print') {
      await pageDrawnWhole()
      await printPage()
      return
    }
    if (kind === 'pdf') await pageDrawnWhole()
    const result = await exportDocument(blockId, kind)
    if (result !== null) showToast(`Exported to ${fileName(result.file)}`)
  } catch (err) {
    // why: a refused write or a closed printer has no cause worth showing as code; the person's next step is the same.
    const verb = kind === 'print' ? 'print' : 'export'
    const next = kind === 'print' ? 'Check the printer and try again.' : 'Choose another folder and try again.'
    const why = err instanceof PageNotReadyError ? 'It didn’t finish loading. Try again.' : next
    showToast(`Couldn’t ${verb} the page. ${why}`, [], { failed: true })
  } finally {
    setPrinting(false)
  }
}
