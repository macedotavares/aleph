import React, { useCallback, useEffect, useRef, useState } from 'react'
import { generateKeyBetween } from '@aleph/shared'
import { useChildren } from '../hooks/useChildren.js'
import { useBlock } from '../hooks/useBlock.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { HistoryProvider } from '../contexts/HistoryContext.js'
import { OutlineItem } from './OutlineItem.js'
import { BreadcrumbBar } from './BreadcrumbBar.js'
import { OutlinerProvider } from '../contexts/OutlinerContext.js'
import { hasLinks, renderLinksHTML } from '../lib/render-links.js'
import '../styles/outliner.css'

function HoistTitle({ blockId, onHoist }: { blockId: string; onHoist: (id: string, ancestors: string[]) => void }) {
  const { block } = useBlock(blockId)
  const divRef = useRef<HTMLDivElement>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const initialized = useRef(false)

  // Set initial content once block data is available.
  useEffect(() => {
    const el = divRef.current
    if (!el || !block || initialized.current) return
    initialized.current = true
    const content = block.content || ''
    if (hasLinks(content)) {
      el.dataset.rawContent = content
      el.innerHTML = renderLinksHTML(content)
    } else {
      el.textContent = content
    }
  }, [block])

  // Flush pending save on unmount.
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current) }, [])

  const handleInput = useCallback(() => {
    const el = divRef.current
    if (!el) return
    const text = el.textContent ?? ''
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      localDataService.updateBlock(blockId, text, null)
    }, 300)
  }, [blockId])

  const handleBlur = useCallback(() => {
    const el = divRef.current
    if (!el) return
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
      localDataService.updateBlock(blockId, el.textContent ?? '', null)
    }
  }, [blockId])

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    // Prevent newlines — this is a title, not a multi-line block.
    if (e.key === 'Enter') e.preventDefault()
  }, [])

  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest('.inline-link') as HTMLElement | null
    if (!target) return
    const linkId = target.dataset.linkId
    if (!linkId) return
    e.preventDefault()
    onHoist(linkId, [blockId])
  }, [blockId, onHoist])

  return (
    <div
      ref={divRef}
      className="hoist-title"
      contentEditable
      suppressContentEditableWarning
      onInput={handleInput}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onMouseDown={handleMouseDown}
    />
  )
}

interface OutlinerProps {
  rootId: string
}

interface OutlinerInnerProps {
  hoistedBlockId: string
  onHoist: (blockId: string, ancestorIds: string[]) => void
}

function OutlinerInner({ hoistedBlockId, onHoist }: OutlinerInnerProps) {
  const { items, loading } = useChildren(hoistedBlockId)
  const { bump } = useDataVersion()

  const handleCreateFirst = useCallback(async () => {
    await localDataService.createBlock('', null, hoistedBlockId, generateKeyBetween(null, null))
    bump()
  }, [hoistedBlockId, bump])

  if (loading && items.length === 0) return null

  if (items.length === 0) {
    return (
      <div onClick={handleCreateFirst} className="outliner-empty">
        Click to start writing…
      </div>
    )
  }

  return (
    <>
      {items.map((item, index) => (
        <OutlineItem
          key={item.block.id}
          item={item}
          parentBlockId={hoistedBlockId}
          grandparentBlockId={null}
          siblings={items}
          selfIndex={index}
          ancestorIds={[hoistedBlockId]}
          onHoist={onHoist}
        />
      ))}
    </>
  )
}

function OutlinerWithHoisting({ rootId }: OutlinerProps) {
  const [hoistedBlockId, setHoistedBlockId] = useState<string>(rootId)
  const [hoistStack, setHoistStack] = useState<string[]>([])

  const hoist = useCallback(
    (blockId: string, ancestorIds: string[]) => {
      // Don't hoist to the same block we're already viewing.
      if (blockId === hoistedBlockId) return
      // ancestorIds contains the full path from the current hoisted root down to
      // the clicked block's parent — push all of them onto the stack so breadcrumbs
      // show every intermediate level even when jumping directly to a deep block.
      setHoistStack((s) => [...s, ...ancestorIds])
      setHoistedBlockId(blockId)
    },
    [hoistedBlockId],
  )

  // Navigate back to an ancestor at a specific index in the stack.
  const navigateTo = useCallback((index: number) => {
    setHoistStack((s) => {
      const ancestor = s[index]
      if (ancestor === undefined) return s
      setHoistedBlockId(ancestor)
      return s.slice(0, index)
    })
  }, [])

  const containerRef = useRef<HTMLDivElement>(null)

  return (
    <OutlinerProvider containerRef={containerRef}>
      <div ref={containerRef} className="outliner">
        <BreadcrumbBar hoistStack={hoistStack} rootId={rootId} onNavigate={navigateTo} />
        {hoistedBlockId !== rootId && <HoistTitle blockId={hoistedBlockId} onHoist={hoist} />}
        <OutlinerInner
          hoistedBlockId={hoistedBlockId}
          onHoist={hoist}
        />
      </div>
    </OutlinerProvider>
  )
}

export function Outliner({ rootId }: OutlinerProps) {
  return (
    <HistoryProvider>
      <OutlinerWithHoisting rootId={rootId} />
    </HistoryProvider>
  )
}
