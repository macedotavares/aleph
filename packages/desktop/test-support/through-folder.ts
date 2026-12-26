// The writer's one text as a load reads it from a folder. It is apart from
// `org-sync/test-support.ts`, whose imports reach Electron, so that a script
// run in plain Node can make the tests' computers (`devices.ts`,
// `scripts/phone-host-test.ts`).

import { joinFolder, splitText } from '@aleph/org'
import { hostTimeZone } from '@aleph/shared'

/**
 * `text` as a load reads it once it is a folder (EA12a): cut into the files
 * and joined again, Root's anchors in their files' order and Root made from
 * Home's creation; its months in `zone`.
 */
export function throughFolder(text: string, zone = hostTimeZone()): string {
  return joinFolder(splitText(text, zone)).text
}
