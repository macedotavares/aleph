# The workspace is a folder (✅ V1 shipped 2026-10-02)

Decided 2026-10-02 (user), while planning attachments
(`docs/plans/attachments.md`): a full vault, like Obsidian's. Until now
Aleph asked for one `.org` file that could live anywhere. Attachments
need an `assets/` folder beside the file, phase 2's decided design puts
the phone's capture file "in the same synced folder", and P2's open
question about splitting the big file would add more files still. Three
features converge on a folder; this plan makes it the model.

**Since EA12a (2026-10-29), the folder holds the workspace's org files**,
a file per anchor, per year and month of the Calendar, and per month of
the Library's pages (`docs/plans/ea12-the-folder-of-org-files.md`; the
layout in `docs/spec.md` §18.1). A workspace is a folder holding
`home.org`. The folder stays the unit, and this plan's boundary, the
lock, the index's key and the recents stand; what speaks of one `.org`
file below is V1's model, kept as it was decided:

- **The model's one file** became the folder's files. A file the layout
  doesn't name (iCloud's `home 2.org`, a file put there by hand) is left
  out of the load and named in a toast, once a session.
- **Create** writes the new folder's files from `first-run.org`, cut by
  the writer.
- **Open** takes a folder holding `home.org`; any other is "Workspace not
  found". The refusal of several root `.org` files (decision 2) retired
  with the `ambiguous` status.
- **Adoption** went: a workspace of one file converts once with
  `pnpm convert-to-folder`, Aleph quit, which keeps History and a backup.
- **The lock** is keyed by the folder's real path (it was the file's).
- **The watcher** watches the folder and its `calendar/` and `library/`
  for the files the layout names, and reads the names of the others.

## The model

A **workspace is a folder, and Aleph manages it** (user, 2026-10-02).
It holds exactly one `.org` file at its root — the source of truth, as
ever — plus whatever Aleph puts beside it (until EA12a; above):

```
Notes/
  Notes.org
  assets/          ← attachments (A1)
  captures.org     ← the phone, phase 2
  (preferences, and more, as features need them)
```

The folder is the unit the user places, moves, backs up and syncs.
Putting it in iCloud is phase 2's whole setup, and a full backup is a
zip of the folder, restorable almost whole — a cheap feature this model
enables. The user is free to put their own things in it; it stays
above all Aleph's territory. The org file inside stays plain Org, so an
org-mode user can open it in Emacs — that much, and no more: Aleph is
shaped around the folder, never around org users' habits. Every path
Aleph writes into the file (`[[file:assets/…]]`) is relative to it, so
the folder is portable whole.

**The boundary.** What lives in the folder is what should survive
sync, backup and restore. Derived and machine-local state — the SQLite
index, the semantic vectors, the workspace lock, window state — stays
in app data: the folder will sit in iCloud in phase 2, and a lock file
or a live database in a synced folder is corruption and cross-machine
deadlock. The local conveniences SQLite alone holds (the trash list,
graph positions, resized image widths) are the "almost" in "restorable
almost whole".

Revised 2026-10-14 (user): the folder becomes whole. Everything the user
made or chose moves into a hidden `.aleph/` in it, Settings and History
(as one bundle file) included; only what rebuilds and what belongs to the
machine stays in app data. That is phase 2's first stage, V2, in
`docs/roadmap.md`, planned in `docs/plans/v2-self-contained-workspace.md`
(2026-10-20), where the activity log stays in app data.

## Flows

- **Create** ("New Workspace…"): a name and a place; Aleph creates
  `<Name>/` with `<Name>.org` inside. Replaces today's save-dialog for
  a bare `.org` (`createWorkspace`, `workspace.ts`).
- **Open** ("Open Workspace…"): a folder picker (`openDirectory`). The
  folder's one root `.org` is the workspace file. A folder with none
  offers to create it; a folder with several is refused with a message
  that names them — one file per workspace is the model.
- **Adoption**: opening a bare `.org` file (double-click, drag, an old
  recent) offers the one-time move: create `<name>/` beside it — or
  where the user points — and move the file in. Declining leaves the
  file unopened; the vault is the one way in.
- **Recents and config** store the folder. A config from before this
  build holds a file path; the first launch offers that file the same
  adoption.

## What moves under the hood

- `workspace.ts`: `resolveWorkspace`, `setWorkspacePath`,
  `createWorkspace` and the pickers speak folders; validation becomes
  "a directory with one root `.org`".
- `workspace-index.ts`: the key becomes the SHA-256 of the folder's
  canonical path. Adoption migrates the old file-keyed dir with a
  rename — the file's content hash is unchanged, so the kept index,
  `vectors.db` and `last-open.json` all survive; `workspace.json`
  gains the folder and keeps the file's path.
- `workspace-lock.ts`, recents, the switcher and the menu copy follow.
- The watcher story is untouched: Aleph still watches and writes the
  one org file; the folder is territory, never a scan target. Files the
  user drops into the folder themselves are ignored until a feature
  (captures, P2's split) names them.

## The dev workspace

The one registered workspace today is `showoff.org`, in the repo root.
Adoption will want to move it into a folder; done in place that puts
`showoff/` in the source tree (gitignore it), and moving it out of the
repo is the cleaner end state. Miguel places it at adoption time.

## Stage

One PR, **V1**, before attachments A1 (`docs/plans/attachments.md`),
which creates `assets/` inside the workspace folder. Tests: resolve,
create, open and adoption paths (`workspace.test.ts`), the index-dir
migration keeping the kept index (`workspace-index.test.ts` and
`workspace.test.ts`), and e2e: the adoption flow end to end and the
ambiguous-folder stop (`e2e/workspace-vault.spec.ts`), with the switcher
and relaunch specs moved to folders.

## Decided (user, 2026-10-02)

1. **The word**: "workspace", in every surface. "Vault" stays
   Obsidian's.
2. **A folder with several root `.org` files**: a managed folder never
   grows one, so this is the error path — Open refuses and names the
   files.
3. **The new workspace's file name**: `<Name>.org`, after the folder.
