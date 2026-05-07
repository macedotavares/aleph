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
