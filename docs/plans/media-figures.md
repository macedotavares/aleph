# MD1–MD3 — Figures for PDFs, audio and video; PDF annotation; web embeds

From `TASKS.md`, Outliner: "Figures for PDFs, audio and video" (filed
2026-10-07), "Annotate a PDF" (filed 2026-10-08) and "Web embeds" (filed
2026-10-07), with your answers of 2026-10-08. Three stages, in order: the
figure brings pdf.js in, annotation is the step on top, and web embeds are
apart.

**Status: MD1 and MD3 planned and shipped 2026-10-09, overnight; MD2 waits on two choices** (As built, below).

## Your answers

- MD1: a PDF's figure is its first page, and a click opens Chromium's
  viewer in place, Escape closes; audio and video play with native
  controls; the open-or-closed rules are an image's (2026-10-08).
- MD2: a passage selected in an open PDF becomes a quote block, linked to
  its place in the PDF; a click on the block opens the PDF there. Each
  clipping is a quote block under the row that holds the PDF, in page
  order, as org-noter keeps them (2026-10-08).
- MD3: a link to a video, a post or a page shows under its row as a player
  or a preview card; asked once per site ("Show previews from
  youtube.com?"), the answer kept in Settings; nothing is fetched before a
  yes (2026-10-08).

## MD1 — the figures

- **Which files**: PDF; audio (mp3, m4a, wav, ogg, oga, flac, aac, opus);
  video (mp4, m4v, webm, mov, ogv). Any other file stays a chip that opens
  in the OS.
- **One figure** (rule §10): the image's, with its frame, hover menu (Show
  in Finder, Delete) and resize thumb; its media is the file's kind.
- **A PDF** shows its first page, drawn with pdf.js (Mozilla, Apache-2.0)
  at the figure's width, on paper white in either theme. A click opens the
  whole PDF in Chromium's viewer, in the lightbox's place; Escape, its close
  button or a click beside it closes.
- **Audio and video** play with the platform's controls, which take their
  own clicks: nothing enlarges.
- **Open or closed**: an image's rules. Since the review of 2026-10-09
  (`attachments.md`): a figure starts closed, opens as its file lands,
  and each placement remembers what you set. Before: a sole link's figure
  was open, one amid text opened on its chip, per mount.
- **Sizes**: until resized, a PDF is 420px wide, audio 360px, video 480px;
  the resize thumb and the saved width are the image's.

## MD2

Waits on two choices, under its entry in `TASKS.md` (2026-10-09): the
viewer (a selection in Chromium's can't be read by the app) and the
quote's form in the file.

## MD3 — web embeds

- **Which links**: a row whose whole text is one web link, as a sole
  file link's figure. A link amid text stays a link.
- **A player** for YouTube (watch, youtu.be, shorts) and Vimeo, in a 16:9
  frame, YouTube's privacy-enhanced address; **a card** for any other
  page, a bookmark: title, two lines of description, the site, the image
  on the right; a click opens the page.
- **Asked once per site**, by host without `www.`: "Show previews from
  youtube.com?" under the row, Show or Don't show. Kept in app data
  (`previewSites`); Settings › Previews lists them, to change or forget.
- **Nothing fetched before a yes**: the main process checks the answer
  before it reads anything, reads a card's page and image itself (6 s, 1
  MB, 2 MB) and hands the image over as a data URL; a player's frame loads
  only once shown.
- **The file** keeps the link alone.

## As built (2026-10-09)

- `figureKindOf` and `hasFigure` in `@aleph/shared`; every place that
  asked `isImageFileName` to open a figure asks `hasFigure`.
- `AttachmentFigure` (the image's figure, renamed) draws the kind's media;
  `lib/pdf.ts` loads a PDF once, reads its first page's shape before the
  figure opens (so the grow measures its height), and draws it at the
  screen's pixel ratio. A video's size is read before it opens.
- `AttachmentLightbox` opens a PDF in an iframe, Chromium's viewer
  (`plugins: true` on the window).
- The asset protocol: fetch and CORS privileges and an allow-any-origin
  header (pdf.js reads the bytes by fetch from the renderer's origin), and
  the request's headers passed on, for Range.
- The CSP allows `aleph-asset:` for media, frames and fetch, and workers
  from the app.
- pdf.js is a dev dependency: the renderer's bundle carries it, and the
  app's node_modules don't (as a dependency it packed its optional native
  canvas, 27 MB). Its licence is in `packages/desktop/licenses/`.
- Tests: `e2e/media-figures.spec.ts` (a generated PDF and WAV; the page's
  text inked on the canvas; the viewer opened and closed).

### MD3, as built (2026-10-09)

- `previewSiteOf`, `playerUrlOf` and `LinkPreview` in `@aleph/shared`.
- `electron/main/link-preview.ts`: the fetch, gated on the answer,
  cached for the session; `previewSites` in `app-preferences.json`; the
  channels in `ipc/index.ts` and the preload.
- YouTube's player refuses a frame whose page sends no referrer, and a
  page loaded from a file sends none: its requests carry
  `https://aleph.local/` (`session.webRequest`). The CSP frames only the
  two players.
- Renderer: `WebEmbed` under the row (the row's under-text slot, with the
  figures), `lib/preview-sites.ts` (the answers, shared by every row and
  Settings), `PreviewsSection`, Fluent's `globe` in the Settings rail.
- Tests: `link-preview.test.ts` (shared), `e2e/web-embeds.spec.ts` (a local
  server stands in for the web, and counts that nothing is read before
  Show). The player was checked by hand against YouTube.
