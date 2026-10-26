// The search kernel (EA9, docs/plans/ea9-semantic-index-by-change.md): its
// bytes are its text assembled, and each build's products are the integer
// dot products.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { seeded } from '../../../test-support/writer-workspace.js'
import { assembleKernels, kernelBytesSource } from '../../../scripts/assemble-kernel.js'
import { DOT_I8, DOT_I8_RELAXED } from './kernel-bytes.js'
import { loadKernel } from './kernel.js'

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

  it('loads the relaxed build where the runtime has relaxed SIMD', () => {
    expect(loadKernel().relaxed).toBe(wasm.validate(Buffer.from(DOT_I8_RELAXED, 'base64')))
  })

  for (const [name, base64, top] of [
    ['standard', DOT_I8, 127],
    ['relaxed', DOT_I8_RELAXED, 63],
  ] as const) {
    it(`gives each row's dot product with the query: the ${name} build`, () => {
      const bytes = Buffer.from(base64, 'base64')
      if (!wasm.validate(bytes)) return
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
        for (let k = 0; k < stride; k++) dot += memory[i * stride + k]! * memory[queryAt + k]!
        expect(out[i]).toBe(dot)
      }
    })
  }
})
