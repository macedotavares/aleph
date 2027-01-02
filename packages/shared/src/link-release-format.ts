// The shape of a release that a node's link opens (`types/link-release.ts`), checked with no key.

import { publishedBlockProblems } from './published-format.js'
import { isObj } from './signed-shape.js'
import { timeOf } from './stamp.js'

/** What is wrong with `value` as a link's release; empty when its shape is one. Of its blocks, the first with a problem is named. */
export function linkReleaseProblems(value: unknown): string[] {
  if (!isObj(value)) return ['the release is not an object']
  const out: string[] = []
  if (value['v'] !== 1) out.push('v is not 1')
  if (!Number.isSafeInteger(value['number']) || Number(value['number']) < 1) out.push('number is not an integer from 1')
  if (timeOf(value['released_at']) === null) out.push('released_at is not a time such as 2027-01-02T10:15:00Z')
  return [...out, ...blocksProblems(value['blocks'])]
}

/** What is wrong with `blocks` as the blocks a link opens: the first with a problem is named. */
export function blocksProblems(blocks: unknown): string[] {
  if (!Array.isArray(blocks) || blocks.length === 0) return ['blocks is not a list of one block or more']
  for (const [i, block] of blocks.entries()) {
    const problems = publishedBlockProblems(block)
    if (problems.length > 0) return problems.map((problem) => `blocks[${i}]: ${problem}`)
  }
  return []
}
