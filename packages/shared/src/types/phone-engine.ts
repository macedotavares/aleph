// What the phone's app and the engine it runs say to each other (M6,
// docs/plans/m6-phone-peer.md): the Mac's engine inside JavaScriptCore,
// asked by Swift with `alephEngine.call(name, json)`, which answers JSON.
// The Swift twins of these are held to `fixtures/phone-engine.json`.

import type { GraphSnapshot, SnapshotNode } from './snapshot.js'

/** The version of this contract, which a change a reader must know of raises. */
export const PHONE_ENGINE_VERSION = 1

/** The calls the engine answers, by name. */
export type PhoneCall = 'open' | 'state' | 'step' | 'folderChanged' | 'frame' | 'page' | 'nodes' | 'search' | 'newId' | 'capture' | 'close'

/** `open`'s argument: where the workspace and the phone's own data are, and who the phone is. */
export interface PhoneOpen {
  /** The workspace folder's path. */
  folder: string
  /** The folder for the phone's index and document. */
  data: string
  /** The phone's time zone, by its IANA name. */
  zone: string
  /** The device's id, null before the phone has one, and the name the other devices list it by. */
  device: { id: string | null; name: string }
}

/**
 * Where the session stands: the folder holds no base, its base has not all
 * arrived, the first read runs, the pages can be asked for, or it failed.
 */
export type PhonePhase = 'no-base' | 'waiting' | 'reading' | 'ready' | 'failed'

export interface PhoneState {
  version: typeof PHONE_ENGINE_VERSION
  phase: PhonePhase
  /** The nodes the phone's index holds. */
  blocks: number
  /** When the phone last heard from another device, in ms; null for never. */
  heardAt: number | null
  /** While `waiting`: how many of the base's files are here. */
  waiting?: { here: number; of: number }
  /** While `reading`: how many of the records are in the index. */
  reading?: { done: number; of: number }
  /** While `failed`: the reason. */
  failure?: string
  /** A `step` has more to do. */
  more: boolean
}

/** `step`'s answer. */
export interface PhoneStep {
  state: PhoneState
  /** The ids of the nodes the step changed. */
  changed: string[]
  /** Every open page should ask again. */
  whole: boolean
}

/** `frame`'s answer: the workspace-wide tables. */
export type PhoneFrame = Pick<GraphSnapshot, 'roots' | 'days' | 'tags' | 'fields' | 'calendarTags'>

/** `page`'s argument: the page's node, and the rows the person has opened on it. */
export interface PhonePageAsk {
  id: string
  open: string[]
}

/**
 * `page`'s answer, a snapshot of the page's neighbourhood: `GraphSnapshot`
 * under the name it keeps once the whole snapshot is retired (M6e).
 * `orgSha256` and `resultsSha256` are empty, and `writtenAt` is when the
 * phone last heard from another device.
 */
export type PageSnapshot = GraphSnapshot

/** `nodes`'s argument, answered by each node by its id (a long list's next run). */
export interface PhoneNodesAsk {
  ids: string[]
}

/** `search`'s argument. */
export interface PhoneSearchAsk {
  text: string
  limit: number
}

export interface PhoneSearchHit {
  id: string
  /** Its ancestors' ids. */
  path: string[]
  /** The matched ranges of its title, in UTF-16 units. */
  marks: Array<[start: number, length: number]>
  /** The matched ranges of its note. */
  noteMarks?: Array<[start: number, length: number]>
}

/** `search`'s answer: the hits in order, and the node of each hit and of each ancestor on a path. */
export interface PhoneSearchFound {
  hits: PhoneSearchHit[]
  nodes: Record<string, SnapshotNode>
}

/** `capture`'s answer: the node it filed, and the ids it changed. */
export interface PhoneCaptured {
  id: string
  changed: string[]
}
