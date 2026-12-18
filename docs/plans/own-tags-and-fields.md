# Aleph's own tags and fields, renamed

The backlog's items of 2026-11-17: kept pages' tag and fields and the
places' tag take any name you give them (01a1e8d6); renaming the places'
field, "within", keeps the chain of places (01a1e959); and the rule over
both, every tag, field and value Aleph makes takes any name you give it,
and what uses it keeps working from the moment of the rename (01a1e95c).
The rule is CLAUDE.md's architectural rule 12.

## What Aleph made and found by name

| Feature | Made | Found by |
|---|---|---|
| Where a node was made | #place | its name, `place` |
| | the places' part-of field | its name, `within` |
| | each place the lookup names (Lisboa) | its name under the place above it |
| Keep page | #page | its name, `page` |
| | Address, Kept, Archived at | their names |
| | Local copy, Picture (2026-11-17, after this plan) | their roles from the start |
| Clippings | the tag Settings › PDFs chooses | its id already (`:CLIPPINGS: on`) |

Renamed, each stopped working at once: you renamed "within" to "Pertence a"
at 11:53 on 2026-11-17, and a note made at Casa then said "Made in Casa",
where it said "Made in Casa, Aleixo, Porto, Portugal"; the next place made
would have added a second field called "within".

## Your answers, 2026-11-17

- **How Aleph recognises them**: a mark in the file, as the clippings tag
  has. The other options were their ids kept in the workspace's settings,
  and fixed ids.
- **A place the lookup named, renamed**: its old name stays among its other
  names ("Oporto, also Porto"), which the lookup's answer matches. The
  other options were a hidden line holding the lookup's name, and leaving
  it.

## As built (2026-11-17)

- **The mark**: `:ALEPH_ROLE: <role>`, last in a tag's or a field's drawer,
  written only when set (`blocks.role`, migration v34, LOAD_VERSION 17, kept
  by the devices' document). Its key is `ALEPH_ROLE`: a reserved key also
  reserves a field's name, and `ROLE` would have rewritten the key of every
  field of yours called Role. The roles are `places`, `place-within`,
  `kept-pages`, `kept-page-address`, `kept-page-date` and
  `kept-page-archived-at` (`OWN_TAGS`, `OWN_FIELDS` in `@aleph/shared`,
  each with the name, type and multi it is first made with).
- **Finding one** (`services/own-roles.ts`): the live tag or field carrying
  the role (the first under Tags, or the oldest field, when two do). While
  none does, the one with its first name takes the role, made when missing,
  and keeps it through every rename after.
- **A replace** (Tags › delete › Replace with another tag) hands the role to
  the tag that replaces it, and its undo hands it back (`setOwnTagRole`, a
  step in the replace's undo). Two tags of one name joined (devices, the
  Trash) keep the role.
- **A place renamed** keeps the name it had among its other names, in the
  rename's own relabel (`relabelRename`, `labels.ts`), so the rename's undo
  takes it back off. The lookup's answer matches a place's name or any of
  its other names under the place above it. Every place does it, the ones
  you named too ("Home, also Casa").
- **Your workspace**: "Pertence a" given `:ALEPH_ROLE: place-within`, and
  #place, #page, Address, Kept and Archived at their roles, by a one-off
  script with Aleph closed.
- **Found on the way**: a reading took the smallest place around it
  whatever its grain, so a note in Areeiro recorded "Lisboa" and one
  elsewhere in the country "Portugal"; fixed first (5b2d9ea8,
  `docs/plans/where-made.md`, The grain you chose).

## States and motion

Nothing new on screen: a rename looks as any rename does. The page's "Made
in …" and the bullet's tooltip follow the renamed names when the change set
names the place.

## Checks

- `places.test.ts`: the field and the tag renamed, the chain read and a new
  place joining it by them, no second field or tag; a renamed city found by
  the lookup's name, and the rename's undo taking that name back; a replace
  handing the role on; each role written and read back.
- `keep-page.test.ts`: #page, Address and Kept renamed, the next kept page
  using them, nothing made under the old names.
- `e2e/where-made.spec.ts`: the field renamed in Properties, the tag in
  Tags, Lisboa in the Library; a note across the river joins "Montijo,
  Lisbon, Portugal" by them.
- `load-version.test.ts` (the corpus carries a role on a tag and a field),
  `leaf.test.ts` in `@aleph/org` (a field named Role keeps its plain key).
