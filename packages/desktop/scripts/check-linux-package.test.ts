import { describe, expect, it } from 'vitest'
import { requiredFiles, strayFiles } from './check-linux-package.js'

const U = 'resources/app.asar.unpacked/node_modules'

describe('check-linux-package', () => {
  it('passes a build that carries only its own platform and CPU', () => {
    const files = [
      ...requiredFiles('x64'),
      `${U}/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime_providers_shared.so`,
      `${U}/better-sqlite3/lib/index.js`,
      'aleph',
    ]
    expect(strayFiles(files, 'x64')).toEqual([])
  })

  it('names another platform, another CPU, the GPU providers, musl and the C sources', () => {
    const files = [
      `${U}/onnxruntime-node/bin/napi-v6/darwin/arm64/libonnxruntime.1.dylib`,
      `${U}/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime.dll`,
      `${U}/onnxruntime-node/bin/napi-v6/linux/arm64/libonnxruntime.so.1`,
      `${U}/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime_providers_cuda.so`,
      `${U}/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime_providers_tensorrt.so`,
      `${U}/better-sqlite3/prebuilds/linuxmusl-x64.node`,
      `${U}/better-sqlite3/prebuilds/linux-arm64.node`,
      `${U}/better-sqlite3/deps/sqlite3/sqlite3.c`,
      `${U}/better-sqlite3/src/better_sqlite3.cpp`,
    ]
    expect(strayFiles(files, 'x64')).toHaveLength(files.length)
  })

  it('reads the CPU from the argument, so an arm64 build keeps arm64', () => {
    expect(strayFiles(requiredFiles('arm64'), 'arm64')).toEqual([])
    expect(strayFiles(requiredFiles('arm64'), 'x64')).toHaveLength(3)
  })
})
