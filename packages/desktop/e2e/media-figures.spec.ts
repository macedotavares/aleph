// Figures for PDFs, audio and video (MD1, docs/plans/media-figures.md): a
// sole link's figure opens under its row as an image's does; a PDF shows
// its first page and opens whole on a click, in Aleph's viewer since MD2,
// Escape closing it; audio and video play with the platform's controls.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `md100000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/paper.pdf][paper.pdf]]
${drawer(id(1))}*** [[file:assets/tone.wav][tone.wav]]
${drawer(id(2))}*** A note with [[file:assets/notes.pdf][notes.pdf]] in it
${drawer(id(3))}`

/** A one-page PDF with a line of text, its offsets counted. */
function tinyPdf(text: string): Buffer {
  const stream = `BT /F1 24 Tf 72 720 Td (${text}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((body, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

/** A quarter second of silence, as a WAV. */
function silentWav(): Buffer {
  const rate = 8000
  const samples = rate / 4
  const data = Buffer.alloc(samples)
  data.fill(128)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate, 28)
  header.writeUInt16LE(1, 32)
  header.writeUInt16LE(8, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

test("a PDF's figure is its first page, and a click opens it whole; audio plays with its controls", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    const assets = join(ws.dir, 'assets')
    mkdirSync(assets, { recursive: true })
    writeFileSync(join(assets, 'paper.pdf'), tinyPdf('Hello from the first page'))
    writeFileSync(join(assets, 'notes.pdf'), tinyPdf('Notes'))
    writeFileSync(join(assets, 'tone.wav'), silentWav())
    await gotoSection(page, 'Notebook')

    // A figure starts closed; the chip opens it: the PDF's first page, drawn.
    await page.locator('.file-chip[data-file-path="assets/paper.pdf"]').first().click()
    const pdf = page.locator('.attachment-figure--pdf canvas').first()
    await expect(pdf).toBeVisible()
    await expect.poll(() => pdf.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(100)
    const inked = () =>
      pdf.evaluate((c: HTMLCanvasElement) => {
        const inPage = <T>(v: T | null | undefined): T => {
          if (v === null || v === undefined) throw new Error('expected a value')
          return v
        }
        const ctx = inPage(c.getContext('2d'))
        const { data } = ctx.getImageData(0, 0, c.width, c.height)
        let dark = 0
        for (let i = 0; i < data.length; i += 4) if (inPage(data[i]) < 128 && inPage(data[i + 3]) > 0) dark += 1
        return dark
      })
    // The page's text, drawn.
    await expect.poll(inked).toBeGreaterThan(50)

    // Audio, with its controls.
    await page.locator('.file-chip[data-file-path="assets/tone.wav"]').first().click()
    const audio = page.locator('.attachment-figure--audio audio').first()
    await expect(audio).toBeVisible()
    await expect(audio).toHaveAttribute('controls', '')

    // The PDF amid text stays shut: one PDF figure, the one opened above.
    await expect(page.locator('.attachment-figure--pdf')).toHaveCount(1)

    // A click opens the PDF whole, in Aleph's viewer (MD2); Escape closes.
    await pdf.click()
    await expect(page.locator('.pdf-viewer')).toBeVisible()
    await expect(page.locator('.pdf-viewer-pane .page[data-page-number="1"] .textLayer span', { hasText: 'Hello' }).first()).toBeAttached({ timeout: 20_000 })
    await page.keyboard.press('Escape')
    await expect(page.locator('.pdf-viewer')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
