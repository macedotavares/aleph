// The one stylesheet of the pages: the system's font, one column, the reader's light or dark
// setting and the browser's own list markers (the N3 plan's section 4.10).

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
