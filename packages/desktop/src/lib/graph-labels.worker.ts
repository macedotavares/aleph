// The graph's label placement off the window's thread (`graph-label-worker.ts`):
// sites packed five numbers each, as `packSites` lays them out.

import { labelZooms, type LabelSite } from './graph-labels.js'

interface Ask {
  seq: number
  sites: Float64Array
  floor: number
  targets: Uint8Array
}

self.onmessage = (event: MessageEvent<Ask>) => {
  const { seq, sites, floor, targets } = event.data
  const list: LabelSite[] = []
  for (let i = 0; i < sites.length; i += 5) {
    list.push({ x: sites[i]!, y: sites[i + 1]!, r: sites[i + 2]!, width: sites[i + 3]!, lines: sites[i + 4]! })
  }
  const zooms = labelZooms(list, floor, targets)
  ;(self as unknown as Worker).postMessage({ seq, zooms }, [zooms.buffer])
}
