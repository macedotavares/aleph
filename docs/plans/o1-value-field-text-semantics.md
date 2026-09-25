# O1 — Value-field text semantics restored

Roadmap: Part 3, Stage O1 (S). Source items:
`docs/archive/fixes-and-improvements.md` [215], [216], [218].

Ships as its own PR.

---

## Why

Adding preset options to properties was implemented by overloading the
existing `text` type rather than introducing a new one. The result is
that `text` properties can silently stop accepting free content.

**Mechanism** (`PropertyValueOutlineItem.tsx:531–566`):

```
const { options: resolvedOptions } = useResolvedOptions(...)
const optionsConstrained = resolvedOptions.length > 0
```

`resolveOptions` (`lib/property-options.ts`) treats **the property def's
child placements as the option set** — a def with children has options,
one without doesn't. So a `text` property becomes a constrained picker
purely as a side effect of its def acquiring children, with no way to
declare the intent either way and no way back.

## Scope

**In:**
1. `text` accepts free content again — create or link nodes exactly as a
   normal outline row does [216].
2. Properties panel expands by default when a node expands; an explicit
   user choice persists after that [218].

**Out — deliberately:**
- The select/multi-select property type. That is **Part 1 Stage 3**,
  which already has a plan slot, a schema migration and a hard prereq
  (O5's org serialization). O1 must not pre-empt it. O1 removes the
  *accidental* enum; Stage 3 adds the *intentional* one.

## Step 0 — Reproduce first, then change code

I have read the mechanism but **not** confirmed what ultimately blocks a
free-text commit. Reading `optionsConstrained`, it only filters the
popup's candidate list — the comment claims "the autocomplete UX is
identical; only the candidate list changes". If that were the whole
story, typing free text would still save on blur.

So something else finishes the job. Candidates, in order of suspicion:
- `handleBlur`'s sole-link → clone ladder rebinding the value to an
  option instead of keeping the typed text
- the suggest popup capturing Enter (`suggestNavigated` gate,
  `:690–700`) before `handleEnter` can commit
- `applySuggestion` → `rebindPropertyValueRef` firing on selection when
  the user meant to keep their own text

**Do not write the fix until a failing case is reproduced and the exact
blocking line identified.** This surface has already cost one session to
guess-driven iteration; instrument it the way the popover placement was
instrumented rather than reasoning from the source alone.

## Proposed change (pending Step 0)

Make a def's resolved options **advisory for `text`, never binding**:

- Merge resolved options into the ambient suggestion list rather than
  replacing it, so an existing option set still surfaces as suggestions
- Drop `optionsConstrained` as a *gate*; keep it only as a ranking hint
  (options first, ambient matches after)
- Typed content always commits, whether or not it matches an option

This is preferred over simply not consulting `resolveOptions` for
`text`, which would make today's option sets vanish from the UI until
Stage 3 lands. Advisory keeps them visible and loses nothing.

## Panel default state [218]

`BlockPropertiesSection` uses `useBlockCollapse(collapseKey)`, which
currently defaults to collapsed. Needs: default **expanded**, with an
explicit user toggle persisting per the existing collapse-key scheme.
Check whether `useBlockCollapse` can express "default open" without a
stored entry — if it can't, that's the actual work here, and it should
stay a general capability of the hook rather than a special case wired
into the properties panel.

## Verification

- Type free text into a value field on an untagged node **and** on one
  whose property def has children; reload; both survive
- A def with children still offers those children as suggestions, and
  picking one still rebinds (clone semantics preserved)
- Multi-value: Enter inside a value still grows a sibling rather than
  being eaten by the suggest popup
- Expand a node with properties → panel open; collapse it, expand a
  different node → the choice persisted
- Round-trip the org file and confirm no drawer noise appears

## Risks

- `rebindPropertyValueRef` is the clone-semantics path; loosening the
  gate around it risks *losing* intentional rebinds. Cover both
  directions in verification.
- Enter-key routing between suggest, mention, tag and `handleEnter` is
  already subtle (`:674–712`). Changing one arm of that ladder without
  the others is how the multi-value grow path regressed before.

## Follow-on

Nothing in O1 unblocks a later stage; the queue continues at **O2**
(popover & picker consolidation) regardless of how O1 lands.
