import { useEffect, useState } from 'react'
import type { TrailRecord } from '@aleph/shared'
import { childrenTopic, useShowBlocks, useTopicVersions } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { TRAILS_TOPIC } from '../lib/land-changes.js'
import { useShownCheck } from '../lib/shown-check.js'

/**
 * The trails asking "connect `from` to `to`", the newest first (TQ3): the
 * answer page reads a result Kept when one holds its stops. Read again when
 * a trail's question is written, or one it shows changes (EA6), so Keep and
 * its undo show at once.
 */
export function useKeptTrails(from: string, to: string): TrailRecord[] {
  const topic = `kept-trails:${from}:${to}`
  const version = useTopicVersions([TRAILS_TOPIC, topic])
  const [read, setRead] = useState<{ key: string; trails: TrailRecord[] } | null>(null)
  useEffect(() => {
    let current = true
    localDataService.getKeptTrails(from, to).then(
      (next) => { if (current) setRead({ key: topic, trails: next }) },
      () => {},
    )
    return () => { current = false }
  }, [from, to, topic, version])
  const trails = read?.trails ?? NONE
  useShowBlocks(topic, trails.map((t) => t.id), trails.map((t) => t.id))
  useShownCheck(read?.key === topic ? `the trails kept from ${from} to ${to}` : null, () => localDataService.getKeptTrails(from, to), trails)
  return trails
}

/**
 * A trail's question and its path as its rows read (TQ3), or null for a
 * block that is no trail; read again when its rows or its question change.
 */
export function useTrail(trailId: string): TrailRecord | null {
  const version = useTopicVersions([childrenTopic(trailId), `search:${trailId}`, `block:${trailId}`])
  const [read, setRead] = useState<{ trailId: string; trail: TrailRecord | null } | null>(null)
  useEffect(() => {
    let current = true
    localDataService.getTrail(trailId).then(
      (next) => { if (current) setRead({ trailId, trail: next }) },
      () => {},
    )
    return () => { current = false }
  }, [trailId, version])
  const trail = read?.trail ?? null
  useShownCheck(read?.trailId === trailId ? `the trail ${trailId}` : null, () => localDataService.getTrail(trailId), trail)
  return trail
}

const NONE: TrailRecord[] = []
