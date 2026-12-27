import { describe, expect, it } from 'vitest'
import { present } from '@aleph/shared'
import { aimFraming, boundsOf, centredOn, FIT_PADDING, FIT_ZOOM_MOST, fitRoom, fitZoom, framingFrame, newFraming, type Box } from './graph-framing.js'
import { glideFrame, newGlide } from './graph-glide.js'
import type { GraphCamera } from './graph-scene.js'

const VIEW = { w: 1200, h: 780 }
const INSETS = { left: 220, top: 60, right: 0, bottom: 24 }
const ROOM = fitRoom(VIEW, INSETS)

const onScreen = (camera: GraphCamera, x: number, y: number) => ({ x: x * camera.k + camera.x, y: y * camera.k + camera.y })
const inRoom = (p: { x: number; y: number }, slack = 1e-6) =>
  p.x >= ROOM.minX - slack && p.x <= ROOM.maxX + slack && p.y >= ROOM.minY - slack && p.y <= ROOM.maxY + slack
const fitOf = (box: Box) => centredOn(box, ROOM, Math.min(FIT_ZOOM_MOST, fitZoom(box, ROOM)))

describe('the fit', () => {
  it('fills what the insets leave free, less the padding on each side', () => {
    expect(ROOM).toEqual({ minX: 220 + FIT_PADDING, minY: 60 + FIT_PADDING, maxX: 1200 - FIT_PADDING, maxY: 780 - 24 - FIT_PADDING })
  })

  it('takes the box of every place, or of the ones named', () => {
    const places = { x: Float64Array.of(3, -4, 100), y: Float64Array.of(8, 2, -50) }
    expect(boundsOf(places, 3)).toEqual({ minX: -4, minY: -50, maxX: 100, maxY: 8 })
    expect(boundsOf(places, 3, [0, 1])).toEqual({ minX: -4, minY: 2, maxX: 3, maxY: 8 })
  })

  it('puts the box in the middle of the room, touching it on its tighter side', () => {
    const box = { minX: -1000, minY: -200, maxX: 600, maxY: 300 }
    const camera = fitOf(box)
    const [a, b] = [onScreen(camera, box.minX, box.minY), onScreen(camera, box.maxX, box.maxY)]
    expect(a.x).toBeCloseTo(ROOM.minX)
    expect(b.x).toBeCloseTo(ROOM.maxX)
    expect((a.y + b.y) / 2).toBeCloseTo((ROOM.minY + ROOM.maxY) / 2)
    expect(inRoom(a) && inRoom(b)).toBe(true)
  })
})

describe('a framing', () => {
  const START = { x: Float64Array.of(-150, 120, 40, 0), y: Float64Array.of(-90, 60, 140, 0) }
  const REST = { x: Float64Array.of(-700, 420, 90, -30), y: Float64Array.of(-310, 505, 760, 10) }

  it('starts on what the camera shows and draws it unmoved until it is aimed', () => {
    const camera = { k: 1.37, x: 512, y: 333 }
    const { camera: drawn } = framingFrame(newFraming(camera, ROOM), 1000, ROOM, false)
    expect(drawn.k).toBeCloseTo(camera.k, 10)
    expect(drawn.x).toBeCloseTo(camera.x, 8)
    expect(drawn.y).toBeCloseTo(camera.y, 8)
  })

  it('keeps every node in the room on every frame, and lands on the fit when the nodes land', () => {
    const nodes = { x: START.x.slice(), y: START.y.slice() }
    const glide = newGlide(nodes)
    const framing = newFraming(fitOf(boundsOf(nodes, 4)), ROOM)
    glide.tx.set(REST.x)
    glide.ty.set(REST.y)
    const fit = fitOf(boundsOf(REST, 4))
    aimFraming(framing, fit, ROOM)
    const frames = Array.from({ length: 150 }, (_, f) => {
      const nodeStep = glideFrame(glide, (f + 1) * 16, nodes)
      const { camera, step } = framingFrame(framing, (f + 1) * 16, ROOM, false)
      const out = [0, 1, 2, 3].filter((i) => !inRoom(onScreen(camera, Number(nodes.x[i]), Number(nodes.y[i])), 0.1))
      return { nodeStep, step, camera, out }
    })
    expect(frames.flatMap(({ out }, f) => out.map((i) => `node ${i}, frame ${f}`))).toEqual([])
    const nodesLanded = frames.findIndex((f) => f.nodeStep === 'landed')
    const viewLanded = frames.findIndex((f) => f.step === 'landed')
    expect(nodesLanded).toBeGreaterThan(20)
    expect(viewLanded).toBeGreaterThan(20)
    expect(Math.abs(viewLanded - nodesLanded)).toBeLessThanOrEqual(8)
    const { camera } = present(frames[viewLanded])
    expect(camera.k).toBeCloseTo(fit.k, 8)
    expect(camera.x).toBeCloseTo(fit.x, 6)
    expect(camera.y).toBeCloseTo(fit.y, 6)
  })

  it('is on the fit in one frame when it jumps', () => {
    const framing = newFraming({ k: 1, x: 0, y: 0 }, ROOM)
    const fit = fitOf(boundsOf(REST, 4))
    aimFraming(framing, fit, ROOM)
    const { camera, step } = framingFrame(framing, 1000, ROOM, true)
    expect(step).toBe('rest')
    expect(camera.k).toBeCloseTo(fit.k, 10)
    expect(camera.x).toBeCloseTo(fit.x, 8)
  })
})
