# A1 — org layer specification

Generated 2026-09-11 by reading `packages/desktop/src-tauri/src/org/mod.rs`
(3,234 lines) exhaustively. These are the reference documents for the
TypeScript port in `packages/org`; the intent is that the port can be
written and reviewed without consulting the Rust again.

| Document | Rules | Traps | Covers |
|---|---:|---:|---|
| [read-path.md](./read-path.md) | 45 | 20 | org text → `OrgBlock[]` → SQLite rows |
| [write-path.md](./write-path.md) | 26 | 20 | SQLite → org text, at character level |
| [test-inventory.md](./test-inventory.md) | 48 | 20 | every test with its fixture **verbatim** |
| [compat-and-edges.md](./compat-and-edges.md) | 30 | 19 | legacy formats, silent fallbacks, live-vs-defensive |

## The finding that set the package boundary

**`load_into_sqlite` is not a pure parse.** After the three parsing
passes it runs **eleven repair passes** that mutate the database, several
destructively: it trashes empty template ghosts, resurrects stub blocks
for dangling `[[id:` links, backfills Library placements for tagged
blocks, un-trashes anything a property value still points at, collapses
duplicate placements — and calls *out* of the module into
`commands::blocks::sync_tag_template` to broadcast tag templates.

So the split mirrors the Rust rather than the file layout:

| Layer | Where it lives | Purity |
|---|---|---|
| `parse(text) → OrgBlock[]` | `packages/org` | pure |
| `serialize(data) → text` | `packages/org` | pure |
| `OrgBlock[]` → SQLite rows | desktop main process (A2/A3) | needs the DB |
| the eleven repair passes | desktop main process (A2/A3) | needs the DB + services |

`packages/org` stays free of Node, Electron and SQLite, so the
highest-risk pure logic is unit-testable in isolation. The database
folding lands with the rest of the services.

## Highest-severity traps, consolidated

Drawn from all four documents. Each of these silently damages user data.

1. **Byte vs UTF-16 offsets.** `walk_link` returns byte offsets into
   UTF-8. `ACME.org` has 40 multibyte link labels. A port using JS string
   indices corrupts them.
2. **Three deliberately different link scanners.** `walk_link`,
   the `[[ref:` walker, and `extract_inline_links` differ in depth
   counting and advance width. Unifying them changes which blocks get
   resurrected.
3. **Repeated drawer keys are the multi-value encoding.** Reading a
   drawer into a `Record` keeps only the last value.
4. **`prop@uuid` legacy keys are live** — 51 in `workspace.org`, 433 in
   `ACME.org.bak.org`. Missing them turns 484 values into ad-hoc
   properties named after a raw UUID.
5. **Bare epoch-ms `:CREATED:` is live** — 64 and 236 lines. Missing the
   integer branch re-dates every block, which also reshuffles the
   Properties anchor (ordered by `created_at`).
6. **Pure-link headings must reject trailing prose.** Accepting
   `[[id:x][Marta]] sent me a recording` as a placement deletes the
   heading and all its children.
7. **Duplicate `:ID:` values are live** — 14 in `ACME.org.bak.org`.
   Last-write-wins on content, `created_at` preserved from the first.
8. **Slug separators collapse to one underscore** and trailing ones are
   dropped. Per-character replacement detaches values from definitions.
9. **`RESERVED_KEYS` is case-sensitive.** Lowercasing both sides deletes
   every value of a user property named `Type`, `Kind`, or `Query`.
10. **Error-handling direction.** Rust swallows on read, propagates on
    write. Swallowing a failed write lets a half-loaded state commit and
    then be written back over a good org file. That is the unrecoverable
    direction.
