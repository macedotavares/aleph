// Assemble the search kernel's WebAssembly text into the bytes the semantic
// worker loads (EA9, docs/plans/ea9-semantic-index-by-change.md). `pnpm
// kernel` writes electron/main/semantic/kernel-bytes.ts from dot-i8.wat and
// dot-i8-relaxed.wat; kernel.test.ts holds the file to the text.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import wabtInit from 'wabt'

const DIR = join(import.meta.dirname, '../electron/main/semantic')

/** Each kernel's bytes, in base64. */
export async function assembleKernels(): Promise<{ standard: string; relaxed: string }> {
  const wabt = await wabtInit()
  const assemble = (file: string): string => {
    const mod = wabt.parseWat(file, readFileSync(join(DIR, file), 'utf8'), { simd: true, relaxed_simd: true })
    try {
      mod.resolveNames()
      mod.validate()
      return Buffer.from(mod.toBinary({}).buffer).toString('base64')
    } finally {
      mod.destroy()
    }
  }
  return { standard: assemble('dot-i8.wat'), relaxed: assemble('dot-i8-relaxed.wat') }
}

/** kernel-bytes.ts as `pnpm kernel` writes it. */
export function kernelBytesSource(bytes: { standard: string; relaxed: string }): string {
  return (
    '// The search kernel, assembled by `pnpm kernel` (scripts/assemble-kernel.ts)\n' +
    '// from dot-i8.wat and dot-i8-relaxed.wat: edit those, then run it.\n' +
    '\n' +
    `export const DOT_I8 = '${bytes.standard}'\n` +
    '\n' +
    `export const DOT_I8_RELAXED = '${bytes.relaxed}'\n`
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(join(DIR, 'kernel-bytes.ts'), kernelBytesSource(await assembleKernels()))
}
