// The window's controls a window the app draws itself takes (the settings
// window, design-system D98 and D143): the look the system gives the main
// window, with close the one that acts.

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { WindowControls } from './WindowControls.js'
import { present } from '@aleph/shared'

describe('WindowControls', () => {
  it('draws the Mac’s lights, close first and the two that don’t apply after it', () => {
    const { container } = render(<WindowControls onClose={() => {}} closeLabel="Close settings" look="lights" />)
    const root = present(container.querySelector('.window-controls'))
    expect(root.getAttribute('data-look')).toBe('lights')
    const controls = [...root.children]
    expect(controls).toHaveLength(3)
    expect(present(controls[0]).matches('button.window-control--close')).toBe(true)
    expect(controls.slice(1).every((c) => c.tagName === 'SPAN' && c.getAttribute('aria-hidden') === 'true')).toBe(true)
  })

  it.each(['captions', 'rounds'] as const)('draws %s with minimize and zoom disabled first and close last', (look) => {
    const { container } = render(<WindowControls onClose={() => {}} closeLabel="Close settings" look={look} />)
    const root = present(container.querySelector('.window-controls'))
    expect(root.getAttribute('data-look')).toBe(look)
    const controls = [...root.children]
    expect(controls).toHaveLength(3)
    expect(controls.slice(0, 2).every((c) => c.tagName === 'SPAN' && c.getAttribute('aria-hidden') === 'true')).toBe(true)
    expect(present(controls[2]).matches('button.window-control--close')).toBe(true)
    // Each draws its symbol.
    expect(controls.every((c) => c.querySelector('svg.icon') !== null)).toBe(true)
  })

  it('closes from its close button, in every look', () => {
    for (const look of ['lights', 'captions', 'rounds'] as const) {
      const onClose = vi.fn()
      const { unmount } = render(<WindowControls onClose={onClose} closeLabel="Close settings" look={look} />)
      fireEvent.click(screen.getByRole('button', { name: 'Close settings' }))
      expect(onClose).toHaveBeenCalledTimes(1)
      unmount()
    }
  })
})
