# A7 — parity checklist

The port's data layer is verified mechanically and exhaustively. This
checklist covers what a machine cannot check: interaction. **The Rust is
not deleted until this passes**, because the differential oracle lives in
`src-tauri/src/bin/org-oracle.rs` and is what makes the data checks
possible.

## Already verified, no need to re-check by hand

| Check | Result |
|---|---|
| Serializer vs Rust, byte-identical from the same input | ✅ 4 files, 384,416 bytes |
| Fold vs Rust, structurally identical | ✅ path-keyed, 1,869 nodes on the main file |
| Full round trip, byte-identical | ✅ first AND second pass |
| Fresh schema vs Rust | ✅ every table, index and trigger, by name and DDL |
| Running app writes the workspace correctly | ✅ 4,092 of 4,098 lines; the 6 are the known anchor churn |
| Packaged app launches and loads a real workspace | ✅ |
| Test suites | ✅ 220 TypeScript, 78 Rust |

## How to run this

1. `cd packages/desktop && pnpm electron:dev`
2. Point it at a **copy** of your workspace, not the original, until the
   checklist passes. The app data directory is
   `~/Library/Application Support/Aleph`; `config.json` there names the
   workspace file.
3. Keep the Tauri build open alongside (`pnpm tauri dev`) for anything
   that looks off, so "changed" can be told from "was always like that".

## The checklist

Tick only what you actually exercised.

### Outliner
- [ ] Create a block, type, and see it persist across a relaunch
- [ ] Enter splits a block at the caret; Backspace at position 0 merges
- [ ] Tab indents, Shift-Tab outdents, at top and mid-list
- [ ] Collapse and expand, including a node with deep children
- [ ] Drag a block to reorder within a parent
- [ ] Drag a block into and out of another parent
- [ ] Marquee-select several rows by dragging over them
- [ ] Delete a multi-row selection
- [ ] Undo and redo across each of the above

### Editor
- [ ] `@` mention autocomplete opens, filters, and inserts a pill
- [ ] `#` tag autocomplete opens, filters, and applies
- [ ] A pill renders at rest and survives a relaunch
- [ ] Click a pill's side to reify it into a wrapper
- [ ] A bare URL auto-links, and clicking opens the system browser
- [ ] Paste multiple lines and get multiple blocks

### Tags and properties
- [ ] Apply a tag; the block appears in the Library and in the tag view
- [ ] Remove a tag
- [ ] Rename a tag and confirm saved searches still resolve
- [ ] Edit a tag's schema: add, remove, reorder, mark required
- [ ] A tag with a template seeds its children onto a newly tagged block
- [ ] Set property values of each type, including multi-value
- [ ] A reference-type property value resolves and navigates

### Search nodes
- [ ] Build a query with several clauses; results update
- [ ] Save it, relaunch, and confirm the query and results survive
- [ ] Drag-reorder the clauses *(this is where the WebKit drag-image
      workaround lived; see A8)*
- [ ] A `today` or `now` date constant resolves correctly

### Calendar, graph, references, trash
- [ ] Today, the date picker, and the density dots
- [ ] Navigate to a past and a future day
- [ ] Graph renders; drag a node and confirm the position persists
- [ ] Backlinks, clones, property references, unlinked mentions
- [ ] Link an unlinked mention
- [ ] Trash a block, find it in trash, restore it
- [ ] Trash a template source and confirm the cascade rules hold

### Navigation and window
- [ ] Hoist into a block and back out via breadcrumbs
- [ ] Back and forward, including the keyboard shortcuts
- [ ] Pin and unpin; the sidebar list updates
- [ ] Global search finds blocks and navigates
- [ ] **Drag the window** by the titlebar, the sidebar top strip, and the
      thin strip above them
- [ ] **Double-click the titlebar** and confirm it does what your System
      Settings say, not always maximize
- [ ] Drag the window with the sidebar hidden, checking for a dead strip
      at the left edge
- [ ] Right-click a block and confirm no stray text selection is left

### Workspace
- [ ] First-run setup with no config: create a new workspace
- [ ] Open an existing workspace via the picker
- [ ] Switch workspaces and confirm the relaunch
- [ ] Point at a moved file and confirm the "missing" state, not a silent
      new empty workspace

## When it passes

1. Delete `packages/desktop/src-tauri/` entirely.
2. Remove the Tauri scripts from `package.json` and the Rust inputs from
   `turbo.json`.
3. Delete the now-unused `vite.config.ts` (the renderer builds through
   `electron.vite.config.ts`).
4. Update `spec.md` §4 and §4.1, and `CLAUDE.md`'s repository structure.
5. Note in this file which fixtures were regenerated last, since
   `scripts/run-oracle.sh` stops working once the Rust is gone. Keep the
   generated fixtures committed at that point, or the differential tests
   become permanently skipped.

**Point 5 matters.** The oracle is the only thing that can regenerate
those fixtures. Once the Rust goes, the differential tests become
regression tests against a frozen snapshot rather than a live comparison.
That is the right trade at A7, but it should be a decision rather than a
surprise.
