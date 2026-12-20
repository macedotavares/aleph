// Checks a Linux build's unpacked folder (release/linux-unpacked or
// release/linux-arm64-unpacked) for what electron-builder.yml's `linux.files`
// keeps out: another platform's or another CPU's native binaries, musl
// builds, ONNX Runtime's CUDA and TensorRT providers, and better-sqlite3's C
// sources. It also checks that what the app does load is there, so an
// exclusion that reaches too far fails here rather than on someone's desktop.
// The installer and port workflows run it after packaging.
//
//   pnpm exec tsx scripts/check-linux-package.ts release/linux-unpacked x64

import { readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const UNPACKED = 'resources/app.asar.unpacked/node_modules'

/** The files a Linux build for `arch` must carry, relative to the unpacked folder. */
export function requiredFiles(arch: string): string[] {
  return [
    `${UNPACKED}/better-sqlite3/prebuilds/linux-${arch}.node`,
    `${UNPACKED}/onnxruntime-node/bin/napi-v6/linux/${arch}/onnxruntime_binding.node`,
    `${UNPACKED}/onnxruntime-node/bin/napi-v6/linux/${arch}/libonnxruntime.so.1`,
  ]
}

/** Why a Linux build for `arch` should not carry `rest`, a path under node_modules; null when it should. */
function strayReason(rest: string, arch: string): string | null {
  const onnx = /^onnxruntime-node\/bin\/napi-v6\/([^/]+)\/([^/]+)\/(.+)$/u.exec(rest)
  if (onnx !== null) {
    const [, platform, cpu, name = ''] = onnx
    if (platform !== 'linux') return "another platform's"
    if (cpu !== arch) return "another CPU's"
    return /providers_(cuda|tensorrt)/u.test(name) ? 'a GPU provider semantic search never asks for' : null
  }
  const sqlite = /^better-sqlite3\/prebuilds\/(.+)\.node$/u.exec(rest)
  if (sqlite !== null) return sqlite[1] === `linux-${arch}` ? null : "another platform's or CPU's"
  return /^better-sqlite3\/(deps|src)\//u.test(rest) ? 'C sources' : null
}

/** Each file of `files` (paths with forward slashes) a Linux build for `arch` should not carry, with the reason. */
export function strayFiles(files: readonly string[], arch: string): string[] {
  const stray: string[] = []
  for (const file of files) {
    if (!file.startsWith(`${UNPACKED}/`)) continue
    const reason = strayReason(file.slice(UNPACKED.length + 1), arch)
    if (reason !== null) stray.push(`${file}: ${reason}`)
  }
  return stray
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, arch] = process.argv.slice(2)
  if (dir === undefined || arch === undefined) {
    console.error('usage: check-linux-package.ts <unpacked folder> <x64|arm64>')
    process.exit(2)
  }
  const files = listFiles(dir)
  const have = new Set(files)
  const problems = [
    ...requiredFiles(arch)
      .filter((file) => !have.has(file))
      .map((file) => `${file}: missing`),
    ...strayFiles(files, arch),
  ]
  for (const problem of problems) console.error(problem)
  if (problems.length > 0) process.exit(1)
  console.log(`${dir}: ${files.length} files, only Linux ${arch}'s native binaries`)
}
