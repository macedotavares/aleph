// The published format's two files of vectors, held to this code by the runtime
// that runs it (the N4 plan's step 17). `vectors-in-electron.test.ts` starts
// Electron as Node on this file, which prints one line of JSON.

import { readFileSync } from 'node:fs'
import { instanceVectorProblems, vectorProblems, type InstanceVectors, type SignedBlockVectors } from '@aleph/identity'

const read = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../shared/fixtures/${name}.json`, import.meta.url), 'utf8'))

const signed = read('signed-block-vectors') as SignedBlockVectors
const instance = read('instance-vectors') as InstanceVectors
const groups = [signed.canonical, signed.blocks, signed.changes, signed.profiles, instance.tombstones, instance.claims, instance.releases]

process.stdout.write(
  `${JSON.stringify({
    electron: process.versions.electron,
    node: process.versions.node,
    cases: groups.reduce((count, group) => count + group.length, 0),
    problems: [...vectorProblems(signed), ...instanceVectorProblems(instance)],
  })}\n`,
)
