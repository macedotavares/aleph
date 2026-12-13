# Where the truth lives

Agreed 2026-12-13 at the user's word (backlog #1594): the model is the opening section of
`docs/engine.md`, Where the truth lives; the rewording is in `CLAUDE.md`; question 1 is
answered (the extension is adopted) and the other five are phase 4's Decide first.

## Why this page

`CLAUDE.md` opens with "The Org Files Are the Source of Truth". The roadmap
answered differently for your own devices on 2026-10-22: "a CRDT holds the
truth and the org files are its projection" (EA13). Both are partly right.
Neither says which store wins when they disagree, and multiplayer adds a
store that lives on a server. This page writes the model down as it is
built, then names what multiplayer asks of it.

## The stores

| Store | Where | What it holds | Rebuilt from |
|---|---|---|---|
| The org files | the workspace folder (synced) | every block, its place, text and drawer | nothing: they are the record |
| `.aleph/` copies | the folder | the settings, Graph positions, image widths, the trash file (`trash.org`) | nothing: kept with a copy in the index, reconciled at each open |
| The document | `document.db` in app data; its base in `.aleph/document/`, each computer's log in `.aleph/devices/` | the same content, in Loro, in 4,096 buckets, with the history of who changed what | a computer's own: the base and the logs. With neither: a seed from the files |
| The kept index | SQLite in app data | the same content, shaped for queries | a load of the files |
| History | `history.git` in app data; a bundle a month in `.aleph/history/` | every version of the files | the bundles |
| Aleph's last writes | `written/` in app data | each file as Aleph last wrote it | the next save |
| The semantic index | app data | vectors for Related and search by meaning | the index |
| The phone's snapshot | `.aleph/snapshot.json` | what the phone reads | the index |
| The phone's captures | `captures/<id>.json` in the folder | captures not yet filed | nothing: they are input until the desktop files them |

Three of these are the truth: the files, the `.aleph/` copies and the
document. The captures are input still to land. The rest can be thrown away
and rebuilt.

## The model, as built

1. **What you made is the files.** A load of the files and the `.aleph/`
   copies rebuilds the index, the semantic index and the snapshot.
   `kept-index.test.ts` holds the kept index equal to a rebuild.
2. **How your computers' edits combine is the document.** Every write
   reaches it as the computer's own operations (`translator.ts`). Another
   computer's operations arrive by its log, merge in Loro, and are written
   into the index (`applier.ts`, then `repairs.ts`). The document holds
   nothing the files and the `.aleph/` copies can't: `document.test.ts`
   holds its projection equal to the saved files (`reader.ts`).
3. **One computer writes the files.** The one you're using holds the writer
   role (`role.ts`). It writes the files, the copies, History and the
   snapshot. Another computer saves into its log alone.
4. **The files can be behind.** An edit made on a computer without the role
   lives in that computer's index, document and log until the writer lands
   it. A phone capture waits until the desktop files it. In that window the
   files lack it, so Emacs doesn't show it either.
5. **An edit made outside Aleph enters through the writer.** The writer's
   watch reads a changed file by heading against Aleph's last write of it
   (LR1, EA11). The difference becomes the writer's operations in the
   document, and reaches the other computers by its log. A computer
   without the role leaves the file to the writer.
6. **The document can be rebuilt from the files, but its history can't.** A
   seed from the files makes a document whose merges agree with any other
   seed of the same files. Two computers that seed apart are two lineages
   and merge three ways at a rejoin (`rejoin.ts`). The bugs of December
   (#1378, #1435) lived here.

In one sentence: **the org files are the record of what you made, the
document is the record of how your computers' edits combine, and everything
else is derived.** The exception is item 4: an edit still on its way to the
writer.

## The proposed rewording

`CLAUDE.md`, the first paragraph under "The Org Files Are the Source of
Truth", would read:

> The workspace is a folder of `.org` files: the record of what the user
> made, readable and editable without Aleph. A Loro document beside it
> (`document.db`, its base and logs in `.aleph/`) records how edits from the
> user's computers combine, and holds nothing the files and their copies
> in `.aleph/` can't. The SQLite
> index and everything else is derived: a load of the files must rebuild
> it. An edit reaches the files once the computer that writes them lands
> it; until then it lives in its computer's log. Anything the user makes
> must reach the files. How each store works: `docs/engine.md`, Where the
> truth lives.

The table and the six points above would become that opening section of
`docs/engine.md`.

## What multiplayer asks

A shared node is a Loro document of its own on a server, apart from the
workspace's buckets (the roadmap's constraint of 2026-11-19). Each member's
files hold a copy of it. Item 1 can't hold for it as written: two people's
files can't both be the record.

The natural extension of items 2 and 5:

- **A shared node's document is its record.** Each member's files hold a
  projection of it, kept in step as the document changes.
- **An edit to that projection in Emacs** enters through the member's
  writer, as any outside edit does, and becomes that member's operations in
  the shared document.

What that leaves to decide, before the shared node's plan:

1. **Adopt the extension.** Then the files stay the record for what is
   yours alone, and a shared node's document is its record.
2. **Where a shared node lands in each member's files.** Under the node
   that places it, or in a file of its own (`shared/<id>.org`). Under the
   placing node, a member's Emacs edits and the projection's writes meet in
   one file.
3. **What a member keeps on leaving, or when access is taken away.** A
   private copy, or nothing.
4. **Whether the server can read the content.** If it can't, the server
   stores encrypted operations and can't compact or serve them, and the
   members compact instead.
5. **Whose History holds a shared node's versions.** Each member's, from
   their projection, or the shared document's own history.
6. **Pending edits.** Item 4 holds per member: an edit lives in a member's
   document until it reaches the server. The share's indicator shows that
   state ("not yet sent") so no one takes their files for the latest.

## Next

If you agree with the model and the rewording, one commit writes them into
`CLAUDE.md` and `docs/engine.md`. The six questions go to the shared node's
planning pass, with phase 4's Decide first.
