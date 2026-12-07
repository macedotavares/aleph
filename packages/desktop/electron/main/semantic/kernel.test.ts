// The search kernel (EA9, docs/plans/ea9-semantic-index-by-change.md): its
// bytes are its text assembled, and each build's products are the integer
// dot products.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { seeded } from '../../../test-support/writer-workspace.js'
import { assembleKernels, kernelBytesSource } from '../../../scripts/assemble-kernel.js'
import { DOT_I8, DOT_I8_RELAXED } from './kernel-bytes.js'
import { loadKernel, sumsRight, type DotKernel } from './kernel.js'
import { present } from '@aleph/shared'

interface Wasm {
  validate(bytes: Uint8Array): boolean
  Module: new (bytes: Uint8Array) => object
  Instance: new (module: object) => { exports: { memory: { buffer: ArrayBuffer; grow(pages: number): number }; dots: (...args: number[]) => void } }
}
const wasm = (globalThis as unknown as { WebAssembly: Wasm }).WebAssembly

describe('the search kernel', () => {
  it('is its text assembled (`pnpm kernel` writes it)', async () => {
    const source = readFileSync(join(import.meta.dirname, 'kernel-bytes.ts'), 'utf8')
    expect(source).toBe(kernelBytesSource(await assembleKernels()))
  })

  it('loads the relaxed build where the runtime has relaxed SIMD and its sums come out right', () => {
    const kernel = loadKernel()
    expect(kernel.relaxed).toBe(wasm.validate(Buffer.from(DOT_I8_RELAXED, 'base64')) && process.arch === 'arm64')
    expect(sumsRight(kernel)).toBe(true)
  })

  it('refuses a build whose sums come out otherwise, as relaxed SIMD sums on Intel and AMD', () => {
    const standard = loadKernel()
    // The dot product with the row's bytes read unsigned: x86's relaxed sum.
    const unsigned: DotKernel = {
      relaxed: true,
      memory: standard.memory,
      dots(rows, n, stride, q, out) {
        const bytes = new Int8Array(standard.memory.buffer)
        const products = new Int32Array(standard.memory.buffer, out, n)
        for (let i = 0; i < n; i++) {
          let dot = 0
          for (let k = 0; k < stride; k++) dot += (present(bytes[rows + i * stride + k]) & 0xff) * present(bytes[q + k])
          products[i] = dot
        }
      },
    }
    expect(sumsRight(unsigned)).toBe(false)
  })

  for (const [name, base64, top] of [
    ['standard', DOT_I8, 127],
    ['relaxed', DOT_I8_RELAXED, 63],
  ] as const) {
    const bytes = Buffer.from(base64, 'base64')
    // A build the runtime can't validate, and the relaxed build where it sums otherwise (Aleph then takes the standard
    // one, on Intel and AMD), is skipped by name, so the report says skipped where the case holds nothing (MD13,
    // docs/test-audit.md).
    const runs = wasm.validate(bytes) && (name !== 'relaxed' || loadKernel().relaxed)
    it.skipIf(!runs)(`gives each row's dot product with the query: the ${name} build`, () => {
      const { exports } = new wasm.Instance(new wasm.Module(bytes))
      const random = seeded(name.length)
      const n = 257
      const stride = 48
      const queryAt = n * stride
      const outAt = queryAt + stride
      const memory = new Int8Array(exports.memory.buffer)
      for (let i = 0; i < queryAt; i++) memory[i] = Math.floor(random() * 255) - 127
      for (let k = 0; k < stride; k++) memory[queryAt + k] = Math.floor(random() * (2 * top + 1)) - top
      exports.dots(0, n, stride, queryAt, outAt)
      const out = new Int32Array(exports.memory.buffer, outAt, n)
      for (let i = 0; i < n; i++) {
        let dot = 0
        for (let k = 0; k < stride; k++) dot += present(memory[i * stride + k]) * present(memory[queryAt + k])
        expect(out[i]).toBe(dot)
      }
    })
  }
})
