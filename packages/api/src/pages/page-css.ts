// The one stylesheet of the pages: the system's font, one column, the reader's light or dark
// setting and the browser's own list markers (the N3 plan's section 4.10).
//
// A node's icon has no rule of its own, because as a glyph on its line's baseline it already
// stands on the text's capitals: Apple Color Emoji draws its picture's middle within 0.5 px of
// the system font's capitals at 16 to 32 px, in both schemes, and `e2e/publish.spec.ts` holds
// the title's from the pixels. A box centred on the title's line would stand 1.5 px above the
// capitals, since they sit below the middle of their line. An emoji whose art stops short of
// its square, as the books of 📚 do, draws its ink's middle half a pixel above its picture's,
// and no rule of the page can see that.

export const PAGE_CSS = `:root {
  color-scheme: light dark;
}
body {
  margin: 0;
  padding: 2rem 1rem;
  background: Canvas;
  color: CanvasText;
  font-family: system-ui, sans-serif;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
main {
  max-width: 42rem;
  margin: 0 auto;
}
h1 {
  font-size: 1.6rem;
  line-height: 1.25;
}
a {
  color: LinkText;
}
dt {
  font-weight: 600;
}
pre {
  overflow-x: auto;
  white-space: pre-wrap;
}
.note,
.tag {
  color: color-mix(in srgb, CanvasText 70%, Canvas);
  font-size: 0.875rem;
}
.note {
  margin: 0.125rem 0 0.25rem;
}
/* The task box stands on the text's baseline at the height of a capital, so it is centred on the capitals at every size. */
input {
  font: inherit;
  width: 1cap;
  height: 1cap;
  margin: 0;
  vertical-align: baseline;
}
footer {
  margin-top: 3rem;
  font-size: 0.875rem;
}
`
