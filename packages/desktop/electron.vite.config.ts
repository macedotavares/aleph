import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// electron-vite drives three independent builds: main, preload, renderer.
// Output paths are electron-vite's defaults: out/main, out/preload, out/renderer.
// Entries are explicit because this project keeps process code under
// `electron/` rather than electron-vite's default `src/main` + `src/preload`
// (`src/` is the React renderer and stays that way).
//
// NOTE: this file is excluded from `tsconfig.node.json`. electron-vite 5.0.0
// imports Vite's `BuildEnvironmentOptions`, a Vite 6+ type that Vite 5.4 does
// not export, so every `build.*` option here types as unknown. The fix is the
// Vite 6/7 upgrade scheduled for A4/A5, which also has to move Vitest. The
// build itself validates this config, so the gap is contained.
export default defineConfig({
  main: {
    // Node built-ins and real runtime deps (better-sqlite3) stay external —
    // a native module cannot be bundled. The workspace packages must NOT be:
    // they ship TypeScript source with no build step, so externalizing them
    // makes Electron try to import `packages/org/src/parse.js` at runtime and
    // fail to load the app entirely.
    plugins: [externalizeDepsPlugin({ exclude: ['@aleph/org', '@aleph/shared', '@aleph/embeddings'] })],
    build: {
      // The semantic index's worker is a second entry: a utility process
      // runs it (docs/plans/s2-semantic-index.md).
      lib: { entry: { index: 'electron/main/index.ts', 'semantic-worker': 'electron/main/semantic/worker.ts' } },
    },
  },

  preload: {
    plugins: [externalizeDepsPlugin({ exclude: ['@aleph/org', '@aleph/shared'] })],
    build: {
      lib: {
        entry: 'electron/preload/index.ts',
        // The window runs with `sandbox: true`, and a sandboxed preload must
        // be CommonJS — Electron cannot load an ESM preload in a sandbox.
        // The `.cjs` extension is required because this package is
        // `type: module`; main/index.ts references this exact filename.
        formats: ['cjs'],
        fileName: () => 'index.cjs',
      },
    },
  },

  renderer: {
    // The real React app. `src/` is unchanged from the Tauri build apart from
    // `lib/ipc.ts` and two service files — the whole point of the port's
    // frozen-UI rule.
    root: '.',
    plugins: [react()],
    build: {
      rollupOptions: { input: 'index.html' },
      // Chromium 152 ships with Electron 44, so the old `chrome105` target
      // (chosen for the system WebView) no longer applies.
      target: 'chrome134',
    },
  },
})
