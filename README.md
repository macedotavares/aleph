# Aleph

## Setup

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

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you send a change. Report a security problem as [SECURITY.md](SECURITY.md) describes.

## Licence

Copyright (C) 2026 Miguel Tavares.

Aleph is free software under the GNU General Public License, version 3 or later: see [LICENSE](LICENSE). `packages/api`, the instance server, is under the GNU Affero General Public License, version 3 or later: see [packages/api/LICENSE](packages/api/LICENSE). Someone who runs a changed server offers its code to the people who use it.
