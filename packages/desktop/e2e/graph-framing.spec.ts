// The whole graph stays in the view (backlog #2115). The Graph fitted the
// camera to where the nodes stood as it opened, before the layout moved
// them, and never again, so a small graph came to rest with nodes past the
// window's edge, after its first layout and after a switch.
//
// While the view is Aleph's own fit, the camera now follows a movement of
// the whole graph to the fit of where it comes to rest, on the nodes' own
// spring (lib/graph-framing.ts). A view a person panned or zoomed stays.
//
// Each node's place on the screen is read once the layout rests: its whole
// disc has to stand between the sidebar and the window's right edge, under
// the top bar, and above the line of the node count.

import { expect, test, type Page } from '@playwright/test'
import { graphCamera, graphScene, waitForGraph, waitForSettled, type GraphSnapshot } from './graph.js'
import { gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const { drawer } = madeAt('[2026-12-27 Sun 09:00]')
const id = (n: number) => `fa100000-0000-4000-a000-${String(n).padStart(12, '0')}`
const TAGS = ['kite', 'lark', 'wren', 'swift']

/** `count` rows, most of them tagged and about half linked to a row before them. */
function orgOf(count: number): string {
  let rows = ''
  for (let i = 1; i <= count; i++) {
    const link = i > 1 && i % 2 === 0 ? ` [[id:${id(Math.ceil(i / 3))}][Feather ${Math.ceil(i / 3)}]]` : ''
    const tag = i % 4 === 0 ? '' : `  :${TAGS[i % TAGS.length] ?? ''}:`
    rows += `*** Feather ${i}${link}${tag}\n${drawer(id(i))}`
  }
  return `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${rows}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}${TAGS.map((t) => `*** ${t}\n`).join('')}`
}

interface Room {
  left: number
  top: number
  right: number
  bottom: number
}

/** The part of the canvas nothing of the window's covers, in the canvas's own pixels. */
function roomOf(page: Page): Promise<Room> {
  return page.evaluate(() => {
    const canvas = document.querySelector('.graph-canvas')
    const layout = document.querySelector('.app-layout')
    const stats = document.querySelector('.graph-stats')
    if (canvas === null || layout === null || stats === null) throw new Error('the graph is not built')
    const at = canvas.getBoundingClientRect()
    const sidebar = document.querySelector('.sidebar:not(.sidebar--hidden)')
    return {
      left: (sidebar?.getBoundingClientRect().right ?? at.left) - at.left,
      top: parseFloat(getComputedStyle(layout).getPropertyValue('--chrome-inset')),
      right: at.width,
      bottom: stats.getBoundingClientRect().top - at.top,
    }
  })
}

/** The shown nodes whose disc isn't whole inside the view, each with its place. */
function outside(scene: GraphSnapshot, room: Room): string[] {
  return scene.nodes
    .filter((n) => !n.hidden)
    .filter((n) => n.sx - n.sr < room.left || n.sx + n.sr > room.right || n.sy - n.sr < room.top || n.sy + n.sr > room.bottom)
    .map((n) => `${n.id} at ${n.sx.toFixed(0)}, ${n.sy.toFixed(0)}`)
}

async function expectAllInView(page: Page, when: string): Promise<void> {
  const scene = await waitForSettled(page)
  const room = await roomOf(page)
  const said = `${when}: zoom ${scene.camera.k.toFixed(3)}, the room ${JSON.stringify(room)}`
  expect(scene.nodes.filter((n) => !n.hidden).length, said).toBeGreaterThan(0)
  expect(outside(scene, room), said).toEqual([])
}

/** Show tags, flipped, and the movement it starts under way. */
async function flipShowTags(page: Page): Promise<void> {
  await page.locator('.graph-control-row', { hasText: 'Show tags' }).click()
  await expect.poll(async () => (await graphScene(page)).settling).toBe(true)
}

/** A point of the canvas no node is near, clear of the sidebar, the top bar and the card. */
async function emptySpot(page: Page): Promise<{ x: number; y: number }> {
  const scene = await graphScene(page)
  const room = await roomOf(page)
  for (let y = room.top + 60; y < room.bottom - 60; y += 20) {
    for (let x = room.left + 60; x < room.right - 420; x += 20) {
      if (scene.nodes.every((n) => Math.hypot(n.sx - x, n.sy - y) > n.sr + 40)) return { x, y }
    }
  }
  throw new Error('no empty point on the canvas')
}

async function pan(page: Page): Promise<void> {
  const from = await emptySpot(page)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 90, from.y + 40, { steps: 5 })
  await page.mouse.up()
}

async function zoomIn(page: Page): Promise<void> {
  const at = await emptySpot(page)
  await page.mouse.move(at.x, at.y)
  await page.mouse.wheel(0, -40)
  await page.mouse.wheel(0, -40)
}

async function openGraph(page: Page): Promise<void> {
  await gotoSection(page, 'Graph')
  await waitForGraph(page)
}

for (const count of [6, 30, 200]) {
  test(`a graph of ${count} rows rests with every node inside the view, at open and after Show tags is switched on, off and on`, async () => {
    const ws = await launchWith(orgOf(count))
    const { page } = ws
    try {
      await openGraph(page)
      await expectAllInView(page, 'at open')
      for (const to of ['on', 'off', 'on again']) {
        await flipShowTags(page)
        await expectAllInView(page, `Show tags ${to}`)
      }
    } finally {
      await ws.close()
    }
  })
}

test('under reduced motion the graph rests inside the view too', async () => {
  const ws = await launchWith(orgOf(30))
  const { page } = ws
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openGraph(page)
    await expectAllInView(page, 'at open')
    await flipShowTags(page)
    await expectAllInView(page, 'Show tags on')
  } finally {
    await ws.close()
  }
})

for (const [how, move] of [
  ['panned', pan],
  ['zoomed', zoomIn],
] as const) {
  test(`a view a person ${how} stays where they put it after a switch, until Zoom to fit`, async () => {
    const ws = await launchWith(orgOf(30))
    const { page } = ws
    try {
      await openGraph(page)
      await waitForSettled(page)
      const opened = await graphCamera(page)
      await move(page)
      const theirs = await graphCamera(page)
      expect(theirs).not.toEqual(opened)
      for (let flip = 0; flip < 2; flip++) {
        await flipShowTags(page)
        await waitForSettled(page)
        expect(await graphCamera(page)).toEqual(theirs)
      }
      // Zoom to fit gives the view back to Aleph.
      await page.getByRole('button', { name: 'Zoom to fit' }).click()
      await waitForSettled(page)
      await flipShowTags(page)
      await expectAllInView(page, 'after Zoom to fit and a switch')
    } finally {
      await ws.close()
    }
  })
}

for (const [how, move] of [
  ['pan', pan],
  ['zoom', zoomIn],
] as const) {
  test(`a ${how} while the graph moves lets go of the camera at once`, async () => {
    const ws = await launchWith(orgOf(30))
    const { page } = ws
    try {
      await openGraph(page)
      await waitForSettled(page)
      await flipShowTags(page)
      await move(page)
      const theirs = await graphCamera(page)
      expect((await graphScene(page)).settling, 'the graph still moves').toBe(true)
      await waitForSettled(page)
      expect(await graphCamera(page)).toEqual(theirs)
    } finally {
      await ws.close()
    }
  })
}

test('a node dragged while the graph moves stops the camera, and the next switch frames the graph again', async () => {
  const ws = await launchWith(orgOf(30))
  const { page } = ws
  try {
    await openGraph(page)
    await waitForSettled(page)
    await flipShowTags(page)
    // A node near the middle of the view, clear of the card and of the others.
    const scene = await graphScene(page)
    const room = await roomOf(page)
    const from = scene.nodes.find(
      (n) =>
        !n.hidden &&
        n.sx > room.left + 60 &&
        n.sx < room.right - 420 &&
        n.sy > room.top + 60 &&
        n.sy < room.bottom - 60 &&
        scene.nodes.every((o) => o === n || Math.hypot(o.sx - n.sx, o.sy - n.sy) > 30),
    )
    if (from === undefined) throw new Error('no node stands clear')
    await page.mouse.move(from.sx, from.sy)
    await page.mouse.down()
    await page.mouse.move(from.sx + 40, from.sy + 20, { steps: 4 })
    const held = await graphScene(page)
    await page.mouse.move(from.sx + 60, from.sy + 30, { steps: 4 })
    await page.mouse.up()
    expect(held.settling, 'the graph still moves').toBe(true)
    await waitForSettled(page)
    expect(await graphCamera(page)).toEqual(held.camera)
    await flipShowTags(page)
    await expectAllInView(page, 'after the drag and a switch')
  } finally {
    await ws.close()
  }
})

test('a search moves the view to what it finds, and a switch leaves it there', async () => {
  const ws = await launchWith(orgOf(30))
  const { page } = ws
  try {
    await openGraph(page)
    await waitForSettled(page)
    const opened = await graphCamera(page)
    await page.locator('.graph-search-input').fill('Feather 17')
    await expect.poll(async () => (await graphScene(page)).searching).toBe(true)
    const found = await graphCamera(page)
    expect(found).not.toEqual(opened)
    await flipShowTags(page)
    await waitForSettled(page)
    expect((await graphCamera(page)).k).toBeCloseTo(found.k, 6)
  } finally {
    await ws.close()
  }
})

interface Frame {
  k: number
  x: number
  y: number
  places: number[]
}

test('the camera moves with the nodes and stops with them', async () => {
  const ws = await launchWith(orgOf(30))
  const { page } = ws
  try {
    await openGraph(page)
    await waitForSettled(page)
    await page.evaluate(() => {
      type View = HTMLElement & { __graphNow?: () => { camera: { k: number; x: number; y: number }; nodes: Array<{ x: number; y: number }> } }
      const frames: Frame[] = []
      Reflect.set(window, '__framing', frames)
      const read = () => {
        const now = document.querySelector<View>('.graph-view')?.__graphNow?.()
        if (now !== undefined) frames.push({ ...now.camera, places: now.nodes.flatMap((n) => [n.x, n.y]) })
        requestAnimationFrame(read)
      }
      requestAnimationFrame(read)
    })
    await flipShowTags(page)
    await waitForSettled(page)
    const frames = await page.evaluate(() => Reflect.get(window, '__framing') as Frame[])
    const cameraMoves: number[] = []
    const nodeMoves: number[] = []
    frames.forEach((f, i) => {
      const was = frames[i - 1]
      if (was === undefined) return
      if (f.k !== was.k || f.x !== was.x || f.y !== was.y) cameraMoves.push(i)
      if (f.places.some((v, j) => v !== was.places[j])) nodeMoves.push(i)
    })
    const [firstCamera = 0, lastCamera = 0] = [cameraMoves[0], cameraMoves.at(-1)]
    const [firstNode = 0, lastNode = 0] = [nodeMoves[0], nodeMoves.at(-1)]
    const said = `the camera on frames ${firstCamera} to ${lastCamera} (${cameraMoves.length} moves), the nodes on ${firstNode} to ${lastNode}`
    // It glides: a frame at a time, none of them a jump to the end.
    expect(cameraMoves.length, said).toBeGreaterThan(20)
    expect(firstCamera, said).toBeGreaterThanOrEqual(firstNode)
    // The last hundredths of a pixel can take a few frames more than the nodes' own.
    expect(lastCamera, said).toBeLessThanOrEqual(lastNode + 8)
  } finally {
    await ws.close()
  }
})
