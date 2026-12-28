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
/*
 * The task box stands on the text's baseline at the height of a capital, so it is centred on the capitals at every size.
 * The page draws it in the text's colour: a reader can't change it, and a browser greys its own disabled box until a
 * tick barely shows. Borders draw the box and its tick, which print and forced colours keep.
 */
input {
  appearance: none;
  position: relative;
  display: inline-block;
  box-sizing: border-box;
  font: inherit;
  width: 1cap;
  height: 1cap;
  margin: 0;
  border: 0.1em solid CanvasText;
  border-radius: 0.15em;
  vertical-align: baseline;
}
input:checked::before {
  content: '';
  position: absolute;
  top: 5%;
  left: 31%;
  width: 24%;
  height: 58%;
  border: solid CanvasText;
  border-width: 0 0.11em 0.11em 0;
  transform: rotate(45deg);
}
footer {
  margin-top: 3rem;
  font-size: 0.875rem;
}
.open {
  display: inline-block;
  padding: 0.4rem 0.9rem;
  border: 1px solid currentcolor;
  border-radius: 0.4rem;
  text-decoration: none;
}
`
