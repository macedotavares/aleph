import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// React-Testing-Library only auto-registers cleanup when `globals: true`
// is set in vitest. We don't, so register it explicitly here — without
// this, multiple render() calls across tests stack their roots in the
// shared <body>, breaking getByTestId / getByText.
afterEach(() => {
  cleanup()
})

// The `localStorage` this environment exposes is an empty object with no
// prototype: reading `getItem` off it yields undefined and calling it throws.
// Code that stores a preference is written to survive that — a private window
// behaves the same way — but a test cannot then tell "declined to persist"
// apart from "persisted nothing", so give it a real one to assert against.
if (typeof window !== 'undefined' && typeof window.localStorage?.getItem !== 'function') {
  const entries = new Map<string, string>()
  const memory: Storage = {
    get length() {
      return entries.size
    },
    key: index => [...entries.keys()][index] ?? null,
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => void entries.set(key, String(value)),
    removeItem: key => void entries.delete(key),
    clear: () => { entries.clear() },
  }
  Object.defineProperty(window, 'localStorage', { value: memory, configurable: true })
}

// jsdom lays nothing out, so nothing in it resizes: an observer that never
// calls back is what this environment would give one that watched.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe(): void { /* a stand-in observer: jsdom has no layout to watch */ }
    unobserve(): void { /* as observe */ }
    disconnect(): void { /* as observe */ }
  }
}
