// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

const exportDocument = vi.fn()
const printPage = vi.fn()
const showToast = vi.fn()
vi.mock('./export-bridge.js', () => ({ exportDocument, printPage }))
vi.mock('./toast.js', () => ({ showToast }))
vi.mock('./page-at-rest.js', () => {
  class PageNotReadyError extends Error {}
  return { PageNotReadyError, pageAtRest: () => Promise.reject(new PageNotReadyError()) }
})

const { runPageExport } = await import('./print-page.js')

describe('a page that never comes to rest', () => {
  it.each([
    ['pdf', 'Couldn’t export the page. It didn’t finish loading. Try again.'],
    ['print', 'Couldn’t print the page. It didn’t finish loading. Try again.'],
  ] as const)('is not written as %s, and says why', async (kind, words) => {
    await runPageExport(kind, 'a-node')
    expect(showToast).toHaveBeenLastCalledWith(words, [], { failed: true })
    expect(exportDocument).not.toHaveBeenCalled()
    expect(printPage).not.toHaveBeenCalled()
  })
})
