# Plan: undo for everything this program touches

> Stage 9, the last of the tag & property outline program
> ([`tag-property-outline.md`](./tag-property-outline.md)), decision #11.
>
> Written 2026-09-24.

---

## The audit

Every mutating method on `LocalDataService`, against what actually records
a command. 39 mutations; 13 are auto-recorded by
`RecordedLocalDataService`, 8 more are recorded at the call site by a
`record*` helper because their inverse needs pre-state the decorator
cannot read.

That leaves 18. Most are out of scope for good reasons:

| Not recorded | Why that is right |
|---|---|
| `pinBlock` / `unpinBlock`, `saveGraphPositions`, `clearGraphPositions`, `peekToday` | View state, not content. Undo that moves the graph is undo the user did not ask for. |
| `executeSearchQuery`, `restoreBlock` | A read, and an inverse. |
| `renameTag` | Pre-existing, and explicitly deferred with a comment: it touches many blocks at once and predates this program. Out of scope, still true. |
| `addBlockProperty`, `removeBlockProperty`, `addSchemaProperty`, `removeSchemaProperty` | Legacy wrappers; the live paths are `setBlockProperty` and `add/removeTagProperty`, all recorded. |
| `movePlacement`, `removePlacement`, `removePropertyValue`, `reorderPropertyValues`, `rebindPropertyValueRef`, `convertToClone`, `reifyPlacementToWrapper`, `deleteTag` | Recorded at the call site by a helper. |

**Five are real gaps, and every one of them is a surface this program
built.** That is not a coincidence: the program added UI faster than it
added undo, which is exactly what decision #11 anticipated.

| Gap | Where the user meets it | Shipped in |
|---|---|---|
| `updatePropertyDefinition` | the Type / Multi / Values / Suggest saved rows | stages 2, 5 |
| `updateTagPropertyRequired` | the `required` word on a binding row | stage 6 |
| `reorderTagProperties` | dragging a field within a tag | stage 3 |
| `createPropertyDefinition` | typing a row under the Properties anchor | stage 3 |
| `deletePropertyDefinition` | deleting one | stage 3 |
| `bindTypedFieldRow` | typing a field name inside a tag's `Fields` | stage 3 |

## What each one needs

**Three reuse commands that already exist.**

- `deletePropertyDefinition` is one `INSERT INTO trash`. That is
  `trashBlock`, whose inverse is `restoreBlock`. Nothing new.
- `createPropertyDefinition` is the mirror: `createBlock`, whose undo
  trashes and whose redo restores.
- `bindTypedFieldRow` is compound — it may mint a definition, it replaces
  a placement in every `Fields` container holding the row, and it trashes
  the placeholder — but every piece is a command the store already
  inverts. Same shape as `deleteTag` in stage 8: the service returns a
  receipt naming what it did, and the caller pushes a batch.

**`createBlock`'s placement fields become optional.** Replay reads
`blockId` and nothing else — `undo` trashes, `redo` restores. The
placement id, parent and position are descriptive, and a property
definition's creation has no single placement to name. Making them
optional removes a lie rather than adding one.

**Three need a new command kind**, because they are value changes with no
existing inverse:

```ts
| { kind: 'updatePropertyDefinition'; id: string
    before: PropertyDefinitionPatch; after: PropertyDefinitionPatch }
| { kind: 'setTagPropertyRequired'; tag: string; propertyId: string
    before: boolean; after: boolean }
| { kind: 'reorderTagProperties'; tag: string; before: string[]; after: string[] }
```

All three follow `updateBlock`'s shape: carry both states, apply whichever
the direction asks for. The pre-state comes from the caller, which already
has it on screen — the hook holds the definition list, the required word
holds its own binding, the field list holds its own order.

## One thing undo will not put back

Declaring a property `fixed` creates its `Options` container. Undoing the
declaration returns `valuesMode` to `freeform` and **leaves the container
standing**, because that is what the forward path does when you set
`freeform` by hand: the container holds real user blocks, so it stays and
simply stops being enforced, and coming back finds the list intact
(`property-value-modes.md`).

So the undo is faithful to the *setting*, not to the container. The
alternative — undo trashing a container the user may have typed into — is
worse, and it is the reason the forward path behaves this way too. Written
down here because a reader of the command will otherwise expect symmetry.

## Tests

`history-store.test.ts` gains a case per new command: apply, undo, redo,
and assert the value at each step. The three reused commands are covered
by the existing `trashBlock` / `createBlock` cases, so what needs a test is
that the right command is pushed — asserted by inspecting the batch.

End-to-end, in `e2e/undo-coverage.spec.ts`: change a property's type from
the settings row, Cmd+Z, and see the chip go back. That is the gesture
decision #11 was written for, and the one a unit test cannot see.

## Acceptance

- Every mutation reachable from a surface this program built is undoable,
  or listed above with a reason.
- Cmd+Z after changing a property's type, toggling `required`, reordering
  a tag's fields, or naming a field restores the previous state.
