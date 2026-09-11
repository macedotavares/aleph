import { defineWorkspace } from 'vitest/config'

// Two environments live in this package: the React renderer (jsdom) and the
// Electron main process (node). They need different globals and different
// setup, so they are separate projects rather than one glob.
export default defineWorkspace([
  './vitest.config.ts',
  {
    test: {
      name: 'main',
      environment: 'node',
      include: ['electron/**/*.test.ts'],
    },
  },
])
