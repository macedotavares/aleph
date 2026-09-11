import { defineConfig, externalizeDepsPlugin } from 'electron-vite'

// electron-vite drives three independent builds: main, preload, renderer.
// Output paths are electron-vite's defaults: out/main, out/preload, out/renderer.
// Entries are explicit because this project keeps process code under
// `electron/` rather than electron-vite's default `src/main` + `src/preload`
// (`src/` is the React renderer and stays that way).
//
// NOTE: this file is excluded from `tsconfig.node.json`. electron-vite 5.0.0
// imports Vite's `BuildEnvironmentOptions`, a Vite 6+ type that Vite 5.4 does
// not export, so every `build.*` option here types as unknown. The fix is the
// Vite 6/7 upgrade scheduled for A4, which also has to move Vitest. The build
// itself validates this config, so the gap is contained.
//
// A0 scaffold. The renderer currently points at a placeholder page; it is
// repointed at the real React app (`index.html` + `src/`) in stage A4, once
// the IPC bridge exists for it to call. See docs/plans/electron-port.md.
export default defineConfig({
  main: {
    // Node built-ins and runtime deps (better-sqlite3) must stay external —
    // a native module cannot be bundled.
    plugins: [externalizeDepsPlugin()],
    build: {
      lib: { entry: 'electron/main/index.ts' },
    },
  },

  preload: {
    plugins: [externalizeDepsPlugin()],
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
    root: 'electron/placeholder',
    build: {
      rollupOptions: { input: 'electron/placeholder/index.html' },
    },
  },
})
