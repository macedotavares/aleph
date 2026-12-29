# Aleph

Aleph is a free, open-source outliner that keeps your notes as plain text files on your own computer. Its website, [alephweb.org](https://alephweb.org), shows [what it does](https://alephweb.org/features), [what changed in each release](https://alephweb.org/changelog) and [what comes next](https://alephweb.org/roadmap).

## Download

Aleph runs on Macs with Apple silicon, on Windows 10 and 11 (x64), and on Linux (x64 and arm64). Every release is on the [releases page](https://github.com/macedotavares/aleph/releases). Once installed, Aleph updates itself: when a new release has downloaded, a Restart to update button appears at the right end of the title bar.

**Mac.** Download [Aleph.dmg](https://github.com/macedotavares/aleph/releases/latest/download/Aleph.dmg), open it, and drag Aleph into Applications.

**Windows.** Download [Aleph-Setup.exe](https://github.com/macedotavares/aleph/releases/latest/download/Aleph-Setup.exe) and open it. The installer isn't signed, so the first time Windows shows "Windows protected your PC". Choose More info, then Run anyway. Aleph installs for your account alone, without asking for an administrator, and opens when it's done. Its updates install without that warning. Some PCs refuse every unsigned app, such as those with Smart App Control turned on in Windows 11 and many work PCs, and Aleph can't be installed on them yet.

**Linux.** Download the AppImage or the deb for your computer's processor from the releases page.

## Build it yourself

You need an Apple silicon Mac (or Linux, below), Node 22.23 or later, and pnpm 9.

```
git clone https://github.com/macedotavares/aleph.git
cd aleph
pnpm install
cd packages/desktop
pnpm package
```

The app lands in `packages/desktop/release/mac-arm64/Aleph.app`. It is unsigned, so macOS asks before it opens. Control-click the app, choose Open, then Open again. If macOS still refuses, open System Settings, go to Privacy & Security, and choose Open Anyway beside Aleph.

To work on the code with live reload, run `pnpm dev` in `packages/desktop`.

On Linux (x64 or arm64), build the AppImage and the deb instead:

```
cd packages/desktop
node scripts/fetch-model.mjs && pnpm exec tsx scripts/map-world.ts
node_modules/.bin/electron-vite build
node_modules/.bin/electron-builder --linux --config electron-builder.release.yml --publish never
```

They land in `packages/desktop/release/`.

## Your notes in Emacs

A workspace is a folder of Org files, and Emacs can read it without Aleph. [packages/emacs](packages/emacs/README.md) adds the sections, days, saved searches and references that Aleph shows around them.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you send a change. Report a security problem as [SECURITY.md](SECURITY.md) describes.

## Licence

Copyright (C) 2026 Miguel Tavares.

Aleph is free software under the GNU General Public License, version 3 or later: see [LICENSE](LICENSE). The two servers, `packages/api` (the instance) and `packages/relay` (which carries shared nodes), are under the GNU Affero General Public License, version 3 or later: see [packages/api/LICENSE](packages/api/LICENSE) and [packages/relay/LICENSE](packages/relay/LICENSE). Someone who runs a changed server offers its code to the people who use it.
