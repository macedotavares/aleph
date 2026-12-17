// A card's picture drawn small, on a thread of its own (`card-thumbs.ts`):
// the picture read whole, cut to a card's size and written as a WebP. A
// 12-megapixel photo holds this thread most of a tenth of a second and
// 48 MB, once; the copy decodes in a millisecond each time its card shows.

/**
 * The copy's least width and height, in pixels: a card is never 452 px wide
 * (two of 220 and their gap would share its line, `lib/card-lines.ts`), and
 * a screen may draw two pixels to one; its band is 16:9, so 960 wide
 * needs 540 tall and the copy's 640 more than covers it.
 */
const LEAST_WIDTH = 960
const LEAST_HEIGHT = 640

interface Ask {
  seq: number
  url: string
}

self.onmessage = (event: MessageEvent<Ask>) => {
  const { seq, url } = event.data
  void draw(url).then((bytes) => {
    self.postMessage({ seq, bytes }, { transfer: bytes === null ? [] : [bytes] })
  })
}

/** The picture at `url` at least 960 by 640 (never larger than it was), as a WebP's bytes; null when it can't be read. */
async function draw(url: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const whole = await createImageBitmap(await res.blob())
    const scale = Math.min(1, Math.max(LEAST_WIDTH / whole.width, LEAST_HEIGHT / whole.height))
    const width = Math.max(1, Math.round(whole.width * scale))
    const height = Math.max(1, Math.round(whole.height * scale))
    const small = await createImageBitmap(whole, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' })
    whole.close()
    const canvas = new OffscreenCanvas(width, height)
    const g = canvas.getContext('2d')
    if (g === null) return null
    g.drawImage(small, 0, 0)
    small.close()
    return await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.85 })).arrayBuffer()
  } catch {
    // why: a picture that can't be read or drawn gets no copy, and its card shows the picture itself.
    return null
  }
}
