// `node:fs/promises` on the phone (M6, docs/plans/m6-phone-peer.md, step 4):
// the promised calls of `node-fs.ts`, which make them over the file port.

import { promises } from './node-fs.js'

export const { mkdir, open, rename, writeFile, readFile } = promises
