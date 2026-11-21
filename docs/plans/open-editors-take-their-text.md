# Open editors take their text (backlog 01a1fc77-171a)

Planned 2026-11-21 by the autopilot's planner (opus, high). It waits for your go-ahead before any code: it changes how every editor takes text it didn't type, and adds a sentence to CLAUDE.md.

## What the reading and the probe found

I built HEAD (abe13e55) into the scratchpad and ran a scratch probe against it. I also read every main-process write of `blocks.content`.

**The six paths in the filing note:**

| Path | Stale today? | How it was checked |
|---|---|---|
| A rename's labels (`labels.ts`) | No. `useAutoRenamePills` relabels the pills in open editors and writes the row again. | Probe P3: side holder showed "see Nina Q here", and typing kept `[[id:…][Nina Q]]`. |
| A Date value (`date-values.ts`) | No. No text editor shows a Date value. Its cell is the date picker, drawn from the value. | Reading (`PropertyValueOutlineItem`, `contentCell`). |
| A repeating task (`task-repeat.ts`) | No. Its values draw as date chips, and the note's `BlockNote` follows its prop when it isn't focused. | Probe P4: the ad-hoc `:When:` stamp showed "Friday, 2 October", then "Friday, 9 October". |
| A tag's task fields (`tag-tasks.ts`) | No. It writes Boolean values (a checkbox) and option values (a rebind). The cell remounts by its key `${v.id}:${v.refBlockId}`. | Reading. |
| Template copies following their source (`blocks.ts` ~1877, `template-broadcast.ts` 238) | **Yes.** | Probe P2: the file read `**** Goals now` and `***** Goals now`, and the copy open in the page still read "Goals". |
| Field values a tag's replace rebinds (`tag-replace.ts`) | No. `rebindPropertyValueRef` changes `refBlockId`, so the cell remounts. | Reading. |

**Gaps the list misses:**

1. **The same row in two editors in one window** (the page and the side pane). This is the widest gap, and it loses typing. Probe P1: typing "!" in the side pane gave `alpha!` in the file. The page's editor still read "alpha". Typing "?" there wrote `**** alpha?`, and the "!" was gone. This is the "Embed edit propagation" critical path.
2. **A page's title (`HoistTitle` in `Outliner.tsx`) takes no outside text at all.** It seeds once (`initialized`). The existing repaint selects `.block-editor-input` only, and the title is `.hoist-title`. Found by reading; step 2 shows it.
3. **`setBlockDomContent` (`history-store.ts` 1294) writes to the first editor of a block only** (`querySelector`). Undo, redo, `renameAsset` and the night's three fixes reach one editor when the row is open twice.
4. **"Link" on an unlinked mention** (`recorded-data-service.ts` 482) rebases the typing run but leaves the open editor's text alone.
5. **The W1 repaint writes a tag row's stored (Org) name** where the row shows its display name.
6. **`useAutoRenamePills.persistContainingContent` writes an editor's whole text back.** When that editor is stale, it writes the stale text.

**Why an editor keeps its text:** `useBlockEditor` seeds the editable once ("content is then owned by the DOM"). It changes the text only for:
- its own typing
- history's `setBlockDomContent`
- a gesture's `mirrorBlockTexts`
- `RELOADED_TEXT_EVENT`, sent to the focused editor alone, for a reload or another device's write

`repaintEditorsFromIndex` in `local-data-service.ts` already does the wider fix for **another window's** writes: unfocused editors take their text from the index once the writes pause. For this window's own change sets it returns early (`if (!others) return`). The lists' copy (`item.block.content`) stays current on every landing; the editor ignores it. `BlockNote` already follows its prop when it isn't focused.

## 1. Goal and non-goals

**Goal.** Every editor of a block's text shows the block's current text once a write changes it, from any source:
- this window, another window, or the main process itself
- a reload, or another device

Two exceptions: an editor being typed in keeps its typing, and an editor's own stored form of what it typed stays until it is left. Editors covered: row editors, value cells and a page's title, in the page and in the side pane. Each case the probe found is held by an e2e spec. `gotoSection` stops tripping on a side pane that shows a page.

**Non-goals.**
- Removing the per-path mirrors (`mirrorBlockTexts`, `setBlockDomContent`, `useOtherNames`): they stay.
- Changing `useAutoRenamePills`.
- Notes: `BlockNote` already follows its prop.
- Any main-process change: change sets, services, triggers.
- Rendering `HoistTitle` through `OutlineItem` (R12).

## 2. Decisions already made

1. **Shape (b): one mechanism in the editors.** Reason: the probe found a stale path the list missed, the same row open twice. Its write is every typing save, so no per-path call can reach it. A per-path fix also leaves every future write path to remember a mirror.
2. **The editors hear every change set naming their block.** The existing W1 repaint becomes `showTextInEditors` and is run for this window's change sets too, after the same 50 ms pause. Reason: it is a shipped path, tested by `tabs-and-windows.spec.ts`.
3. **The text comes from a fresh index read after the pause.** The landed list copy is left out. Reason: a read issued after the change set follows every write sent before it (`aleph:invoke` runs calls in order). A landed copy can be older than a save already in flight.
4. **The editor's hook decides, from one pure rule, `outsideTextAction`.** Reason: only the hook knows whether a save is waiting or under way, a composition is open, or a menu is open. A pure function can be unit-tested.
5. **The rule, in order:**
   - (1) The editor already shows the text: agree, and remember it as stored.
   - (2) The editor is busy, or its text changed since the read went: skip. For another device's text, keep it as a copy.
   - (3) For this app's writes, the text equals what this editor's own last save stored: skip.
   - (4) Otherwise: take it.

   Reason for (2): typing stands, as LR1's rule already has it. Reason for (3): the main process stores a sole link without its trailing space (`blocks.ts` ~1791). Taking that would eat the space a person just typed after a mention.
6. **"Busy" means** a save timer waiting, a save under way, a composition, the `@`, `#` or `/` menu or the selection-mention menu open, a refused name (`nameTakenRef`), or a row held by Cmd+F or the file picker (`isRowHeld`). For the title: its save timer, a save under way, or its `#` menu open. Reason: each holds text the index doesn't have yet.
7. **A focused editor that isn't busy takes the text too.** Its caret stays at its offset, clamped, as LR1 does. Its typing run is closed and restarted from the new text. Reason: the night's cases are focused-idle editors, because the sidebar keeps focus in the side pane.
8. **The hook compares and writes the text as the editor draws it** (a tag's display name). Reason: a tag row's DOM is `displayTagName(content)`.
9. **The title takes outside text through the same hook as the row.** Reason: rule §10. The title is a known parallel renderer (R12), so the logic must live in one place both call.
10. **The hook attaches its listeners to whatever element its ref holds after each render.** Reason: pill mode swaps the editable in and out, and today's `[blockId, divRef]` effect misses that.
11. **The night's per-path mirrors stay.** Reason: they land the text in the gesture's own frame and set the typing baseline. The new path is the net under them.
12. **`gotoSection` scopes its title and crumb checks to the main view** (`.app-main:not(.app-main--side)`). Reason: the side pane's title tripped the walk.
13. **No spec cases for Date values, repeats, tag task fields or rebound values.** Reason: they draw no text editor, so there is nothing for a spec to hold.
14. **No new strings, no new UI states, no motion.** Reason: the text changes in place, as an undo's does.

## 3. Ordered steps

### Step 0. Worktree

Another session works in `.claude/worktrees/paste-s1`, so build in a worktree of your own:
```
cd /Users/migueltavares/Documents/claude/aleph
git worktree add -b editors-take-outside-text .claude/worktrees/editors-text main
cd .claude/worktrees/editors-text && bash packages/desktop/scripts/worktree-deps.sh
```
Check: `git -C .claude/worktrees/editors-text log -1 --oneline` names main's HEAD.

**Before build.** The scratchpad's `release-sweep/release` is HEAD abe13e55, already built (`app.asar` 116,002,912 bytes). Reuse it as the before build if `git log abe13e55..main -- packages/desktop packages/shared packages/org` prints nothing. Otherwise build into `release-sweep/before` with the routine below.

**The build routine** (from `packages/desktop` in the worktree; check `vm_stat` first; never into `packages/desktop/release/`):
```
export npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64"
S=/private/tmp/claude-501/-Users-migueltavares-Documents-claude-aleph/ebff0164-b621-49a0-9448-c19e967c103a/scratchpad/release-sweep
node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$S/<before|after>
ls -l $S/<before|after>/mac-arm64/Aleph.app/Contents/Resources/app.asar   # about 100 MB or more
```

### Step 1. `gotoSection` (`/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/workspace.ts`, line ~192)

Replace the Tags/Properties block with:
```ts
  // The page's own title and crumbs: a side pane showing a page has its own,
  // which this walk leaves where it is.
  const main = '.app-main:not(.app-main--side)'
  if ((label === 'Tags' || label === 'Properties') && (await page.locator(`${main} .hoist-title`).count()) > 0) {
    await page.locator(`${main} .breadcrumb-bar .crumb`).first().click()
    await sectionShows(page, label)
    await page.waitForFunction((sel) => document.querySelector(sel) === null, `${main} .hoist-title`)
  }
```
The `.breadcrumb-bar` renders inside `Outliner`, so it sits inside its pane's `.app-main`.

Then, in `/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/tag-deletion.spec.ts`, in the test "Replace with… shows the new link in an editor open in the side pane…":
- Replace the three sidebar lines (`const tags = …`, `if ((await tags.count()) === 0) …`, `await tags.first().click()`) with `await gotoSection(page, 'Tags')`.
- Shorten their comment to "The main view's Tags page replaces album with disco."

**Check:** that test passes against the before build.

### Step 2. The failing spec first (`/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/open-editors.spec.ts`, new)

Header comment: every editor of a block shows what a write gives it, once the writes pause. One being typed in keeps its typing (backlog 01a1fc77-171a).

**Shared setup:**
- `drawer(id, extra = '')` as in `tag-deletion.spec.ts`, STAMP `[2026-11-21 Sat 09:00]`.
- Root `00000000-0000-0000-0000-000000000001`, Home `…0008`, Tags `…0004`.
- Ids `oe000000-0000-4000-a000-0000000000NN`.
- Locators: `main = page.locator('.app-main:not(.app-main--side)')`, `side = page.locator('.side-pane')`.
- `openToSide(text)`: right-click `main.locator('.block-editor-input', { hasText: new RegExp('^'+text+'$') }).first()`, click `.block-context-menu-item` "Open to the side", then `expect(side.locator('.hoist-title').last()).toHaveText(text)`.
- `org = () => workspaceText(ws.dir)`.

**Case A: "a row open in the page and the side pane shows what is typed in the other, and typing in either keeps both"**
- Fixture: Home › `*** Notes` (NOTES) › `**** alpha` (ALPHA).
- Steps:
  1. `gotoSection(page,'Home')`.
  2. Click the main NOTES editor, press `Meta+ArrowDown`, then `Escape`, so the page shows alpha.
  3. `openToSide('Notes')`.
  4. Side ALPHA editor: click, `End`, type `!`, `Escape`. Poll `org` contains `**** alpha!\n`.
  5. `expect(main ALPHA editor).toHaveText('alpha!')`.
  6. Main ALPHA editor: click, `End`, type `?`, `Escape`. Poll contains `**** alpha!?\n`.
  7. `expect(side ALPHA editor).toHaveText('alpha!?')`.
- **Fails before at step 5** (probe P1: "alpha").

**Case B: "a Template row typed in the side pane shows in the copy open in the page"**
- Fixture: Home › `*** Plans` (PLANS). Tags › `*** projeto` (PROJ) › `**** Template` (TMPL, extra `:KIND: template\n`) › `***** Goals` (GOALS).
- Steps:
  1. Home. PLANS editor: click, `End`, type ` #proj`.
  2. Expect `.mention-autocomplete-item--selected` to contain "projeto", then press `Enter`. Wait 400 ms, `Meta+ArrowDown`, `Escape`.
  3. `gotoSection(page,'Tags')`. Right-click `main.locator('.block-editor-input', { hasText: /^projeto$/ }).first()`, then "Open to the side".
  4. `gotoSection(page,'Home')`.
  5. Side TMPL editor: click, `Meta+ArrowDown`, `Escape`.
  6. Side GOALS editor: click, `End`, type ` now`, `Escape`.
  7. Poll `(org().match(/^\*+ Goals now$/gm) ?? []).length` equals 2.
  8. `copy = main.locator('.block-editor-input', { hasText: /^Goals/ }).first()`. `expect(copy).toHaveText('Goals now')`.
  9. Copy: click, `End`, type `!`, `Escape`. Poll `org` contains `Goals now!\n`, and `/^\*+ Goals now$/m` still matches once (the source).
- **Fails before at step 8** (probe P2: "Goals").

**Case C: "a page open to the side takes the new name typed in its row"**
- Fixture as A.
- Steps:
  1. Home, `openToSide('Notes')`.
  2. Main NOTES editor: click, `End`, type ` two`, `Escape`. Poll contains `*** Notes two\n`.
  3. `expect(side.locator('.hoist-title').last()).toHaveText('Notes two')`.
  4. Side title: click, `End`, type `!`, `Escape`. Poll contains `*** Notes two!\n`.
- Expected to fail before at step 3. Found by reading; if it passes, keep it and say so in the report.

**Case D: "a link typed with a space after it keeps the space through a pause"** (holds rule 3, passes before)
- Fixture: Home › `*** Nina` (NINA), `*** draft` (DRAFT).
- Steps:
  1. DRAFT editor: click, `End`, `Backspace` five times.
  2. Type `@Nin`. Expect the selected item to contain "Nina", then `Enter`. Expect `.inline-link` count 1.
  3. If the editor's `textContent` doesn't end in a space or U+00A0, type a space.
  4. `waitForTimeout(1000)`, type `ok`, `Escape`.
  5. Poll contains `` `*** [[id:${NINA}][Nina]] ok\n` ``.

**Case E: "a node renamed in the page relabels its mention open in the side pane"** (passes before)
- Probe P3 as a spec. Fixture: Home › Notes › `**** see [[id:NINA][Nina]] here` (SEEING), and `*** Nina` (NINA).
- Steps:
  1. `openToSide('Notes')`.
  2. Main NINA editor: `End`, type ` Q`, `Escape`. Poll contains `[[id:${NINA}][Nina Q]]`.
  3. Expect the side SEEING editor to have text `see Nina Q here`.
  4. Side SEEING editor: `End`, type `!`, `Escape`. Poll contains `` `**** see [[id:${NINA}][Nina Q]] here!\n` ``.

**Check:**
```
env -u ELECTRON_RUN_AS_NODE E2E_APP=$S/<before build>/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/open-editors.spec.ts --workers=1
```
Expected: A and B fail at the named assertion, C fails (or is reported as passing), D and E pass. Stop the test apps by pid if any linger.

### Step 3. The rule (`/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/outside-text.ts`, new, plus `outside-text.test.ts`)

```ts
/** Where a block's new text came from: a write of this app's, a reload from the file (LR1), another device (EA13b). */
export type OutsideSource = 'window' | 'file' | 'device'
/** What an editor hears: the block's text, where from, and what the editor showed when the read went. */
export interface OutsideText { text: string; source: OutsideSource; seen: string }
export const OUTSIDE_TEXT_EVENT = 'aleph:outside-text'
export type OutsideAction = 'agree' | 'skip' | 'keep-copy' | 'take'

/** What an editor does with its block's text from the index. All texts as the editor draws them. */
export function outsideTextAction(s: { dom: string; seen: string; text: string; lastStored: string | null; busy: boolean; source: OutsideSource }): OutsideAction {
  if (s.dom === s.text) return 'agree'
  if (s.busy || s.dom !== s.seen) return s.source === 'device' ? 'keep-copy' : 'skip'
  if (s.source === 'window' && s.text === s.lastStored) return 'skip'
  return 'take'
}
```

The test is a table with one case each:
- agree
- busy window → skip
- busy file → skip
- busy device → keep-copy
- DOM moved since the read: window → skip, device → keep-copy
- text equals lastStored: window → skip, file → take
- lastStored null → take

Check: `pnpm test:guarded src/lib/outside-text.test.ts` passes.

### Step 4. The hook (`/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/hooks/useOutsideText.ts`, new)

Signature:
```ts
useOutsideText({ blockId, ref, shown, busy, onTaken }: {
  blockId: string
  ref: React.RefObject<HTMLElement | null>
  shown?: ((content: string) => string) | undefined
  busy: () => boolean
  onTaken?: ((text: string) => void) | undefined
}): { stored: (content: string) => void }
```

- **Latest props.** Keep `blockId`, `shown`, `busy` and `onTaken` in a `latest` ref, updated every render.
- **Refs:** `lastStored: string | null` (starts null), `composing: boolean`, `attached: HTMLElement | null`.
- **Handlers**, created once in a ref:
  - `compositionstart` sets `composing` to true; `compositionend` sets it to false.
  - The `OUTSIDE_TEXT_EVENT` handler:
    1. Read `{ text, source, seen }` and compute `next = (shown ?? identity)(text)`.
    2. Compute `action = outsideTextAction({ dom: serializeEditorDOM(el), seen, text: next, lastStored, busy: composing || busy(), source })`.
    3. **agree:** `lastStored = next`.
    4. **keep-copy:** `void rawLocalDataService.keepDeviceText(blockId, text).catch(() => {})`.
    5. **skip:** do nothing.
    6. **take:**
       - `focused = document.activeElement === el`, and `offset = getCursorOffset(el)` when focused.
       - `updateFileNodes([{ id: blockId, file: parseSoleFileLink(text) }])`, then `setEditorContent(el, next)`.
       - If focused: `setCursorAt(el, Math.min(offset, el.textContent?.length ?? 0))`, `breakTextEdit(blockId)`, `restartTextEdit(blockId, next)`.
       - Then `lastStored = next` and `onTaken?.(next)`.
       - Dispatch no input event.
- **Attaching.** An effect with no dependency list compares `ref.current` with `attached`. When they differ, it moves all three listeners from the old element to the new one and resets `composing`. An unmount effect detaches them.
- **`stored(content)`** sets `lastStored = (shown ?? identity)(content)`.
- **Imports:**
  - `breakTextEdit`, `restartTextEdit` from `../services/history/index.js`
  - `rawLocalDataService` from `../services/local-data-service.js`
  - `getCursorOffset`, `serializeEditorDOM`, `setCursorAt`, `setEditorContent` from `../lib/editor-dom.js`
  - `parseSoleFileLink` from `../lib/render-links.js`
  - `updateFileNodes` from `../lib/file-nodes.js`

Check: `pnpm typecheck` is clean.

### Step 5. `useBlockEditor` (`/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/hooks/useBlockEditor.ts`)

- **Props.** Add to `UseBlockEditorProps`: `shownText?: ((content: string) => string) | undefined` and `onTextTaken?: ((text: string) => void) | undefined`.
- **New refs before `saveContent` (~line 229):** `savesInFlight = useRef(0)` and `outsideStored = useRef<(c: string) => void>(() => {})`.
- **`saveContent`:** around the `updateBlock` call, do `savesInFlight.current++`. Then `const stored = await rawLocalDataService.updateBlock(…)`, `outsideStored.current(stored.content)`, and in a `finally` `savesInFlight.current--`. The `NAME_TAKEN` catch is unchanged.
- **`savePasted`:** the same counting and `stored` call around its `updateBlock`.
- **Delete the `onReloaded` effect** (the comment "A reload from the file changed this block…" through its cleanup, ~818–843). Drop `RELOADED_TEXT_EVENT` and `ReloadedText` from the imports.
- **Call the hook in the deleted effect's place:**
```ts
const outside = useOutsideText({
  blockId, ref: divRef, shown: shownText,
  busy: () => saveTimer.current !== null || savesInFlight.current > 0 || isMentionOpenRef.current || isTagOpenRef.current
    || isSlashOpenRef.current || isSelectionMentionOpenRef.current || nameTakenRef.current
    || (divRef.current !== null && isRowHeld(divRef.current)),
  onTaken: (text) => { focusSnapshot.current = text; onTextTaken?.(text) },
})
outsideStored.current = outside.stored
```

### Step 6. `OutlineItem` (`/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/OutlineItem.tsx`, `useBlockEditor({` at ~2152)

Pass:
- `shownText: isTagBlock ? displayTagName : undefined`
- `onTextTaken: (text) => { nameAtFocusRef.current = text }`

`nameAtFocusRef` is declared at ~3111. The callback reads it only when it runs, which is after render.

Check: typecheck is clean.

### Step 7. `HoistTitle` (`/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/Outliner.tsx`, ~124–430)

- Add `savesInFlight` and `outsideStored` refs before `saveContent` (~283).
- In `saveContent`: count the save, capture `stored`, and call `outsideStored.current(stored.content)` before `bump()`.
- After `tagAnchorRef` and `textAtFocus` are declared, call:
  - `useOutsideText({ blockId, ref, shown: isTagTitle ? displayTagName : undefined, busy: () => saveTimer.current !== null || savesInFlight.current > 0 || tagAnchorRef.current !== -1, onTaken: (text) => { textAtFocus.current = text } })`
  - then `outsideStored.current = outside.stored`.

### Step 8. The dispatcher (`/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/services/local-data-service.ts`, ~786–970)

Replace `OTHER_WINDOW_SETTLE_MS` and `repaintEditorsFromIndex` with:
```ts
/** How long writes must pause before the editors showing a block they named take its text. */
const EDITOR_TEXT_SETTLE_MS = 50
/** Every editor of a block's text: a row's, a value's, a page's title. A clone at rest is a pill React draws. */
const BLOCK_EDITORS = '.block-editor-input[data-block-id]:not([data-pill-widget]), .hoist-title[data-block-id]'

/**
 * A row's editor owns its text once painted. When a write changes its block
 * (this window's, another window's, the main process's own, a reload,
 * another device's), each editor showing it hears the block's text from the
 * index, with what it showed when the read went, and its hook decides
 * (`useOutsideText`). No input event goes out, so nothing is written back.
 */
async function showTextInEditors(changed: ReadonlySet<string>, every: boolean, source: OutsideSource): Promise<void> {
  const editors = [...document.querySelectorAll<HTMLElement>(BLOCK_EDITORS)].filter((el) => every || changed.has(el.dataset['blockId']!))
  if (editors.length === 0) return
  const seen = new Map(editors.map((el) => [el, serializeEditorDOM(el)] as const))
  const ids = [...new Set(editors.map((el) => el.dataset['blockId']!))]
  const blocks = await Promise.all(ids.map((id) => ipc.getBlock(id).catch(() => null)))
  const texts = new Map(blocks.flatMap((b) => (b === null ? [] : [[b.id, b.content] as const])))
  for (const el of editors) {
    const text = texts.get(el.dataset['blockId']!)
    if (text === undefined || !el.isConnected) continue
    el.dispatchEvent(new CustomEvent<OutsideText>(OUTSIDE_TEXT_EVENT, { detail: { text, source, seen: seen.get(el)! } }))
  }
}
```

- **Reload listener:** `void showTextInEditors(changed, true, 'file')`.
- **Device branch:** `void showTextInEditors(blocks, false, 'device')`.
- **After the device branch:** delete `if (!others) return`, keep `others` for `bridgeHear`, and write:
```ts
for (const id of changes.blocks) repaint.add(id)
if (changes.all === true) repaintAll = true
if (repaint.size === 0 && !repaintAll) return
if (settle !== null) clearTimeout(settle)
settle = setTimeout(() => {
  settle = null
  const blocks = new Set(repaint)
  const all = repaintAll
  repaint.clear()
  repaintAll = false
  void showTextInEditors(blocks, all, 'window')
}, EDITOR_TEXT_SETTLE_MS)
```
  (`elsewhere` is renamed `settle`; declare `let repaintAll = false` beside `repaint`.)
- **Editor-dom cleanup:** delete `RELOADED_TEXT_EVENT` and `ReloadedText` from `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/editor-dom.ts` (~1866–1879). Import from `../lib/outside-text.js`. Drop `setEditorContent` from this file's imports if nothing else uses it.
- Update the comment above `listenForGraphChanges` (W1 lines): a write from any window lands in the editors once the writes pause.

Check: `pnpm typecheck` is clean. Grep `RELOADED_TEXT_EVENT|ReloadedText|repaintEditorsFromIndex|OTHER_WINDOW_SETTLE_MS` returns nothing in `packages/desktop`.

### Step 9. Build after, run the new spec

Build into `$S/after` with the routine in step 0. Check `app.asar` is about 100 MB or more. Run `e2e/open-editors.spec.ts`: all five pass.

### Step 10. Docs

- **`/Users/migueltavares/Documents/claude/aleph/docs/spec.md`**, Split view paragraph (~4174), add after its first sentence: "A row shown in both panes, or a page shown in one as its title and in the other as a row, is one block: what is typed in one shows in the other once the typing pauses, and a write elsewhere (a Template's row, a delete or a replace rewriting a link) shows in every editor not being typed in."
- **Same file**, the second-window sentence (~4168): change "the rows not being typed in taking their text from the index" to "the rows and titles not being typed in taking their text from the index".
- **`/Users/migueltavares/Documents/claude/aleph/docs/architecture-audit.md`**, R12 row, append: "Since <date> the title takes a write's text through the row's own hook (`useOutsideText`), so that path can't drift."
- **`/Users/migueltavares/Documents/claude/aleph/CLAUDE.md`**, EA6 paragraph, after the `useShownCheck` sentence: "An editor not being typed in takes its block's text from each change set that names it, once the writes pause (`showTextInEditors`, `useOutsideText`): a write path that changes a row's text needs no mirror of its own."
- This plan is saved (2026-11-21); fill its "As built".

### Step 11. Commit

Commit on the worktree branch. Message: `fix(editors): an editor not being typed in takes its row's new text from each change set (01a1fc77-171a)`, with a body naming probe findings P1 and P2, the title, and the `gotoSection` scope, ending with the attribution line. The session carries it to main and ticks the backlog.

## 4. States and motion

None new. The text changes in place with no animation, as an undo's does. A focused editor keeps its caret at its offset.

## 5. Strings

None.

## 6. Verification

From `packages/desktop` in the worktree:

| Command | Expected |
|---|---|
| `pnpm test:guarded src/lib/outside-text.test.ts src/lib/editor-dom.test.ts` | all pass, seconds |
| `pnpm typecheck` | clean, ~7 s |
| `env -u ELECTRON_RUN_AS_NODE E2E_APP=$S/<before build>/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/open-editors.spec.ts --workers=1` (step 2) | A, B (and C) fail, D and E pass |
| The same with `$S/after/...` (step 9) | 5 passed, about 1 min |

**Regression set**, against `$S/after`, `--workers=1`, files passed literally (about 210 tests, about 15 min):

home-and-library, tag-deletion, live-reload, tabs-and-windows, split-view, side-pane-tabs, mention-space, other-names, tag-display-name, tag-name, title-row, property-value-editing, pill-to-editor, at-key, one-commit-edits, undo-gestures, history, caret-continuity, mac-text-keys, task-repeat, tag-authoring.

Expected: all pass. At HEAD, 144 of them passed, run against the before build:
- home-and-library, tag-deletion, live-reload and tabs-and-windows: 37 tests in 2.9 min
- at-key, one-commit-edits, mac-text-keys and undo-gestures: 107 tests in 6.9 min

The full unit suite and the full e2e suite are the session's to run, at a stage's end, after asking. Packaging and relaunching the user's Aleph is also the session's.

## 7. Risks and stop conditions

Stop and report in each of these cases:
- **Case B still fails after the fix**, with the copy's id missing from the change set's `blocks`. That is a change-set gap (`change-sets.ts`, held by `change-sets.test.ts`), outside this item.
- **`updateBlock`'s returned `content` differs from what the index then holds.** Rule 3 depends on it.
- **A regression spec fails that passed at HEAD**, above all live-reload, at-key, one-commit-edits, caret-continuity, mac-text-keys or mention-space. Report the failing assertion, and change no expectation to make it pass.
- **Case D fails after the fix**: rule 3 isn't holding. Do not weaken the case.
- **The caret moves while typing** in any probe or spec.
- **`vm_stat`** shows under about 2 GB free plus inactive before a build: wait.
- **The user's Aleph is running** (pid 50930 when planned): leave it alone. Build only to the scratchpad. Stop test apps by pid. Use no `git stash`.

Known limit, the same as today: a write that reaches an editor with a save waiting is overwritten by that save. The typing stands, as LR1's rule says. There is no e2e for an input-method composition; the unit table holds the rule.

## 8. Claude's calls, to overturn

1. **Shape (b), one mechanism in the editors**, with the per-path mirrors kept under it.
2. **A focused editor that is idle takes an outside write**, its caret kept at its offset.
3. **An editor keeps its own form of what it typed** (a link's trailing space) until it is left.
4. **Another device's text reaching any busy editor is kept as a copy.** Today that happens for the focused editor alone.
5. **`useAutoRenamePills`'s extra write stays.** Removing it is a follow-up for the session to file.
6. **CLAUDE.md gains one sentence** in the EA6 paragraph.
7. **No spec cases for Date values, repeats, tag task fields or rebound values**, since none draws a text editor.

## 9. Open questions

None.

## As built

Built 2026-11-21 on main's 409a710d, in the worktree `.claude/worktrees/open-editors` (branch `open-editors`; Step 0's worktree, named by the session), steps 1 to 9 as written:

- `gotoSection` scopes its title and crumb to the main view; `tag-deletion.spec.ts`'s side-pane test walks to Tags through it, and passes.
- `src/lib/outside-text.ts` holds the rule, `outsideTextAction`, and its table test (9 cases).
- `src/hooks/useOutsideText.ts` is the hook both the row's editor (`useBlockEditor`, which loses its `onReloaded` effect) and the page's title (`HoistTitle`) call. Each counts its saves in flight and hands the hook what each stored.
- `showTextInEditors` (`local-data-service.ts`) replaces `repaintEditorsFromIndex`: every editor of a block, titles included, hears each change set naming it, this window's too, 50 ms after the writes pause, or at once for a reload or another device. `RELOADED_TEXT_EVENT` is gone.
- `e2e/open-editors.spec.ts`, five cases. Before the change (a build of 409a710d): A failed at "alpha!" (showed "alpha"), B at "Goals now" ("Goals"), C at "Notes two" ("Notes"); D and E passed. After: 5 passed.

One departure in the spec's mechanics: in case C, End doesn't move a page title's caret, on the old build as on the new (a probe: offset 4 after the click, 4 after End), so `!` landed mid-word. The case puts the title's caret at its end by script, as `undo-gestures.spec.ts` does; its assertions are the plan's.

CLAUDE.md's sentence (step 10) went to the session, which applies it while CLAUDE.md is being split.
