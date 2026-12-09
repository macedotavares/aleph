// Aleph's version has one source (2026-11-14, docs/roadmap.md, Cross-roadmap
// conventions): the repo's root package.json, 0.phase.stage until 1.0. The
// desktop's package script and its build read it (scripts/aleph-version.mjs),
// and the phone's Version build phase reads the same file, so the Mac's and
// the phone's numbers match whatever the build.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../../../..')
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8')

describe("Aleph's version", () => {
  it('is 0.phase.stage in the root package.json', () => {
    expect((JSON.parse(read('package.json')) as { version: string }).version).toMatch(/^0\.[1-5]\.\d+$/)
  })

  it('reaches the desktop bundle through the package script', () => {
    expect((JSON.parse(read('packages/desktop/package.json')) as { scripts: { package: string } }).scripts.package).toContain(
      '$(node scripts/aleph-version.mjs --builder)',
    )
  })

  it('reaches the phone bundle through its Version phase, which reads the root package.json and runs after the Info.plist', () => {
    const project = read('packages/mobile/Aleph.xcodeproj/project.pbxproj')
    expect(project).toContain('/* Version */,')
    expect(project).toContain('ROOT=\\"$SRCROOT/../..\\"')
    expect(project).toContain('$ROOT/package.json')
    expect(project).toContain('"$(TARGET_BUILD_DIR)/$(INFOPLIST_PATH)",')
  })
})
