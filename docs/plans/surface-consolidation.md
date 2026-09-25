# Plan: one definition of a floating surface

> Design-system **D16**. Listed in the roadmap as its own workstream item so
> "what's next" finds it.

---

## The problem, concretely

Ten rules across three stylesheets each declare their own background,
border and shadow for a floating panel:

```
outliner.css   .block-context-menu  .mention-autocomplete  .calendar-date-picker
               .search-clause-suggestions  .global-search-modal
               .outliner-dnd-ghost  .clone-edit-warning  .workspace-setup-card
graph.css      .graph-tooltip  .graph-controls
primitives.css .property-tray, .app-menu        (the legacy membership list)
```

They use three different names for the same two colours —
`--color-bg` is *defined as* `var(--surface)`, and `--color-border-soft`
is *defined as* `var(--rule)`. So most of the divergence is textual, and
most of the consolidation changes no pixel at all.

What it costs is not looks. It is that nothing owns the answer to "what
does a floating panel look like", so:

- **A panel can end up with no surface.** `.settings-popover` shipped
  with `min-width` and `padding` and nothing else, and rendered as bare
  text over the outline. It was missing from a hand-maintained selector
  list that nobody could have known to check.
- **That list was itself fiction.** Three of its seven selectors matched
  no element in the app; a fourth was a stale name for a class that
  paints itself elsewhere.
- **Values drift silently.** `.calendar-date-picker` asks for an 8px
  radius and was rendering at 10px, because the legacy list loads later
  and won. `.mention-autocomplete` asks for `--radius-lg` and was
  getting `--radius-md`. Nobody chose either of those.

## The mechanism, already in place

`:where(.overlay-surface)` in `primitives.css` paints and stacks a
floating surface. Zero specificity, so any class that sets a property
itself still wins. `ContextMenu` and `PortaledAutocomplete` apply it to
everything they render, so a portalled overlay cannot be unpainted.

**`src/styles/surface-ratchet.test.ts` is what keeps this from rotting.**
It fails when a rule declares both a background and a box-shadow unless
that selector is on an explicit list, and it fails *again* if the list
names something that no longer paints anything. The list can shrink. It
cannot grow without someone deliberately writing down why the floor
cannot serve their case.

That test is the durable part of this plan. The consolidation below is
the backlog it measures.

## What the audit found (2026-09-24)

Nine candidates, one agent each, every plan adversarially verified against
the stylesheets. The headline: **most of them were never duplicates.**

**Four were, and are done.** `.block-context-menu`,
`.search-clause-suggestions`, `.mention-autocomplete` and
`.calendar-date-picker` each declared the floor's own background, border
and shadow under alias token names. Deleted; each keeps only its real
difference (a 14px or 8px radius, a layer). Pixel-identical, and pinned
by computed-style assertions in `e2e/overlay-surface.spec.ts`.

**Three differ on purpose, and should be left alone.**

| Surface | Why it is not debt |
|---|---|
| `.graph-controls`, `.clone-edit-warning` | Frosted glass: `--glass-strong` is `color-mix(in srgb, var(--surface) 94%, transparent)` paired with a `backdrop-filter`. The floor's opaque `--surface` would stop the graph showing through. |
| `.graph-tooltip` | An inverted tooltip — dark on light, light on dark. Four of the five floor properties would change it. |
| `.outliner-dnd-ghost` | A dragged row: accent-tinted border, and the floor's entry animation would re-fire as it moves. |

**Two are not floating surfaces at all** — `.workspace-setup-card` (an
in-flow card, 14px corners) and `.property-tray` (an inline row in the
properties section).

## What is actually left

1. **`.global-search-modal`** — its background, border and radius are the
   floor's values and could go. Its `--shadow-lg` must stay: a modal is
   lifted higher than a popover. The blocker is that the floor also
   carries `aleph-pop` with a top-left origin, which on a viewport-centred
   560px dialog reads as a lurch in from the corner. **A design call, not
   a refactor** — decide whether the search dialog should animate in, and
   with what origin.
2. ~~**`.property-tray`**~~ — resolved 2026-09-25. Asked, and the answer
   was a bare chip row: no card, the chips' left edge on the property
   table's, the same look as the search panel's `+ Tag / + Property` row.
   It left the legacy list, which now holds only `.app-menu`.
3. **`.workspace-setup-card`** — in-flow, 14px corners against the floor's
   10px. Low value; listed for completeness.

Everything else on the old work-list was either finished or was never
work. The ratchet's allow-list now says which is which, per entry.

## The original framing, for the record

Per surface, in rough order of safety:

1. **Pixel-identical first.** A surface whose background and border
   resolve to exactly what the floor gives: add `overlay-surface`, delete
   those two declarations, keep its radius / shadow / z-index if they
   differ. No visual change; verified by comparing computed style before
   and after in `e2e/overlay-surface.spec.ts`.
2. **Restore-intent second.** Where the legacy list was overriding a
   surface's own rule (the picker's radius, the mention popup's border),
   consolidation restores what the stylesheet already asks for. It is
   visible, so call it out. Nobody is choosing a new look here.
3. **`.property-tray` last, and separately.** It is an inline flow row
   that has been taking a floating surface and a pop animation from the
   legacy list. Removing it is a genuine design decision about how that
   tray should look. Ask before touching it.

## Done when

- `surface-ratchet.test.ts`'s allow-list contains only
  `:where(.overlay-surface)` and the handful of things that legitimately
  carry a shadow without being panels (the drop indicator, the toggle
  knob, the sidebar).
- Every floating panel gets background, border and stacking from the
  floor, and declares only its own deltas.
- `e2e/overlay-surface.spec.ts` asserts computed style for each one, so
  "it still looks right" is a test rather than a memory.
