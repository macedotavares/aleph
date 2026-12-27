# Open source

- [GitHub repository](https://github.com/macedotavares/aleph)
- [Report a bug or suggest an idea](https://github.com/macedotavares/aleph/issues)
- Licence: GPL-3.0-or-later for the app. The server for publishing (phase 3) is under AGPL-3.0-or-later.

## How to contribute

I'm looking for people to test Aleph, suggest ideas and write code.

**Test it.** Install Aleph from the [download page](https://alephweb.org/download) and use it on your real notes for a while. When something breaks or confuses you, [open an issue](https://github.com/macedotavares/aleph/issues) on GitHub. Say what you did, what you expected to happen and what happened, and include your system and Aleph's version.

**Suggest an idea.** Open an issue in the same place and describe what you'd like Aleph to do.

**Write code.** Fork the [repository](https://github.com/macedotavares/aleph), make your change on a branch and open a pull request. For anything large, open an issue first, so you and I can agree on how it should work before you write it. The [contributing guide](https://github.com/macedotavares/aleph/blob/main/CONTRIBUTING.md) covers building the app, running the tests and what a pull request should hold. Changes written with an AI assistant are welcome too.

You can also write to me at miguel at tavar dot es.

## Built on open source

Aleph stands on a lot of free and open-source work, and I'm grateful to the people who made it.

### Foundations

- [Electron](https://github.com/electron/electron) is the shell the desktop app runs in.
- [FFmpeg](https://ffmpeg.org), inside Electron, plays sound and video.
- [React](https://github.com/facebook/react) draws the interface.
- [SQLite](https://sqlite.org), through [better-sqlite3](https://github.com/WiseLibs/better-sqlite3), is the fast index behind search.
- [Org mode](https://orgmode.org) is the plain-text format every note is saved in. [uniorg](https://github.com/rasendubi/uniorg) and [unified](https://github.com/unifiedjs/unified) help me read Org files.
- [TypeScript](https://github.com/microsoft/TypeScript) is the language the app is written in.

### Sync and data

- [Loro](https://github.com/loro-dev/loro) merges the edits made on different computers.
- [Git](https://git-scm.com) keeps the earlier versions behind History. A copy comes inside Aleph, built with [dugite-native](https://github.com/desktop/dugite-native), and the Windows one is [Git for Windows](https://github.com/git-for-windows/git).
- [fractional-indexing](https://github.com/rocicorp/fractional-indexing) keeps nodes in order.
- [Zod](https://github.com/colinhacks/zod) checks what the server for publishing receives and sends.
- [electron-updater](https://github.com/electron-userland/electron-builder) delivers updates.

### Search by meaning

- [ONNX Runtime](https://github.com/microsoft/onnxruntime) runs the models behind search by meaning, on your computer.
- [tokenizers.js](https://github.com/huggingface/tokenizers.js) by Hugging Face splits text for those models.
- The models themselves: [multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small) by Microsoft (ONNX conversion by Xenova), [bekko-embedding](https://huggingface.co/hotchpotch/bekko-embedding-v1-a8m) by hotchpotch, and IBM's Granite embedding models ([97m](https://huggingface.co/onnx-community/granite-embedding-97m-multilingual-r2-ONNX) and [311m](https://huggingface.co/onnx-community/granite-embedding-311m-multilingual-r2-ONNX)).

### The graph and the map

- [cosmos.gl](https://github.com/cosmosgl/graph) draws the graph on the GPU, with [luma.gl](https://github.com/visgl/luma.gl) underneath.
- The [d3](https://d3js.org) modules [d3-force](https://github.com/d3/d3-force), [d3-drag](https://github.com/d3/d3-drag), [d3-selection](https://github.com/d3/d3-selection) and [d3-zoom](https://github.com/d3/d3-zoom) move and zoom it.
- [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) draws the map, helped by [geojson-vt](https://github.com/maplibre/geojson-vt), [vt-pbf](https://github.com/maplibre/vt-pbf), Mapbox's [vector-tile](https://github.com/mapbox/vector-tile-js) and [pbf](https://github.com/mapbox/pbf).

### The map's data

Map data © [OpenStreetMap](https://www.openstreetmap.org) contributors. Thank you to the volunteers who map the world.

- [OpenFreeMap](https://openfreemap.org) serves the map tiles and styles, free and with no key.
- [OpenMapTiles](https://openmaptiles.org) is the schema those tiles follow.
- [Nominatim](https://nominatim.org) names a place from its coordinates.
- [Photon](https://photon.komoot.io) by komoot searches the world's places.

### The interface

- [TanStack Virtual](https://github.com/TanStack/virtual) keeps very long outlines smooth.
- [Floating UI](https://github.com/floating-ui/floating-ui) places menus and popovers.
- [Motion](https://github.com/motiondivision/motion) animates the interface.
- [Frimousse](https://github.com/liveblocks/frimousse) is the emoji picker, with data from [Emojibase](https://github.com/milesj/emojibase).
- [highlight.js](https://github.com/highlightjs/highlight.js) colours code snippets.
- [Mozilla Readability](https://github.com/mozilla/readability) cleans up the web pages you clip.
- [PDF.js](https://github.com/mozilla/pdf.js) shows PDFs.
- [chrono](https://github.com/wanasit/chrono) understands dates you type in plain words.
- [docx](https://github.com/dolanmiu/docx) writes the Word export.
- [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) by Microsoft are the icons.
- [Geist and Geist Mono](https://github.com/vercel/geist-font) by Vercel and [Source Serif](https://github.com/adobe-fonts/source-serif) by Adobe are the typefaces, packaged by [Fontsource](https://github.com/fontsource/font-files).

### Building and testing

- [Vite](https://github.com/vitejs/vite), [electron-vite](https://github.com/alex8088/electron-vite), [electron-builder](https://github.com/electron-userland/electron-builder), [Electron Fuses](https://github.com/electron/fuses) and [Turborepo](https://github.com/vercel/turborepo) build and package the app.
- [Vitest](https://github.com/vitest-dev/vitest), [Playwright](https://github.com/microsoft/playwright), [Testing Library](https://github.com/testing-library/react-testing-library) and [jsdom](https://github.com/jsdom/jsdom) test it. [dugite](https://github.com/desktop/dugite), [JSZip](https://github.com/Stuk/jszip), [wabt.js](https://github.com/AssemblyScript/wabt.js) and [Automerge](https://github.com/automerge/automerge) help with tests and measurements. [Ajv](https://github.com/ajv-validator/ajv) and [parse5](https://github.com/inikulin/parse5) test the server for publishing, and [esbuild](https://github.com/evanw/esbuild) bundles it into one file.
- [ESLint](https://github.com/eslint/eslint), [typescript-eslint](https://github.com/typescript-eslint/typescript-eslint) and [Prettier](https://github.com/prettier/prettier) keep the code tidy. [knip](https://github.com/webpro-nl/knip), [dependency-cruiser](https://github.com/sverweij/dependency-cruiser), [jscpd](https://github.com/kucherenko/jscpd) and [Lefthook](https://github.com/evilmartians/lefthook) hold the code-health checks, and [tsx](https://github.com/privatenumber/tsx) runs the scripts.
- This website is built with [Astro](https://astro.build).
