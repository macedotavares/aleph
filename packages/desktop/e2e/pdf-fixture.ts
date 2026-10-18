// A PDF built in the spec, for the viewer and its clippings (MD2).

/** A PDF of `pages`, each a list of lines of text drawn down the page, its offsets counted. */
export function pdfOf(pages: string[][]): Buffer {
  const objects: string[] = []
  const add = (body: string) => objects.push(body) - 1
  const catalog = add('')
  const pagesObj = add('')
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const pageIds: number[] = []
  for (const lines of pages) {
    const stream = lines.map((line, i) => `BT /F1 24 Tf 72 ${720 - i * 600} Td (${line}) Tj ET`).join('\n')
    const contents = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    pageIds.push(
      add(
        `<< /Type /Page /Parent ${pagesObj + 1} 0 R /MediaBox [0 0 612 792] /Contents ${contents + 1} 0 R ` +
          `/Resources << /Font << /F1 ${font + 1} 0 R >> >> >>`,
      ),
    )
  }
  objects[catalog] = `<< /Type /Catalog /Pages ${pagesObj + 1} 0 R >>`
  objects[pagesObj] = `<< /Type /Pages /Kids [${pageIds.map(i => `${i + 1} 0 R`).join(' ')}] /Count ${pageIds.length} >>`
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((body, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog + 1} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}
