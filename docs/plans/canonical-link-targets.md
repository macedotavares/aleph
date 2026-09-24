# Canonical link targets — no clone of a clone

**Status:** planned 2026-09-24
**Trigger:** the "lara" node in `ACME.org` — two blocks whose entire
content is a link to each other, with no canonical block anywhere.

---

## The model, restated

A block's identity is the `blocks` row. Where it appears is the
`placements` rows. `docs/spec.md` is explicit: "No distinction between
'original' and 'reference' — embeds are true clones" (l.262), "All
instances of a block are identical clones" (l.691).

A block whose **entire content is a single `[[id:X][label]]` link** is
not an identity. It is a **wrapper**: a local rendering of X that owns
its own children, so that adding a child under one appearance of X
doesn't propagate to all of them. `reifyPlacementToWrapper` mints them;
`convertToClone` collapses them back when the children go away.

The invariant this plan establishes:

> **A link target is always a canonical block.** Nothing — no inline
> mention, no wrapper, no property value, no clone placement — may
> point at a wrapper, or at the block doing the pointing.

## What actually went wrong

`searchBlocks` (the `@`-mention picker, the selection-mention picker,
global search, property-value suggestions) matches on `blocks.content`
via FTS5. A wrapper's content is `[[id:…][lara]]`, so the literal
word **`lara` is in the index twice**: once in the canonical block,
once in every wrapper of it. Both rows render through `SuggestionRow`
as the plain text `lara`. They are indistinguishable.

    sqlite> SELECT id, content FROM blocks
            WHERE rowid IN (SELECT rowid FROM blocks_fts
                            WHERE blocks_fts MATCH '"lara"*');
    63743d8c…|[[id:aa4c3652…][lara]]
    aa4c3652…|[[id:63743d8c…][lara]]

Nothing downstream normalises the chosen id, so picking the wrong row
writes a link to a rendering. Three shapes result, all present in the
live workspace:

| ids | shape |
|---|---|
| `e4b7a66b` → `836033f4` → `87ef6c69` | wrapper of a wrapper ("Bruno Dutra") |
| `aa4c3652` ⇄ `63743d8c` | two-cycle, **no canonical at all** ("lara") |
| `aed2287f`, `dfa1aae5` | self-link — a block linking to itself ("rafael", "erika") |

The two-cycle is the pathological one: the label survives only because
it is baked into the link text. There is no block holding the string
`lara`. The self-links persist because the collapse paths in
`OutlineItem` explicitly skip `soleLink.id === item.block.id`, so they
are never converted and never cleaned up.

## The fix — resolve, don't reject

Rejecting a wrapper target would make an already-broken node
unfindable. Resolving is also the semantically right answer: the user
pointed at a rendering, they meant the thing it renders.

New module `electron/main/services/canonical.ts`:

- `soleLinkTarget(content)` — the uuid when content is exactly one
  link, else null. Wraps `parseSolePlacementHeading` so `ref:` counts too.
- `resolveCanonicalTarget(db, id)` — follow the wrapper chain to the
  first block that isn't a wrapper. A visited set breaks cycles; on a
  cycle it returns the id it was given, so an unresolvable node is left
  exactly as it is instead of being rewritten into the other half of
  its own loop.
- `canonicalizeContentLinks(db, content, selfId)` — rewrite every
  `[[id:…]]` in a block's content to its canonical target, and
  **degrade a link that resolves back to `selfId` to its plain label**.
  Byte-walks with `walkLink` from `@aleph/org` for the same reason
  `links.ts` does: the labels are not ASCII.

Applied at every write that persists a link target:

1. `updateBlock` — normalises incoming content. This is the path that
   produced all five live cases (mention insert writes through
   `saveContent` → `updateBlock`). Early-outs on content with no `[[id:`.
2. `convertToClone` — resolves `referencedBlockId`, and refuses when it
   resolves to the container block itself.
3. `rebindPropertyValueRef` — resolves `newRefBlockId`.
4. `linkUnlinkedMention` — resolves `targetBlockId`.
5. `reifyPlacementToWrapper` — returns the row untouched when its block
   is already a wrapper, rather than minting a wrapper of a wrapper.
6. `searchBlocks` — maps each hit to its canonical and de-duplicates, so
   the picker lists one `lara`, and picking it can only yield an identity.

## Not in scope

Repairing the five existing nodes. The user is keeping the "lara" node
as-is. A repair pass is a separate, opt-in piece of work.
