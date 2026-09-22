# Plan: a tag page is `Fields` and `Template`

> Stage 5 of the tag & property outline program
> ([`tag-property-outline.md`](./tag-property-outline.md)), decisions #1,
> #7 and #8. Taken ahead of stage 4 — see
> [`property-value-fold.md`](./property-value-fold.md) for why.

---

## The shape

```org
*** album
**** Fields
:PROPERTIES:
:ID: …
:CREATED: …
:KIND: fields
:REQUIRED: a1000000-…-0005
:END:
***** [[ref:a1000000-…-0001][author]]
***** [[ref:a1000000-…-0005][Rating]]
**** Template
:PROPERTIES:
:ID: …
:CREATED: …
:KIND: template
:END:
***** Tracklist
```

This is what the user asked for at the start of the program: *"properties
assigned to tags by simply cloning them under that tag's page."* It is
also a revert — `ACME.org.bak.org` still holds the pre-Stage-2 form,
where a tag's bindings were child links. Stage 2 replaced them with a
`:SCHEMA:` drawer because tag children had become the template. Two named
containers give both a home.

The argument for it is not tidiness. A `:SCHEMA:` drawer holding a bare
UUID list is invisible to someone reading the org file and unverifiable
by the parser: when it loses entries, nothing looks wrong — which is
exactly how all 17 tags lost their bindings twice. A missing field
becomes a missing line you can see and a link you can follow.

## Decisions this stage had to make

The program plan fixed the shape and left the storage open. Three
choices, made here:

**1 — `tag_properties` stays, as the derived index.** The Fields
container's child placements are the truth in the org file; the loader
fills `tag_properties` from them. Everything downstream — the search-SQL
compiler, the required chip, `getBlockProperties` — keeps reading the
table it already reads. This is CLAUDE.md's own division: the org file is
the source of truth, SQLite is the index rebuilt from it.

**2 — `required` lives on the container, as `:REQUIRED: <id> <id>`.**
Decision #7 fixes the *UI* (a word on the binding row, click for a
popover) and says nothing about storage. It cannot go on the binding row
itself: that row is a drawer-less sole-link heading, and the missing
drawer is precisely what tells the parser it is a placement of an
existing block. Giving it a drawer would make it a block of its own and
break the clone. So the container carries the list, the way `:SCHEMA:`
carried ids — and `required` is per-tag, which is the container's scope
exactly.

**3 — bindings serialize as `ref:`, never `id:`.** A binding is a
reference to the definition, which is what `is_reference` already
encodes, and the loader already round-trips that distinction. Using
`id:` would collapse a binding into a categorization on the next load.

## Migration is the format transition

No migration script. The loader accepts all four encodings and fills
`tag_properties`; the serializer only ever writes the new one. A repair
pass creates the containers for any tag that arrives without them:

- no `:KIND: fields` child → create it, and place a `ref:` clone of each
  binding `tag_properties` already holds;
- no `:KIND: template` child → create it, and move the tag's remaining
  loose children into it.

Idempotent, so it is a no-op from the second launch on. The file
transitions on the next save, which the no-data-loss standard permits: a
one-way format transition is fine as long as nothing is dropped.

## The dangerous part

`syncTagTemplate` broadcasts a tag's template subtree onto every block
carrying that tag. Its source is the **tag block**, filtered to exclude
property definitions. Once `Fields` exists as a child of the tag block,
that filter no longer saves it: the container itself would be cloned onto
every tagged block in the workspace.

So the source becomes the `Template` container, falling back to the tag
block only while a tag has not been migrated. This is the one change in
the stage that can damage a workspace, and it gets its own test.

## Verification gate

This restructures the user's live workspace — 17 tags, 51 bindings, the
set restored by hand on 2026-09-22 after they were lost twice. So:

1. Unit tests for all four encodings, the containers, `:REQUIRED:`, the
   template source, and byte-stability across two passes.
2. The migration run headlessly against a **copy of the real ACME.org**,
   asserting all 51 bindings survive with their tags, before the packaged
   app is allowed near the file.
3. A timestamped backup of `ACME.org` written before the first migrating
   launch.

If (2) shows any loss, the stage is reverted.
