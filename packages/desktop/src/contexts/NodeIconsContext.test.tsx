// A node's icon read by id (macedotavares/aleph-backlog#1868): a name renders
// again when its own node's icon changes, and for no other node's.

import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { publishNodeIcons, publishTagIcons, useNameId, useNodeIcon } from './NodeIconsContext.js'
import { forgetLinkTags, noteLinkTags } from '../lib/link-tags.js'
import { nodeIconMark } from '../components/NodeIcon.js'

const renders = new Map<string, number>()

function Name({ id }: { id: string }) {
  renders.set(id, (renders.get(id) ?? 0) + 1)
  return <span data-testid={id}>{nodeIconMark(useNodeIcon(id))}</span>
}

afterEach(() => {
  cleanup()
  renders.clear()
  act(() => {
    publishNodeIcons(new Map())
  })
})

describe('useNodeIcon', () => {
  it('draws a node its icon, and nothing for a node with none', () => {
    act(() => {
      publishNodeIcons(new Map([['a', '🌱']]))
    })
    render(
      <>
        <Name id="a" />
        <Name id="b" />
      </>,
    )
    expect(screen.getByTestId('a').querySelector('.node-icon')?.textContent).toBe('🌱')
    expect(screen.getByTestId('b').querySelector('.node-icon')).toBeNull()
  })

  it('renders again the name whose icon changed, and no other', () => {
    act(() => {
      publishNodeIcons(new Map([['a', '🌱']]))
    })
    render(
      <>
        <Name id="a" />
        <Name id="b" />
      </>,
    )
    expect(renders.get('a')).toBe(1)
    expect(renders.get('b')).toBe(1)
    act(() => {
      publishNodeIcons(new Map([['a', '🌻']]))
    })
    expect(screen.getByTestId('a').textContent).toBe('🌻')
    expect(renders.get('a')).toBe(2)
    expect(renders.get('b')).toBe(1)
  })

  it('keeps the same map, and renders nothing again, when a fetch brings the same icons', () => {
    let held: ReadonlyMap<string, string> = new Map()
    act(() => {
      held = publishNodeIcons(new Map([['a', '🌱']]))
    })
    render(<Name id="a" />)
    let again: ReadonlyMap<string, string> = new Map()
    act(() => {
      again = publishNodeIcons(new Map([['a', '🌱']]))
    })
    expect(again).toBe(held)
    expect(renders.get('a')).toBe(1)
  })
})

describe('an icon from a node’s tags (docs/plans/tag-icons.md)', () => {
  function Tagged({ id, tags }: { id: string; tags?: string[] }) {
    return (
      <span data-testid={id} data-name-id={useNameId(id)}>
        {useNodeIcon(id, tags) ?? 'none'}
      </span>
    )
  }
  const text = (id: string) => screen.getByTestId(id).textContent
  const tagIcons = (icons: Array<[string, string]>) => {
    act(() => {
      publishTagIcons(new Map(icons), new Set(['the-tag']))
    })
  }
  afterEach(() => {
    act(() => {
      forgetLinkTags(new Set())
    })
    tagIcons([])
  })

  it('stands in for a node with none of its own, and changes with the tag', () => {
    act(() => {
      publishNodeIcons(new Map([['own', '🧭']]))
    })
    render(
      <>
        <Tagged id="own" tags={['garden']} />
        <Tagged id="plain" tags={['garden']} />
        <Tagged id="other" tags={['archive']} />
        <Tagged id="the-tag" tags={['garden']} />
      </>,
    )
    expect(['own', 'plain', 'other', 'the-tag'].map(text)).toEqual(['🧭', 'none', 'none', 'none'])
    tagIcons([['garden', '🌱']])
    // A tag shows none itself, whatever it is tagged with.
    expect(['own', 'plain', 'other', 'the-tag'].map(text)).toEqual(['🧭', '🌱', 'none', 'none'])
    act(() => {
      publishNodeIcons(new Map())
    })
    expect(text('own')).toBe('🌱')
    tagIcons([])
    expect(text('plain')).toBe('none')
  })

  it('a name with no tags at hand asks for them only while a tag has an icon, and draws it once they are read', () => {
    render(<Tagged id="crumb" />)
    expect(screen.getByTestId('crumb').dataset['nameId']).toBeUndefined()
    tagIcons([['garden', '🌱']])
    expect(screen.getByTestId('crumb').dataset['nameId']).toBe('crumb')
    expect(text('crumb')).toBe('none')
    act(() => {
      noteLinkTags({ crumb: ['garden'] })
    })
    expect(text('crumb')).toBe('🌱')
  })
})
