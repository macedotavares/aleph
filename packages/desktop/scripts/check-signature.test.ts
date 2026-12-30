// When two builds are one app to the keychain (check-signature.ts). The teams
// and hashes are made up.

import { describe, expect, it } from 'vitest'

import { signatureRefusal, type Signature } from './check-signature'

const requirement = (id: string, team: string): string =>
  `identifier "${id}" and anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] /* exists */ and certificate leaf[field.1.2.840.113635.100.6.1.13] /* exists */ and certificate leaf[subject.OU] = ${team}`

const build = (cdhash: string, over: Partial<Signature> = {}): Signature => ({
  bundleId: 'com.aleph.desktop.dev',
  team: 'ZZ00ZZ00ZZ',
  requirement: requirement('com.aleph.desktop.dev', 'ZZ00ZZ00ZZ'),
  cdhash,
  ...over,
})

describe('signatureRefusal', () => {
  it('takes two builds whose requirement names the bundle and the team', () => {
    expect(signatureRefusal(build('aa'), build('bb'))).toBeNull()
  })

  it('takes a team codesign quotes', () => {
    const quoted = { team: '00ZZ00ZZ00', requirement: requirement('com.aleph.desktop.dev', '"00ZZ00ZZ00"') }
    expect(signatureRefusal(build('aa', quoted), build('bb', quoted))).toBeNull()
  })

  it('refuses an ad-hoc pair', () => {
    const adHoc = (hash: string): Signature => build(hash, { team: null, requirement: `cdhash H"${hash}"` })
    expect(signatureRefusal(adHoc('aa'), adHoc('bb'))).toContain('ad hoc')
  })

  it('refuses a requirement that names a hash, another bundle or another team', () => {
    expect(signatureRefusal(build('aa'), build('bb', { requirement: 'cdhash H"bb"' }))).toContain('hash')
    expect(signatureRefusal(build('aa'), build('bb', { requirement: requirement('com.aleph.desktop', 'ZZ00ZZ00ZZ') }))).toContain(
      "doesn't name com.aleph.desktop.dev",
    )
    expect(signatureRefusal(build('aa'), build('bb', { requirement: requirement('com.aleph.desktop.dev', 'YY11YY11YY') }))).toContain("doesn't name the team")
  })

  it('refuses two apps whose requirements differ', () => {
    const release = build('bb', { bundleId: 'com.aleph.desktop', requirement: requirement('com.aleph.desktop', 'ZZ00ZZ00ZZ') })
    expect(signatureRefusal(build('aa'), release)).toContain('differ')
  })

  it('refuses one build given twice, which proves nothing', () => {
    expect(signatureRefusal(build('aa'), build('aa'))).toContain('same build')
  })
})
