import { useEffect, useRef, useState } from 'react'
import { NodeViewWrapper, NodeViewContent } from '@tiptap/react'
import { localDataService } from '../services/local-data-service.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function OutlineItemView({ node }: { node: any }) {
  const [collapsed, setCollapsed] = useState(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isFirstRender = useRef(true)

  const blockId = node.attrs.blockId as string
  const hasChildren = node.childCount > 1
  const textContent: string = node.firstChild?.textContent ?? ''

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    if (!blockId) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      localDataService.updateBlock(blockId, textContent, null)
    }, 300)
  }, [blockId, textContent])

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [])

  return (
    <NodeViewWrapper
      data-collapsed={collapsed ? 'true' : undefined}
      style={{ display: 'flex', alignItems: 'flex-start' }}
    >
      <span
        contentEditable={false}
        onMouseDown={
          hasChildren
            ? (e) => {
                e.preventDefault()
                e.stopPropagation()
                setCollapsed((c) => !c)
              }
            : undefined
        }
        style={{
          width: 20,
          flexShrink: 0,
          // Match height and top offset to the paragraph's first line so the icon
          // is visually centred with the text. paragraph has line-height:1.5 and
          // padding-top:2px, so first-line-centre = 2 + 1.5em/2 from the top.
          height: '1.5em',
          marginTop: '2px',
          alignSelf: 'flex-start',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: hasChildren ? 'pointer' : 'default',
          color: '#bbb',
          fontSize: hasChildren ? 9 : 5,
          userSelect: 'none',
        }}
      >
        {hasChildren ? (collapsed ? '▶' : '▼') : '●'}
      </span>
      <NodeViewContent className="outline-content" style={{ flex: 1 }} />
    </NodeViewWrapper>
  )
}
