// The graph's label placement off the window's thread (`graph-label-worker.ts`):
// sites packed five numbers each, as `labelPlacementAway` lays them out, and
// the labels the placement has yet to read (`labelNeeds`).

import { labelNeeds, labelZooms, type LabelSite } from './graph-labels.js'

interface Ask {
  seq: number
  sites: Float64Array
  floor: number
  targets: Uint8Array
  known: Uint8Array
  zoom: number
}

self.onmessage = (event: MessageEvent<Ask>) => {
  const { seq, sites, floor, targets, known, zoom } = event.data
  const list: LabelSite[] = []
  for (let i = 0; i < sites.length; i += 5) {
    list.push({ x: Number(sites[i]), y: Number(sites[i + 1]), r: Number(sites[i + 2]), width: Number(sites[i + 3]), lines: Number(sites[i + 4]) })
  }
  const zooms = labelZooms(list, floor, targets)
  const needs = Int32Array.from(labelNeeds(list, known, floor, targets, zoom))
  ;(self as unknown as Worker).postMessage({ seq, zooms, needs }, [zooms.buffer, needs.buffer])
}
