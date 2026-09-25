# Plan: how a property declares what its values may be

> Stage 2 of the tag & property outline program
> ([`tag-property-outline.md`](./tag-property-outline.md)). Pulled ahead of
> the row-primitive refactors on 2026-09-22 — see **Sequencing**.

---

## What the user asked for

> "property type is a dropdown UI besides the property name; I want it
> node-looking. options should only appear if another flag like
> 'freeform/fixed options' is set. and 'suggest from saved values' should
> also be an option."

Three requests. The first is decision #6, already locked: Type and Multi
become synthesised node rows with a popover instead of a right-aligned
dropdown. That is **not** this stage — it is built on the converged row
primitive and stays at stage 6.

The other two are new, and they are the same change seen from two sides:
**a property must declare what its values may be, instead of Aleph
inferring it.**

## Why it earns its place ahead of the refactors

Today the constraint is derived from data:

```ts
// PropertyValueOutlineItem.tsx:552
const optionsConstrained = resolvedOptions.length > 0
```

`resolveOptions` treats a definition's *child placements* as its option
set, so any `text` property whose definition happens to gain a child
silently becomes a constrained picker, with no way to declare the
opposite. Roadmap Part 1 Stage 3 records this and notes it "doesn't
reproduce today only because no def in the workspace currently has
children".

That reprieve is over. The 2026-09-22 serializer/loader fix made a
definition's children survive the org file, so the first child anyone
nests under a property now constrains it — as `author` already
demonstrates, having acquired a single option called `test`. The
declaration is what closes the trap, and it closes it by construction.
No further guard is needed.

---

## Decisions

| # | Question | Chosen |
|---|---|---|
| 12 | Shape of the modes | **Two independent settings** — a constraint (`freeform` / `fixed options`) and a separate `suggest from saved values` toggle |
| 13 | Sequencing | **Split** — the declaration lands now; the node-looking rows stay at stage 6 |

### 12 — Two independent settings

The alternative was a single exclusive mode (Freeform / Suggest / Fixed).
Two settings were chosen because the two concerns are orthogonal: a fixed
property can still want to surface values it held *before* the option
list existed, which an exclusive mode makes unreachable.

```
▾ ◇ status
    Type · Text
    Multi · Single
    Values · Fixed options
    Suggest saved · On          ← independent of the line above
    ▾ Options
        • Backlog
        • Todo
```

The two settings produce four states, and all four are meaningful:

| Values | Suggest saved | Candidate list in the editor |
|---|---|---|
| Freeform | Off | nothing — plain text entry |
| Freeform | On | values already used for this property (**today's behaviour**) |
| Fixed | Off | the Options container's contents, only |
| Fixed | On | the Options container, plus values used before it existed |

### 13 — What this stage does and does not do

**In**: the declaration and everything that reads it — drawer keys, the
schema columns, the migration, the `Options` container, `resolveOptions`,
and the value editor's candidate list.

**Out**: Type / Multi / Values as node-looking rows with popovers. Those
are decoration on the converged row primitive; building them now means
building on `informational` and the un-folded `PropertyValueOutlineItem`,
which is exactly the "build next to the duplicated renderer" that rule
§10 forbids. Today's dropdown keeps working in the meantime, driven by
the flag instead of by the child count.

---

## Shape

### Storage — two drawer keys on the definition

Following decision #6's reasoning: `:TYPE:` and `:MULTI:` are already the
load-bearing home for a definition's settings, the parser, the index, the
serializer and the search compiler all read them, and a setting's *value*
has nowhere to live as a heading. Two more keys, same place:

```org
*** status
:PROPERTIES:
:ID: a1000000-…
:CREATED: [2026-09-22 Tue 15:01]
:TYPE: text
:MULTI: true
:VALUES: fixed
:SUGGEST: true
:END:
**** Options
:PROPERTIES:
:ID: …
:CREATED: …
:KIND: options
:END:
***** Backlog
***** Todo
```

- `:VALUES:` is word-valued (`freeform` | `fixed`), following `:TYPE:`.
  The synthesised row renders the word directly. A third constraint later
  (the "fixed, but allow new" that was considered and dropped) is then an
  added word, with no second boolean to reconcile.
- `:SUGGEST:` is `true` | `false`, following `:MULTI:`.
- Both go in `RESERVED_KEYS` (`packages/org/src/types.ts`). That list is
  case-sensitive on purpose: without the entry, a user property named
  "Values" would collide; with it, `:values:` still round-trips as a user
  property.

### Schema — two columns, forward-only

```sql
ALTER TABLE property_definitions ADD COLUMN values_mode TEXT NOT NULL DEFAULT 'freeform';
ALTER TABLE property_definitions ADD COLUMN suggest_saved INTEGER NOT NULL DEFAULT 1;
```

Added as unconditional column probes alongside V14–V18, matching how
`is_reference`, `template_tag` and `required` are handled, plus a version
bump. Rule §6: no existing migration is edited.

Note `property_definitions.options TEXT` already exists and is dead — V17
stored a JSON array before the Stage 3 redesign made options blocks. It
stays dead; this stage does not revive it and does not remove it.

### Migration — every existing definition becomes freeform + suggest

Two unconditional column probes, alongside `is_reference`, `template_tag`
and `required`. Rule §6 forbids editing V5's `CREATE TABLE`, and a fresh
database reaches the probes too, so new and upgraded workspaces end up
with the same shape.

`values_mode = 'freeform'`, `suggest_saved = 1` is exactly what every
property does today, so no property changes behaviour on upgrade. It also
un-constrains `author`, which is the correct outcome: nobody declared it
constrained.

A definition's existing direct children are **left where they are, as
ordinary children**. They are no longer options — nothing is an option
unless it is inside an `Options` container. That is what makes the trap
unreachable; no guard has to hold the line.

### The `Options` container

A real block with `:KIND: options` (decision #8), created when the user
sets `Values · Fixed options`. `resolveOptions` reads *its* children,
with the same three-way source dispatch it has today (a `search`-kind
child contributes its results, a child with children contributes them, a
leaf contributes itself).

`:KIND:` already earns a block a stable `:ID:` in the serializer's
ten-way disjunction, so the container persists without a new rule. **What
needs amending is the prose**: CLAUDE.md's serialization rules list four
conditions for a property drawer and the code enforces ten. That gap
predates this stage; this stage should close it for `:KIND:` at least,
since decision #8 depends on it.

---

## Decided 2026-09-22 — Fixed → Freeform keeps the container

Of the three readings — keep it inert, hide it, or warn and delete — the
first was chosen. "Options only appear when the flag is set" is satisfied
by never *creating* the container until Fixed is chosen; a container that
exists because the user built it should not vanish from the outline.

So going back to freeform stops the list being enforced and leaves it
standing, and choosing Fixed again finds it intact. Nothing is hidden and
nothing is destroyed.

### The Fixed + Suggest list

The same reasoning settles the composition: options first,
then saved values not already among them, visually separated. Picking a
saved value that is not an option is allowed and does not add it to
Options — the alternative is a "fixed" property that silently grows its
own option list, which is the inference trap coming back through the
value editor.

---

## Tests owed

The no-data-loss standard applies — this stage touches storage, so it
owes the same shape as `org-sync/tag-schema-roundtrip.test.ts` and
`org-sync/property-options-roundtrip.test.ts`:

- `:VALUES:` and `:SUGGEST:` survive a load → serialize → load cycle,
  byte-stably.
- A definition with no keys loads as freeform + suggest, and writing it
  back does not invent the keys on every definition in the file.
- An `Options` container keeps its `:KIND:` and its children across the
  cycle, including a `search`-kind option source.
- `resolveOptions` returns nothing for a definition whose children are
  not in an `Options` container — the regression test for the trap.
- Flipping Fixed → Freeform does not remove the container's blocks.

---

## Where this sits

- Closes roadmap **Part 1 Stage 3**'s "must also fix the inferred-options
  trap", and supersedes its `options?: string[]` / `options TEXT` design:
  options are blocks, the declaration is a drawer key.
- Prerequisite for decision #6's synthesised rows at stage 6 — those
  render `Values` and `Suggest saved` alongside `Type` and `Multi`.
- `docs/archive/fixes-and-improvements.md:218` ("no way to enter free content in
  value fields") is the user-facing report this answers; :219 narrows it
  to a separate defect (a value can hold a pill *or* text, never both)
  which stays out of scope.


---

## Which types the declarations bind on

Added 2026-09-22, after the first cut shipped with the flags on every type.

Both flags do the same kind of thing: put candidates in front of the user
while a value is being typed. That means something only where the values
are strings the user authors, drawn from an open set. Three kinds of type
fall outside it:

| | binds | why |
|---|---|---|
| `text` `number` `url` `location` | ✅ | a status, a rating out of five, one of the team's repos, one of the offices |
| `boolean` | ❌ | the type already defines its value set, and it is two. An Options container invites "Maybe" into a boolean, and a suggestion popup offers `true` beside the checkbox that says so |
| `date` | ❌ | drawn from a continuum through a picker. Date cells route to day-block clones, so the calendar is already the source of candidates |
| `image` `file` | ❌ | the value is a payload, not a member of a nameable set |

The two columns agree for every type today and are still two columns:
`image` is the plausibly asymmetric case — "an image you already attached"
is a reasonable suggestion list where an image *option set* is not — and
folding them into one flag now would have to be undone to say that.

### The declaration is stored even where it does not bind

Nothing is erased. A property declared `fixed` and then retyped to `date`
keeps `:VALUES: fixed` and keeps its `Options` container; the chips
disappear and nothing is enforced. Retyping back to `text` brings all of
it straight back.

That is the same rule as Fixed → Freeform, applied to a second kind of
setting change: **the container holds real user blocks, so enforcement is
what is conditional, never the data.** It also means the rule needs no
warning dialog and no migration — every transition is reversible.

The table lives in `packages/shared/src/types/property-capabilities.ts`
(rule §3 — both processes read one source) and is enforced in three
places: the chips are absent, the value editor does not constrain, and
`ensureOptionsContainer` does not fire.

## Shipped 2026-09-22

Landed as planned, with two things worth recording that the plan did not
anticipate:

- **The value editor reads the declaration from props, not from a hook.**
  `BlockProperty` already resolves `propertyType` and `propertyMulti` from
  the definition, so `propertyValuesMode` and `propertySuggestSaved` ride
  along the same way. Reading them through `usePropertyDefinitions` inside
  `PropertyValueOutlineItem` would have fetched every definition in the
  workspace once per value row, and again on every data-version bump.
- **`updatePropertyDefinition` became a patch.** It took
  `(id, name, propType, multi)` and every caller resent all four, so a chip
  that changed one field silently rewrote the rest — a hazard that only
  grows with each new field. It now takes a `PropertyDefinitionPatch`, and
  each chip names the one field it owns.

A related round-trip bug surfaced while verifying against the real
workspace and was fixed alongside: `parseHeadingTags` stripped **all**
trailing whitespace before a tag run, so `*** Ethan Sorel   :person:`
came back as `Ethan Sorel`. Two spaces are the delimiter; a third belongs
to the content. The first save after tagging a block whose content ended
in a space rewrote the user's heading, because SQLite held
`"Ethan Sorel "` and the file no longer did. Guarded by
`packages/org/src/heading-tags.test.ts`.

The org file is untouched by this stage: no existing definition departs
from the defaults, so no `:VALUES:` or `:SUGGEST:` line is written, and a
round trip of the real workspace is byte-identical to the one before it.
