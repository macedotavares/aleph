// What a release's draft holds beside the Mac's files (docs/plans/windows-releases.md):
// the names of the files each Windows and Linux build adds, and the version an
// update file names. Pure, so the runners' script (release-installer.ts) and the
// Mac's release (release.ts) agree on one list, and a unit test holds it.

/** The files one build adds to the draft: its installers and the update file the installed app reads. */
export function platformFiles(platform: 'win32' | 'linux', arch: 'x64' | 'arm64', version: string): string[] {
  if (platform === 'win32' && arch === 'x64') return ['Aleph-Setup.exe', 'Aleph-Setup.exe.blockmap', 'latest.yml']
  if (platform === 'linux' && arch === 'x64') return [`Aleph-${version}-x86_64.AppImage`, `Aleph-${version}-amd64.deb`, 'latest-linux.yml']
  if (platform === 'linux' && arch === 'arm64') return [`Aleph-${version}-arm64.AppImage`, `Aleph-${version}-arm64.deb`, 'latest-linux-arm64.yml']
  throw new Error(`no installers are built for ${platform} ${arch}`)
}

/** Every file the Windows and Linux builds add to a release's draft, the Windows sources' list included. */
export function installerNames(version: string): string[] {
  return [
    ...platformFiles('win32', 'x64', version),
    ...platformFiles('linux', 'x64', version),
    ...platformFiles('linux', 'arm64', version),
    'SOURCES-windows.md',
  ]
}

/** The version a `latest*.yml` names on its `version:` line, or null when it has none. */
export function updateFileVersion(text: string): string | null {
  const value = /^version:[ \t]*(.+?)[ \t]*$/m.exec(text)?.[1]
  return value === undefined ? null : value.replace(/^(['"])(.*)\1$/, '$2')
}
