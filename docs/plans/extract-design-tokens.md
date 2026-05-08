# Plan: Extract design tokens (D0)

## Context

First concrete step in the design-system workstream tracked at
`docs/design-system.md`. Foundational — unblocks every primitive
consolidation that follows (D1 `<Chip>`, D2 `<EmptyState>`, etc.).

Goal: turn the de facto visual system into named tokens so the rest
of the system has explicit shared building blocks instead of magic
hex codes scattered across stylesheets.

---

## Goal

After this PR:

1. A single tokens file: `packages/desktop/src/styles/tokens.css`
   defining ~40–60 CSS variables grouped by category (colors,
   spacing, radii, typography).
2. `outliner.css` (and any other style files) use `var(--token)`
   references in place of hardcoded values where the value matches a
   token's intent.
3. Inline `style={{...}}` values that map to tokens migrate to
   className-driven styles where it's a small change; the rest are
   inventoried as follow-up work.
4. The "Token layers" section of `docs/design-system.md` populated
   with the actual token names and statuses flipped from ⚪ to ✅.

---

## Token design

Names should survive — pick semantic over literal. Prefer
`--color-accent` over `--color-indigo`; prefer `--space-3` over
`--space-tight`.

### Colors (proposed)

```
/* Brand / accent */
--color-accent:       #4f46e5;
--color-accent-hover: #6366f1;
--color-accent-deep:  #4338ca;

/* Tinted surfaces */
--color-tint:         #eef2ff;  /* default chip / pill bg */
--color-tint-hover:   #e0e7ff;
--color-tint-strong:  #ddd6fe;
--color-tint-faint:   #f5f3ff;
--color-border-focus: #c7d2fe;

/* Warning */
--color-warning-bg:   #fef3c7;
--color-warning-text: #92400e;

/* Text */
--color-text:         #111;
--color-text-2:       #333;
--color-text-muted:   #6b7280;
--color-text-subdued: #9ca3af;
--color-text-faint:   #aaa;  /* placeholder / hint text */

/* Surfaces */
--color-bg:           #fff;
--color-surface-2:    #f3f4f6;  /* trashed / disabled background */

/* Borders */
--color-border:       #e5e7eb;
--color-border-soft:  #d1d5db;

/* Status */
--color-error:        #c0392b;
```

### Spacing

```
--space-1: 2px;
--space-2: 4px;
--space-3: 6px;
--space-4: 8px;
--space-5: 12px;
--space-6: 16px;
--space-7: 24px;
--space-8: 32px;
--space-gutter: 28px;  /* outliner-specific */
```

### Radii

```
--radius-input: 4px;
--radius-chip:  3px;
--radius-pill:  12px;
```

### Typography

```
--text-xs:   11px;
--text-sm:   12px;
--text-base: 13px;
--text-md:   16px;
--text-xl:   28px;

--weight-normal: 400;
--weight-bold:   600;

--leading-tight: 1.4;
```

These are starter sets — the inventory pass below will reveal
anything missed.

---

## Phasing

Three steps, all in one PR.

### Step 1 — Inventory pass (S)

Read `packages/desktop/src/styles/outliner.css` and any other
stylesheets. Cross-reference with the existing audit in
`docs/design-system.md` ("Token layers" tables). Flag any magic
number that doesn't fit the proposed scale and decide: extend the
scale or fold it into the nearest existing token.

Output: a finalized token list (probably close to the proposed sets
above ± a few additions).

### Step 2 — Define `tokens.css` (S)

Create `packages/desktop/src/styles/tokens.css` exposing tokens via
`:root`. Import it once at the top of the existing global stylesheet
chain (likely from `App.tsx` or wherever `outliner.css` is imported
today — verify on first read).

```css
:root {
  --color-accent: #4f46e5;
  /* … */
}
```

### Step 3 — Replace magic numbers in stylesheets (M)

Sed-replace each magic number in `outliner.css` (and any other style
files) with the appropriate `var(--…)`. Watch for:
- Values used in unusual contexts (e.g. `box-shadow` rgba with
  hardcoded indigo) — translate via `color-mix()` or accept a
  one-off until that primitive is touched again.
- Compound values like `rgba(99,102,241,0.15)` — deserve their own
  token (`--color-accent-glow` or similar) rather than partial
  replacement.

### Step 4 — Inline styles audit (S)

Grep for `style={{...}}` in `.tsx` files. Catalog values that map
to tokens. Migrate the trivial ones (single-property inline styles).
Inventory the rest in `docs/design-system.md` under "Duplicates
inventory" so they get touched in future passes.

### Step 5 — Document (S)

Populate `docs/design-system.md`:
- Mark each token category ✅ extracted.
- Move recurring-value tables into a "Tokens" reference section with
  the actual variable names.
- Update the "Last full inventory" date.

---

## Files most touched

New:
- `packages/desktop/src/styles/tokens.css`

Touched:
- `packages/desktop/src/styles/outliner.css` — many `var()`
  replacements; structure unchanged.
- Wherever `outliner.css` is imported — add a `tokens.css` import
  before it (so cascade order is right and tokens are defined
  before consumed).
- `docs/design-system.md` — populate Tokens section with concrete
  names + statuses.

Possibly touched:
- A handful of `.tsx` files with inline-style migrations.

---

## Verification

- `pnpm -r typecheck` clean.
- `cargo check` clean (no Rust changes expected).
- Manual visual scan of the major surfaces in dev (`pnpm tauri dev`):
  outliner, hoist title, references panel, search clause editor,
  TagView schema, property cells (date pill, number editor, boolean
  checkbox), tag chips, calendar tree.
- Visual regression: nothing should change. Any visible difference
  means the token consolidation revealed a pre-existing
  inconsistency. Decide case-by-case: keep the new token-driven
  consistent value, or restore the old idiosyncratic value if it
  was load-bearing.

---

## Risks

- **Compound colors.** Borders / shadows that combine accent + alpha
  (`rgba(99,102,241,0.15)`) won't sed-replace cleanly. Either
  introduce dedicated tokens for them or accept a one-off.
- **Inline styles.** Easy to miss. The grep pass in Step 4 must be
  thorough.
- **Token-name regret.** Picking too narrow a name (`--color-tag-bg`)
  is the worst outcome — locks the token to one use. Prefer
  semantic-but-generic names; adjust as primitive consolidation
  reveals what they're really for.

---

## Out of scope

- Component primitives (`<Chip>`, `<Button>`, etc.) — those are D1+.
- Dark mode token variants — post-MVP per `SPEC.md`.
- A Storybook or documented playground — defer until primitives
  exist to put in it.

---

## Estimated effort

Single focused PR, S–M total. Step 3 is the bulk; the rest are
quick.
