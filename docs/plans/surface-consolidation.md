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

## The work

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
