// The camera framing the whole graph (backlog #2115): the fit of a box of
// the world to the part of the view that is free, and the glide of a view
// that is still Aleph's own fit to where a movement of the graph rests.
//
// The view's free part is a box of the world too, given by its two corners.
// A framing glides those two corners, as two nodes more, on the nodes' own
// spring (lib/graph-glide.ts) toward the fit of the layout's latest places.
// The corners and the nodes start, travel and land together, so the graph
// and the view make one movement; and since both cover the same share of
// their way on each frame, a node in the view at the start and at the end is
// in it all along. Pure, for tests.

import { glideFrame, newGlide, type Glide, type GlideFrame, type Places } from './graph-glide.js'
import type { GraphCamera } from './graph-scene.js'

/** What a fit leaves between the outermost nodes' centres and the edge of what is free, in screen pixels: a disc's and a label's room. */
export const FIT_PADDING = 80

/** The zoom a fit of the whole graph goes to at most: a few nodes keep some of the view round them. */
export const FIT_ZOOM_MOST = 2

/** A box, of the world or of the screen. */
export interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** The box of the places `of` names, the first `count` by default; endless the wrong way round for none. */
export function boundsOf({ x, y }: Places, count: number, of?: Iterable<number>): Box {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const take = (i: number) => {
    box.minX = Math.min(box.minX, Number(x[i]))
    box.minY = Math.min(box.minY, Number(y[i]))
    box.maxX = Math.max(box.maxX, Number(x[i]))
    box.maxY = Math.max(box.maxY, Number(y[i]))
  }
  if (of === undefined) for (let i = 0; i < count; i++) take(i)
  else for (const i of of) take(i)
  return box
}

/** The part of a view a fit fills, in screen pixels: what the insets leave free, less the padding. */
export function fitRoom(view: { w: number; h: number }, insets: { left: number; top: number; right: number; bottom: number }): Box {
  const x = (insets.left + view.w - insets.right) / 2
  const y = (insets.top + view.h - insets.bottom) / 2
  const halfW = Math.max(1, view.w - insets.left - insets.right) / 2 - FIT_PADDING
  const halfH = Math.max(1, view.h - insets.top - insets.bottom) / 2 - FIT_PADDING
  return { minX: x - halfW, minY: y - halfH, maxX: x + halfW, maxY: y + halfH }
}

/** The zoom at which `box`, of the world, fills the room one way and fits it the other. */
export function fitZoom(box: Box, room: Box): number {
  return Math.min((room.maxX - room.minX) / Math.max(1, box.maxX - box.minX), (room.maxY - room.minY) / Math.max(1, box.maxY - box.minY))
}

/** The camera at zoom `k` with `box`, of the world, in the middle of the room. */
export function centredOn(box: Box, room: Box, k: number): GraphCamera {
  return {
    k,
    x: (room.minX + room.maxX) / 2 - (k * (box.minX + box.maxX)) / 2,
    y: (room.minY + room.maxY) / 2 - (k * (box.minY + box.maxY)) / 2,
  }
}

/** The world's corners the room shows through `camera`, as two places. */
function cornersOf(camera: GraphCamera, room: Box): Places {
  return {
    x: Float64Array.of((room.minX - camera.x) / camera.k, (room.maxX - camera.x) / camera.k),
    y: Float64Array.of((room.minY - camera.y) / camera.k, (room.maxY - camera.y) / camera.k),
  }
}

/** A framing under way: the corners the view shows, and their glide. */
export interface Framing {
  corners: Places
  glide: Glide
}

/** A framing at rest on what `camera` shows. */
export function newFraming(camera: GraphCamera, room: Box): Framing {
  const corners = cornersOf(camera, room)
  return { corners, glide: newGlide(corners) }
}

/** The framing's end is what `camera` shows; its speed is kept. */
export function aimFraming(framing: Framing, camera: GraphCamera, room: Box): void {
  const to = cornersOf(camera, room)
  framing.glide.tx.set(to.x)
  framing.glide.ty.set(to.y)
}

/** One frame of a framing, at `now`, or its end at once (`jump`, reduced motion): the camera to draw with, and what the frame did. */
export function framingFrame(framing: Framing, now: number, room: Box, jump: boolean): { camera: GraphCamera; step: GlideFrame } {
  const { corners, glide } = framing
  if (jump) {
    corners.x.set(glide.tx)
    corners.y.set(glide.ty)
    glide.vx.fill(0)
    glide.vy.fill(0)
  }
  const step = glideFrame(glide, now, corners)
  const box = { minX: Number(corners.x[0]), minY: Number(corners.y[0]), maxX: Number(corners.x[1]), maxY: Number(corners.y[1]) }
  return { camera: centredOn(box, room, fitZoom(box, room)), step }
}
