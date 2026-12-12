// The window's calls for Print and Export (docs/plans/document-view.md, parts
// 3 and 4), kept beside `print-page.ts`, their one caller.

/** The File menu's Print and Export entries. Returns the unsubscribe. */
export function onExportPage(callback: (kind: string) => void): () => void {
  try {
    return window.aleph.onExportPage(callback)
  } catch {
    return () => {} // why: no bridge under test.
  }
}

/** Export the node as Markdown, Word or PDF, to the file the person chooses; its path, or null when the dialog was closed. */
export function exportDocument(blockId: string, kind: 'markdown' | 'word' | 'pdf'): Promise<{ file: string } | null> {
  return window.aleph.exportDocument(blockId, kind)
}

/** The system's print dialog for the window's page; true once printed. */
export function printPage(): Promise<boolean> {
  return window.aleph.printPage()
}
