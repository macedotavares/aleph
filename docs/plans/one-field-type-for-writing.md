# One type for writing in a field (backlog, Properties & tags)

Planned 2026-11-24 by the planner (fable, high), from your answer of the same day: hold the Node work and plan the merge. **Answered 2026-11-24 (section 6); the plan went to the user the same day (Ask first), with the nine calls in section 2 open to overturn.** Paths are relative to the repo root. Examples are invented.

Your words, filing it: "what would one allow me to do that the other wouldn't? and what do i gain from the separation? Above all, I'm worried that something changing a field type can end up silently putting nodes in the library."

## 1. Goal and non-goals

**Goal.** Writing in a field is one type, Free. What a Free field's cells take is its Values choice: Freeform, Fixed options, or Nodes. The Search result type goes.

What you see:

- **The Type menu** lists Free, Number, Date, Boolean.
- **The Values row** of a Free field lists three choices. A Number field keeps two, Freeform and Fixed options.

| Values | What a cell takes | A name that matches nothing |
|---|---|---|
| Freeform | Anything a row holds: words, mentions, links, pictures. A value that is one mention is a pick of that node. | Stays as you typed it, a node that lives in its field. |
| Fixed options | One of the options you list under the field. | Offered as `Add "…" to options`. |
| Nodes | A node: one its search finds, or any node while the search is empty. | Offered as `New "…"`. With a search that asks for a tag, `New #tag "…"`. With a search that asks for something else, nothing is offered. |

- **Choosing Nodes** writes an empty search under the field and opens it, as choosing Search result did. The search is optional: empty, any node fits.
- **A node made in a Nodes cell lives in its field.** `New "Mercury"` makes a node whose one place is that value. The Library gains nothing. The value's bullet is round and its text is the node's name: typing renames it. A second row that picks it makes it a clone in both, with the diamond. `New #project "Mercury"` makes a tagged node as today, and the Library lists it as it lists every tagged node.
- **The other side.** "Listed on the value as" and the part-of switch show on every Free field, whatever its Values choice, and on a Number field with fixed options as today. A value counts for the other side and for part-of when it names the node itself: a pick, an option, or a Freeform value that is one mention. A value with words beside a mention ("with Ana, against Rui") stays under References, "Appears as".
- **In a search**, "This node" and "This node's parent" are offered for every Free field.
- **The bullet** of a field whose values are nodes is Free's.
- **In the file**, such a field writes `:TYPE: free` and `:VALUES: nodes`, with its search as a heading under it, as today.

**Non-goals.**
- Drawing the search nested under the Values row, and the Options list under "Values · Fixed options". That is the parked item, built after this one (section 7).
- Fixed options keep today's behaviour everywhere, a value left from before the field was fixed included.
- A pasted link in a Nodes cell with an empty search is dropped when the cell is left, as today.
- Copying a row (Duplicate, a paste, a template's copy) copies the nodes that live in its fields, as today.
- A value written in a file outside Aleph loads as written, in any field.
- Tab and Shift+Tab among a field's values, and `docs/plans/value-link-rows.md` (planned, not built).
- No reader for `:TYPE: search-result` in the product. Your files are converted once, by a script (your rule: no product code for development-stage files).
- No index migration: `values_mode` is a text column with no check.
- No `pnpm efficiency` run: the change adds no read or write path, nothing per row and nothing per write.

**States and motion** (CLAUDE.md, Before Writing Any Code, step 6). Nothing new is drawn, and no new mark sits beside text.

| Surface | States | Motion |
|---|---|---|
| Type row | Four choices in the existing popover. | The popover's own. |
| Values row | Two or three choices by type. A stored choice that doesn't apply to the type shows as Freeform. | The popover's own. Rows that come and go with the choice (Suggest saved, Default) change at once, as they do today with the type. |
| The search under a field | Written with the choice, empty, opened. Kept when the choice changes back. | Arrives as any new row does (D43). |
| A Nodes cell, empty | Its list: the nodes edited last (empty search), or the search's results. | The existing list. |
| A Nodes cell, typing a new value | Matches; `New "…"` first when nothing matches; nodes outside a tag search marked `+ #tag`. Enter picks the highlighted row. Leaving without a pick drops the text. | None. |
| A value that is its node's only place | Round bullet, the node's name. Typing renames. The list shows; a row is picked by ↑ ↓ then Enter, or a click. | The swap to another node is at once. |
| A value whose node is held elsewhere | Pill with the diamond. Typing starts a new pick, and the old one returns if the edit ends without one. | None new. |
| A field's bullet | Free's glyph. | None (D30). |

## 2. Decisions already made

1. **The Values choice is `nodes` in the code and the file** (`ValuesMode = 'freeform' | 'fixed' | 'nodes'`, `:VALUES: nodes`). Reason: `:VALUES: fixed` is there already, and Emacs reads `nodes` as plainly as `fixed`.
2. **Its label is one constant**, `VALUES_MODE_LABELS.nodes` in `src/lib/property-type-labels.ts`, holding your answer to question 1 ("Nodes" in this plan's text). Reason: the answer changes one line.
3. **Only Free takes Nodes.** A `nodes` choice stored on another type is kept and reads as Freeform (`effectiveValuesMode`). Reason: the clash of 2026-09-29 (Number with picked nodes read as numbers) came from offering it on every type.
4. **`PrimitiveType` loses `'search-result'`.** A file that still says it loads as any unknown type does: kept as written, working as Free. Reason: no product code for old files.
5. **The search is the definition's search-node children, read while Values is Nodes.** Under another choice they are ordinary rows, and coming back finds them. Reason: today's storage, unchanged.
6. **Choosing Nodes writes the empty search once, in the same undo step** (`setValuesMode`). Reason: your answer of 2026-10-13 for the type, carried over.
7. **Suggest saved and Default don't show for Nodes.** Reason: the search says what is offered, and Search result showed neither.
8. **The settings rows keep their order.** Reason: the parked nesting item decides where things sit.
9. **The other side's rows show on every Free field, and on fixed options** (`relationsApply`). Reason: a Freeform value that is one mention names its node as a pick does, and the reads were never tied to the type.
10. **The other side lists a holder whose value names the node itself** (`HolderRef.direct`). A value that mentions it beside words goes to "Appears as". Part-of already reads direct values alone. Reason: your word in the item.
11. **A search's "is this node" keeps matching a value with words beside a mention.** Reason: O5's built decision; a search finds, and the other side names a relation.
12. **`New "…"` with an empty search makes a node with no row and no Library entry**, as a Freeform value is made. Reason: your rule of 2026-11-14, a value is a place. Measured: such a node is found by the cell's search, shared by id in the drawers, kept across a reload, and sent to the Trash with its last value.
13. **`New #tag "…"` is unchanged.** Reason: the row names the tag, and the Library lists every tagged node by its own rule.
14. **In a Nodes cell, a value entered with text in it that is its node's only place is edited as a Freeform value is** (`renaming`): typing renames, leaving keeps it, Enter adds a sibling on a Multiple field, a list row is picked by the arrows or a click. Reason: your decision 8 of 2026-11-19, and today's blur removes such a value.
15. **Fill from the parent shares the parent's node in a Nodes field.** Reason: a copy would make a second node of the same name, which a pick-only field exists to prevent.
16. **A Default is left unapplied while Values is Nodes.** Reason: a typed default would write text into a pick-only field; a setting that doesn't apply is kept.
17. **Outside ops refuse text for a Nodes field.** Reason: `addFieldValue` writes any text as a new node today, the way a pick-only field gained duplicates.
18. **The bullet draws the type**: Free's glyph, and `field-search-result` goes. Reason: one rule, and your answer to question 3 if it is A. If it is B, this plan still ships A and B is filed as its own item.
19. **`LOAD_VERSION` rises by one** (27 if main holds 26), and the corpus gains a field with `:VALUES: nodes`. Reason: a load now reads a word it read as freeform.
20. **No new walk op.** One scenario joins `SCENARIOS`, which ten held tests run. Reason: a new op reshuffles every seed's walk.
21. **Renames, for no orphaned names:** `services/search-result-sources.ts` becomes `services/node-sources.ts`; `e2e/search-result.spec.ts` becomes `e2e/values-nodes.spec.ts`. The channel `create_source_search` keeps its name.
22. **The phone works unchanged.** Three lines of it name the old type and are tidied. No snapshot version change.
23. **Two commits, Part 1 then Part 2, no version bump and no tag.** Reason: a backlog item, each part leaving the app whole.
24. **The conversion is a one-off script in the scratchpad, never committed.** The executor runs its dry run. The `--write` run is the main session's, with you.

## 3. Ordered steps

Don't run `pnpm backlog`, don't tick the item, don't package into `release/`, don't touch your running Aleph or the workspace folder. Those are the main session's.

### Part 1. One type

**Step 0. Worktree.**
- From the repo root: `git worktree add .claude/worktrees/one-field-type -b claude/one-field-type main`, then inside it `bash packages/desktop/scripts/worktree-deps.sh`.
- Copy this plan file into the worktree if it isn't there. It goes in the first commit.
- Check: `git status` is clean, and `git log -1` is main's last commit. If main's checkout shows uncommitted changes to `packages/desktop/electron/main/services/blocks.ts`, another agent is mid-work: stop and report.

**Step 1. Shared types.**
- `packages/shared/src/types/block.ts`:
  - `PrimitiveType`: remove `| 'search-result'`. Rewrite its comment's last sentence: "A field whose values are nodes is Free with `:VALUES: nodes` (docs/plans/one-field-type-for-writing.md)."
  - `ValuesMode`: `'freeform' | 'fixed' | 'nodes'`. Add to its comment: "`nodes`: only a node, one the definition's search finds, or any node while it has no search that asks for something."
  - `PropertyDefinition.sourceTag`, `hasSource`, and `BlockProperty.propertySourceTag`, `propertyHasSource`: in each comment, "For `search-result`" becomes "For Values · nodes".
- `packages/shared/src/types/property-capabilities.ts`:
  - `PropertyTypeCapabilities` gains `/** May its cells take only nodes? */ nodes: boolean`.
  - The table: `free: { options: true, suggestions: true, nodes: true }`, `number: { options: true, suggestions: true, nodes: false }`, `boolean` and `date` with `nodes: false`. Remove the `'search-result'` entry. In the header comment, replace the "A search is the value set" bullet with: "**The cell takes only nodes.** Values · nodes on a Free field: its candidates are its search's results."
  - Add, after `suggestionsApply`:
    ```ts
    /** May the field's cells take only nodes? */
    export function nodesApply(type: PrimitiveType | undefined): boolean {
      return capabilitiesFor(type).nodes
    }

    /** `:VALUES:` as the file and the index hold it: a word this build doesn't know reads as freeform. */
    export function readValuesMode(raw: string | null | undefined): ValuesMode {
      return raw === 'fixed' || raw === 'nodes' ? raw : 'freeform'
    }

    /** The Values choice that binds on this type: one stored that doesn't apply is kept, and reads as freeform. */
    export function effectiveValuesMode(type: PrimitiveType | undefined, mode: ValuesMode | undefined): ValuesMode {
      if (mode === 'fixed' && optionsApply(type)) return 'fixed'
      if (mode === 'nodes' && nodesApply(type)) return 'nodes'
      return 'freeform'
    }

    /** A field whose cells take only nodes. */
    export function picksNodes(type: PrimitiveType | undefined, mode: ValuesMode | undefined): boolean {
      return effectiveValuesMode(type, mode) === 'nodes'
    }

    /** A field whose values can be nodes that list what points at them: Free, where a value that is one mention names its node, and fixed options, which are nodes. */
    export function relationsApply(type: PrimitiveType | undefined, mode: ValuesMode | undefined): boolean {
      return nodesApply(type) || effectiveValuesMode(type, mode) === 'fixed'
    }
    ```
  - `suggestionsApply(type, mode?: ValuesMode)` returns `capabilitiesFor(type).suggestions && !picksNodes(type, mode)`.
  - `keepsOnlyAPick(type, mode)` returns `effectiveValuesMode(type, mode) !== 'freeform'`.
- `packages/shared/src/snapshot-format.ts`: `TYPES` loses `'search-result'`.
- Check: `pnpm -C packages/shared typecheck` is clean.

**Step 2. The file.**
- `packages/org/src/serialize.ts`, `renderDefinition`: after the `:VALUES: fixed` line add `else if (def.valuesMode === 'nodes') out.push(':VALUES: nodes\n')`.
- `packages/org/src/tag-field-settings.test.ts`: its fixture's `:TYPE: search-result` becomes `:TYPE: free` followed by `:VALUES: nodes` after its `:MULTI:` line (right after `:TYPE:` when it has none). Update any expected text the same way.
- `packages/desktop/electron/main/org-sync/load.ts`: `const valuesMode = readValuesMode(block.propValuesMode)`, imported from `@aleph/shared`. Update the comment: an unknown `:VALUES:` reads as freeform.
- `packages/desktop/electron/main/services/blocks.ts`, `readDeclaration`: `valuesMode: readValuesMode(row[at] as string)`.
- `packages/desktop/electron/main/org-sync/corpus/workspace/properties.org`: add at the end a field named `crew`, written as the serializer writes one (copy the drawer shape of the file's other fields; ids and stamps invented in the file's own style): `:TYPE: free`, `:MULTI: true`, `:VALUES: nodes`, and under it one heading with an empty title, `:KIND: search` and `:QUERY: {"filter":null}`.
- `packages/desktop/electron/main/org-sync/load-version.ts`: raise `LOAD_VERSION` by one.
- `packages/desktop/electron/main/org-sync/load-version.test.ts`: run it, record the digest it prints in `RECORDED` with the new version, and add to the comment: "Version 27 reads a field's `:VALUES: nodes`, which a load before it read as freeform (docs/plans/one-field-type-for-writing.md); the corpus's `crew`."
- Check: `pnpm -C packages/org typecheck` is clean; `pnpm -C packages/org exec vitest run src/tag-field-settings.test.ts` passes; in `packages/desktop`, `pnpm test:guarded electron/main/org-sync/load-version.test.ts` passes after the digest is recorded.

**Step 3. The main process.**
- `git mv packages/desktop/electron/main/services/search-result-sources.ts packages/desktop/electron/main/services/node-sources.ts`. In it:
  - `sourceOf(ctx, defId, type, mode: ValuesMode)`: its first line becomes `if (!picksNodes(type, mode)) return { hasSource: false, sourceTag: null }`.
  - Rewrite the header comment: the search of a field whose values are nodes; read while Values is nodes; choosing Nodes writes an empty search under the definition.
- `packages/desktop/electron/main/ipc/registry.ts`: the import becomes `import * as nodeSources from '../services/node-sources.js'`, and `create_source_search` calls `nodeSources.createSourceSearch`.
- `packages/desktop/electron/main/services/blocks.ts`:
  - the import of `sourceOf` from `./node-sources.js`;
  - `valueRowSource(ctx, defId, type, mode)` passes `mode` to `sourceOf`; its two callers in `getBlockProperties` pass `declaration.valuesMode`;
  - each other `sourceOf(…)` call (in `updatePropertyDefinition`, `getPropertyDefinitions`, `getPropertyDefinition`) passes the definition's `valuesMode` as its fourth argument. Don't touch `recentBlocks`.
- `packages/desktop/electron/main/services/field-mentions.ts`: `field.propertyType === 'search-result'` becomes `picksNodes(field.propertyType, field.propertyValuesMode)`; the `else if` becomes `effectiveValuesMode(field.propertyType, field.propertyValuesMode) === 'fixed' && …`. Its two comments say "a field whose values are nodes".
- `packages/desktop/electron/main/org-sync/snapshot.ts`: `TYPES` loses its `'search-result'` line.
- `packages/desktop/electron/main/services/placements.ts`:
  - `HolderRef` gains `/** The value names the block itself; false for a value that mentions it beside other words, and for a Date value covering a day. */ direct: boolean`.
  - `holderRefs`: the select list becomes `SELECT bp.key, bp.property_id, b.id, p.id, bpv.ref_block_id = ?`, with `blockId` added as the first bound value, and the map reads the fifth column as `direct: direct === 1`.
  - Add:
    ```ts
    /** The section each holder is listed under: its field's, when its value names the block itself. A value that mentions the block beside other words stays in References (docs/plans/one-field-type-for-writing.md). */
    function sectionsOf(ctx: Ctx, refs: readonly HolderRef[]): Array<string | null> {
      const names = holderSections(ctx.db, refs)
      return refs.map((r, i) => (r.direct ? (names[i] ?? null) : null))
    }
    ```
  - The three `holderSections(ctx.db, refs)` calls (`fieldPlaces`, `namedSections`, `getBlockReferences`) become `sectionsOf(ctx, refs)`.
- Check: Step 6's unit tests.

**Step 4. The window.**
- `packages/desktop/src/lib/property-type-labels.ts`: remove the `'search-result'` entry. Add:
  ```ts
  /** How a Values choice is named to the user. */
  export const VALUES_MODE_LABELS: Record<ValuesMode, string> = {
    freeform: 'Freeform',
    fixed: 'Fixed options',
    nodes: 'Nodes',
  }
  ```
  with your answer to question 1 in `nodes`.
- `packages/desktop/src/lib/property-options.ts`: `resolveOptions(propertyDefId, type, mode: ValuesMode | undefined)`; `const searchResult = …` becomes `const nodes = picksNodes(type, mode)` and is used where `searchResult` was. Rewrite the comment's first paragraph for Values · nodes.
- `packages/desktop/src/hooks/useResolvedOptions.ts`: `useResolvedOptions(propertyDefId, type, mode)`; a `const nodes = picksNodes(type, mode)` replaces the three `type === 'search-result'` tests; `mode` joins the effect's dependencies and both `resolveOptions` calls.
- `packages/desktop/src/lib/property-value-entries.ts`: `loadPropertyValueEntries(propertyId, type, mode)` passes `mode` on.
- `packages/desktop/src/services/property-picks.ts`: `optionNamedBy(defId, type, mode, content)` passes `mode` to `resolveOptions`. In `createTaggedAndPick`'s and `createNodeAndPick`'s comments, "a search result" becomes "a field whose values are nodes". `createNodeAndPick`'s body changes in Part 2.
- `packages/desktop/src/hooks/usePropertyDefinitions.ts`: remove `setType`. Add, and return in its place:
  ```ts
  // The Values choice, and for nodes its search: an empty search written under
  // the definition, whose panel opens to be filled. One undo step takes both
  // back (docs/plans/one-field-type-for-writing.md). Returns the search it
  // wrote, for the caller to open its row.
  const setValuesMode = useCallback(async (id: string, valuesMode: ValuesMode): Promise<BlockWithPlacement | null> => {
    return historyStore.batch(`property-values-${id}`, async () => {
      await update(id, { valuesMode })
      const made = valuesMode === 'nodes' ? await localDataService.createSourceSearch(id) : null
      if (made !== null) bump()
      return made
    }, id)
  }, [update, bump])
  ```
- `packages/desktop/src/components/PropertySettingsRows.tsx`:
  - `VALUES_CHOICES` is built from `VALUES_MODE_LABELS`, in the order freeform, fixed, nodes.
  - In `PropertySettingsRows`: `const mode = effectiveValuesMode(def.type, def.valuesMode)` and `const valuesChoices = caps.nodes ? VALUES_CHOICES : VALUES_CHOICES.filter((c) => c.value !== 'nodes')`.
  - The Type row's `onPick` becomes `(type) => patch({ type })`; remove its comment about the source search.
  - The other side's block shows when `relationsApply(def.type, def.valuesMode)`.
  - The Values row: `value={mode}`, `choices={valuesChoices}`, and
    ```tsx
    onPick={async (valuesMode) => {
      const made = await setValuesMode(propertyId, valuesMode)
      // A new row starts folded; open it, and its panel shows.
      if (made !== null) ensureExpanded(rowKeyFor({ placementId: made.placement.id })!)
    }}
    ```
  - Suggest saved shows when `suggestionsApply(def.type, def.valuesMode)`.
  - The Default row shows when `mode !== 'nodes' && def.setBy === null`, with `fixed={mode === 'fixed'}`. `DefaultRow`'s `useResolvedOptions` call passes `'fixed'` as the mode.
  - Update the comment above `caps`.
- `packages/desktop/src/components/PropertyValueOutlineItem.tsx`:
  - `const nodes = picksNodes(propertyType, propertyValuesMode)` replaces `searchResult` everywhere in the file (seven uses: `anyNode`, `offersOutside`, `offersNew`, `opensOnPress`, `addOption`, the create label, the `tag` spread).
  - `suggestSaved` uses `suggestionsApply(propertyType, propertyValuesMode)`.
  - `useResolvedOptions(…, propertyType, propertyValuesMode)` and `optionNamedBy(propertyDefId, propertyType, propertyValuesMode, content)`.
  - `typeMismatchLabel`: remove `case 'search-result':`.
  - In the file's comments, "a search result" becomes "a field whose values are nodes".
- `packages/desktop/src/components/SearchClauseRow.tsx`: remove `case 'search-result':` and its comment line in `opOptionsForType`; the value picker takes a `valuesMode` prop from `def?.valuesMode` and passes it to both `loadPropertyValueEntries` calls; "This node" is offered when `nodesApply(propType)`.
- `packages/desktop/src/components/BulletShape.tsx`: remove the `'field-search-result'` entry and its comment lines.
- Check: `pnpm -C packages/desktop typecheck` is clean. Every switch and record keyed by `PrimitiveType` names what is left to change.

**Step 5. The phone, three lines.**
- `packages/mobile/Aleph/Snapshot.swift`: the comment reads `` `free`, `number`, `date` or `boolean` ``.
- `packages/mobile/Aleph/Bullet.swift`: remove the `case "free":` line and make the default `default: line("square.on.circle")`, so a type the phone doesn't know draws Free's bullet, as the desktop's does.
- `packages/mobile/AlephTests/SearchTests.swift`: the fixture's `type: "search-result"` becomes `type: "free"`.
- Check: Verification, item 6.

**Step 6. Fixtures and tests.**
- **The rule for every fixture:** `:TYPE: search-result` becomes `:TYPE: free`, and `:VALUES: nodes` is added on the line after `:MULTI:` (after `:TYPE:` when the fixture has no `:MULTI:`). A saved-search value's `type: 'search-result'` becomes `type: 'free'`.
- Apply it in: `electron/main/services/field-mentions.test.ts`, `inverse-by-tag.test.ts`, `library-home.test.ts`, `part-of.test.ts`, `recent-blocks.test.ts`, `related.test.ts`, `search-candidates.test.ts`, `search-kept.test.ts`, `this-node.test.ts`, `value-labels.test.ts`, `electron/main/statement-scans.test.ts`, and the e2e specs `connect-trail`, `field-content-disc`, `field-mention`, `inverse-relations`, `keep-trail`, `library-home`, `link-portal`, `mention-recent`, `related-blocks`, `value-pick-focus`, `value-suggest-flicker` (all under `packages/desktop`).
- `electron/main/org-sync/options-from-search.test.ts`: its resolver reads `picksNodes(def.type, def.valuesMode)`; each `updatePropertyDefinition(ctx, GENRE, { type: 'search-result' })` becomes `{ valuesMode: 'nodes' }`.
- `electron/main/org-sync/property-value-modes.test.ts`: import from `../services/node-sources.js`; every `{ type: 'search-result' }` patch becomes `{ valuesMode: 'nodes' }`; expectations read `type: 'free'`, `valuesMode: 'nodes'` and the text `:TYPE: free\n:MULTI: …\n:VALUES: nodes\n`; the capability cases list `['boolean', 'date', 'free', 'number']` and gain: `nodesApply('free')` true, `nodesApply('number')` false, `effectiveValuesMode('number', 'nodes')` is `'freeform'`, `readValuesMode('tagged')` is `'freeform'`, `suggestionsApply('free', 'nodes')` false, `relationsApply('free', 'freeform')` true, `relationsApply('number', 'freeform')` false, `relationsApply('number', 'fixed')` true. Add: a `nodes` field retyped to Number and back keeps `:VALUES: nodes` in the file and its search under it.
- `src/lib/bullet-glyph.test.ts`: the `search-result` case becomes "a type this build doesn't know draws Free's glyph" with `fieldType: 'search-result' as PrimitiveType` expecting `'field-free'`.
- `electron/main/services/inverse-relations.test.ts`, new case, which fails before Step 3: a fixture with Wong on Home, "A film" holding `:director: Directed by [[id:WONG][Wong]]`, "Another film" holding `:director: [[id:WONG][Wong]]`, and `director` as `:TYPE: free`, `:MULTI: false`, `:INVERSE: Films`. `getInverseRelations(ctx, WONG)` gives one section, Films, listing "Another film" alone. `getBlockReferences(ctx, WONG, 50, 0, 50, 0, 50, 0, null).appearsAsProperty` has one group, the director field's, holding "A film".
- `electron/main/services/field-mentions.test.ts`, new case: a Free freeform field is offered for no node; the same field with `:VALUES: nodes` and no search is offered for any node.
- `packages/desktop/test-support/writer-workspace.ts`: import `createSourceSearch` from `../electron/main/services/node-sources.js` and `removeValue` from `../electron/main/services/value-removal.js`. Add to `SCENARIOS`, after the FD5 scenario:
  ```ts
  [
    'after a field takes nodes: its search written, a node made in its cell, picked by a second holder, renamed, and both values removed (2026-11-24)',
    (ctx, check) => {
      updatePropertyDefinition(ctx, DIRECTOR, { valuesMode: 'nodes' })
      check('Values turned to nodes')
      createSourceSearch(ctx, DIRECTOR)
      check('its empty search written under it')
      const made = createBlock(ctx, 'Wong', null, null, 'a0').block.id
      const first = addPropertyValue(ctx, { id: 'n1', blockId: STEP, propertyId: DIRECTOR }, 'Wong', made)
      check('a node made in the cell, living in its field')
      const second = addPropertyValue(ctx, { id: 'n2', blockId: PROJECT, propertyId: DIRECTOR }, 'Wong', made)
      check('picked by a second holder')
      updateBlock(ctx, made, 'Chen Ka-wing', null)
      check('renamed in its cell')
      removeValue(ctx, first.id, true)
      check('one value removed')
      removeValue(ctx, second.id, true)
      check('its last value removed, the node in the Trash')
      updatePropertyDefinition(ctx, DIRECTOR, { valuesMode: 'freeform' })
      check('Values back to freeform, the search kept')
    },
  ],
  ```
- `electron/main/org-sync/kept-index.test.ts`, new case "after a field takes nodes and a node made in its cell is picked twice": one session that makes a field with `createPropertyDefinition(ctx, 'crew', 'free', true)`, sets `{ valuesMode: 'nodes' }`, calls `createSourceSearch`, makes a node with no parent and adds it as a value on two of the fixture's rows. Expect `path` to be `'kept'` and `expectSame(kept, rebuilt)`.
- `git mv packages/desktop/e2e/search-result.spec.ts packages/desktop/e2e/values-nodes.spec.ts`. In it:
  - the `declaration` fixtures follow the rule above; a new `'text'`-style fixture is unchanged;
  - the first test becomes "Values · Nodes writes its search to build, lists what it finds, and survives a restart": open the field's settings; the Type row's popover lists exactly Free, Number, Date, Boolean; the Values row's popover lists Freeform, Fixed options, Nodes; pick Nodes; the file polls to hold `:TYPE: free`, `:VALUES: nodes` and a search heading under the field; the Values row reads Nodes; the rows labelled "Suggest saved" and "Default" are gone and "Listed on the value as" shows; the rest of the test as it was; one `Meta+z` takes the choice and the search back, `Meta+Shift+z` puts both again;
  - a helper `valuesRow(page)` beside `typeRow`, matching the row whose label is `Values`;
  - the other five tests keep their bodies with the fixtures converted. The test of a plain new name is rewritten in Part 2.
- `packages/desktop/e2e/field-defaults.spec.ts` line 247: the Type popover's expected items are Free, Number, Date, Boolean.
- `packages/desktop/e2e/inverse-relations.spec.ts`, new test "a Freeform field names its other side": a Free freeform field shows "Listed on the value as"; type `Films` and Enter; on the named node's page the Films section lists the holder whose value is one mention, and References' "Appears as" lists the holder whose value has words beside the mention.
- Check: `git grep -n "'search-result'\|TYPE: search-result\|\"search-result\"" -- packages` returns only the `bullet-glyph.test.ts` line above. Then Verification, items 1 to 5.

**Step 7. The documents.**
- `docs/spec.md`:
  - §5.3: remove the table's Search result row. In the Free row's last cell write "yes; Values can also be Nodes (§5.5)". After "treated as Free, its bullet Free's." add: "Search result was a type from 2026-09-29 to 2026-11-24, when it became Free's Values choice Nodes (`docs/plans/one-field-type-for-writing.md`)."
  - §5.5, the settings list: "**Values**: Freeform, Fixed options or, on a Free field, Nodes (default Freeform)." Replace "Values and Suggest saved show for Text and Number only; … Default not for a Search result." with: "Values shows for Free and Number, Suggest saved for both while Values isn't Nodes; Set by for a Date; Multi and Default not for a field set by a variable, and Default not while Values is Nodes. Listed on the value as and the part-of switch show for every Free field and for fixed options."
  - §5.5: replace the paragraph that starts "**Search result** (`:TYPE: search-result`)" with one that starts "**Nodes** (`:VALUES: nodes`, on a Free field) makes each value a node that the definition's search finds: its search-node children, read while Values is Nodes. Choosing Nodes writes an empty search under the definition with its panel open." and keeps the paragraph's remaining sentences, with "the type" read as "the choice".
  - In the next paragraph, "(Fixed options, Search result)" becomes "(Fixed options, Nodes)". In the Options container's paragraph, "which is Search result's job; a search result's own searches" becomes "which is Nodes' job; a Nodes field's own searches".
  - Where §5.5 or §7 describes inverse relations, add: "A holder is listed under the field's name when its value names the node itself: a pick, an option, or a value that is one mention. A value with words beside a mention stays under Appears as (2026-11-24)."
  - Every other line `grep -n "Search result\|search-result" docs/spec.md` returns is reworded the same way.
- `docs/plans/property-types.md`: a closing section "## Search result folded into Values (2026-11-24)" of five lines: your words, the three Values choices, `:VALUES: nodes`, and a pointer to this plan.
- One dated line pointing here in each of `docs/plans/part-of-and-inverse.md` (which fields show the two rows; which values count), `docs/plans/inverse-by-tag.md` (unchanged, and where its rows show), `docs/plans/fields.md` under FD1 (a field whose values are nodes) and `docs/plans/value-link-rows.md` section 2 ("Search result" there reads Values · Nodes).
- `docs/formats/snapshot-and-captures.md` line 38: the types are `free`, `number`, `date`, `boolean`.
- `docs/design-system.md`, D30: a dated sentence that the Search result glyph went with the type, and such a field draws Free's.
- `docs/roadmap.md` line 1594: "a field of type Search result" becomes "a field whose values are nodes".
- Check: `git diff --stat -- docs` names these files. Read the diff for the words your rules ban and for any name from the workspace.

**Step 8. Commit 1.** Run Verification, items 1 to 5. One commit on the worktree's branch: `feat(fields): one type for writing, Values · Nodes in place of the Search result type`. The body says in three sentences what changes on screen and in the file. End it with the attribution line your session gives. Don't push.

### Part 2. A node made in the cell lives in its field

**Step 9. `New "…"`.** `packages/desktop/src/services/property-picks.ts`, `createNodeAndPick`: the node is made with `localDataService.createBlock(text, null, null, generateKeyBetween(null, null))` in place of `createLinkTarget(text)`. Its comment becomes: "A new plain node named `text`, picked, as one undo step: a name typed into a field that takes any node. It lives in its field, as a value typed in a Freeform field does, and nothing is filed in the Library (your rule of 2026-11-14)." `createLinkTarget` stays: the @ menu calls it.

**Step 10. Renaming in a Nodes cell.** `packages/desktop/src/components/PropertyValueOutlineItem.tsx`:
- After `entered`, add:
  ```ts
  // A value that is its node's only place is the node (exact-clones.md,
  // decision 8): the cell's editor was entered holding its name, and no draft
  // stands over a pick. Typing renames it, and leaving keeps it, as in a
  // Freeform cell.
  const renaming = useCallback(
    () => nodes && entered.current !== null && entered.current.blockId === blockId && entered.current.content.trim() !== '' && !replacing.has(value.id),
    [nodes, blockId, value.id],
  )
  ```
- `handleBlur`: the fixed branch's test becomes `if (optionsConstrained && !renaming() && propertyDefId !== null && (edited.current || from))`. Add `renaming` to its dependencies.
- `onEditorFocus`: `if (optionsConstrained && !renaming()) untrackTextEdits(blockId)`, placed after `entered.current` is set, as it is.
- `enterPicks` becomes `optionsConstrained && typedName !== '' && !renaming()`.
- `applySuggestion`: `const constrained = optionsConstrained && !renaming()` at its top, used in place of `optionsConstrained` in the `prior` expression and in the `flushTextEdit` test. Add `renaming` to its dependencies.
- Check: Step 14's e2e tests.

**Step 11. Fill from the parent.** `packages/desktop/electron/main/services/field-from-parent.ts`:
- `fillFrom` reads `type, multi, values_mode` of the definition in one statement and sets `const shares = picksNodes(def.type, readValuesMode(def.values_mode))`.
- `ownRef(ctx, ref, now, shares, id?)` returns `ref` when `placed || shares`. Add to its comment: "In a field whose values are nodes the row names the parent's node itself."
- Test in `field-from-parent.test.ts`: a `nodes` field switched on, the parent holding a node made in its cell (no place); a tagged row Tabbed under it takes a value naming the same id; the undo's move back leaves the parent's value and the node out of the Trash; the redo names the same id again.

**Step 12. Defaults.** `packages/desktop/electron/main/services/field-defaults.ts`: the `def` statement also selects `values_mode`, `Def` gains it, and `defaultOf` returns null when `picksNodes(d.type, readValuesMode(d.values_mode))`. Test in `field-defaults.test.ts`: a Free field with the default `x`, turned to `nodes`: adding its tag writes no value; turned back to freeform, adding the tag to another row writes `x`.

**Step 13. Writing from outside.** `packages/desktop/electron/main/services/workspace-ops.ts`, `addFieldValue`: between the node branch and the `fixed` branch add
```ts
} else if (picksNodes(def.type, def.valuesMode)) {
  throw new Error(`“${given}” is text, and ${field} takes a node: give it by "ref"`)
```
In `packages/desktop/scripts/backlog.ts`'s header, the `field` op's `value` line gains: "refused by a field whose values are nodes, which takes a `ref`". New test file `electron/main/services/workspace-ops.test.ts`, with `inverse-relations.test.ts`'s fixture idiom: `addFieldValue` with text throws on a `nodes` field and writes no value; with `{ ref }` it writes the pick; with text on a freeform field it writes a value as before.

**Step 14. E2E, in `e2e/values-nodes.spec.ts`.**
- Rewrite "with no search, any node is a value…" as "with no search, a new name is a node that lives in its field": type `Mercury`, pick `New "Mercury"`; the Library's text holds no `Mercury` heading; Launch's drawer polls to match `:project: \[\[id:[^\]]+\]\[Mercury\]\]`; the value's bullet has no diamond; `Meta+z` empties the field.
- New, failing before Step 10: "a node made in a cell is renamed in place and kept": after `New "Mercury"`, click the value's editor, press End, type ` II`, click the page's title. The value is still there, and the drawer names the same id with the label `Mercury II`. `Meta+z` puts `Mercury` back.
- New: "a second node picks the one made in the first": on a second row holding the field, type `Merc` and press Enter. Both drawers name the same id, and both values show `.outline-item-bullet[data-glyph="diamond"]`. Backspace twice on the second value removes it; removing the first too puts the node in the Trash (the trash file holds its heading).
- Check: Verification, item 5.

**Step 15. Documents and commit 2.**
- `docs/spec.md` §5.5, the Nodes paragraph: "`New "Mercury"` with no search, a plain node filed in the Library as a link target" becomes "`New "Mercury"` with an empty search, a plain node that lives in its field: nothing is filed in the Library, a second pick makes it a clone, and removing its last value sends it to the Trash (2026-11-24)". Add: "A value that is its node's only place is edited as in a Freeform cell: typing renames the node." Under Default and Fill from the parent, one sentence each for Steps 11 and 12. §7.2: remove the plain `New "…"` from what the Library files, if it names it.
- `docs/engine.md`, Writing the workspace from outside: one sentence, "A field whose values are nodes takes a value by its ref; text is refused."
- `docs/plans/exact-clones.md`, decision 7: a dated line, "Since 2026-11-24 a node made by `New "…"` in a cell is typed ad hoc there too: it lives in its field (`one-field-type-for-writing.md`)."
- This file's "As built".
- Run Verification, items 1 to 5. Commit: `feat(fields): a node made in a cell lives in its field, and a Nodes field takes picks from every path`. Don't push.

### Part 3. Your files, dry run only

**Step 16. The script.** In your scratchpad, `$SCRATCH/one-field-type/run.mts` (the `.mts` extension matters to tsx), with `ln -sfn "$PWD/node_modules" $SCRATCH/one-field-type/node_modules` run from the worktree's `packages/desktop`. It mirrors `scripts/backlog.ts`'s `apply`, in this order:
1. Arguments: `--workspace <folder>` (required), `--point-typed-values` (question 2's option B), `--write`. `R = process.cwd()` must end in `packages/desktop`. Repo modules load by `await import(join(R, '<path>.js'))`.
2. Read the folder's org files, `.aleph/`'s trash file and the home zone, as `backlog.ts`'s `readFiles` does.
3. Canonical check: load into a throwaway index (`mkdtempSync(join(tmpdir(), 'aleph-onetype-'))`, removed in `finally`), render, compare with the files. Stop with "the files are not as Aleph writes them" when they differ.
4. In memory, replace `"type":"search-result"` with `"type":"free"` in every org text and the trash text. Print the count per file.
5. Load the result into a second throwaway index. For each `SELECT id FROM property_definitions WHERE type = 'search-result'`, call `updatePropertyDefinition(ctx, id, { type: 'free', valuesMode: 'nodes' })`. Print each field's id and name, to the terminal only.
6. Print, per converted field, how many of its values name a node with no place, and how many distinct names they hold. With `--point-typed-values`: for each such value whose node has no rows, tags or fields, find the live nodes with a place whose text equals the value's, letter case and outer spaces left out, outside Tags, Properties and the Calendar's own headings; with exactly one, call `rebindPropertyValueRef(ctx, valueId, target, label)` and print the pair with the target's path; with none or several, leave it and print why.
7. Render, load the render into a third index, render again: the two texts must be equal. Print the changed files.
8. Without `--write`: print "dry run: nothing written" and stop. With it: read the files again and stop if any changed; copy each file about to change to `$SCRATCH/one-field-type/backup/<path>`; write the trash file first if it changed, then `writeOrgFiles(folder, staging, changes)` with a staging folder removed after.
- Run the dry run on the live folder, with and without `--point-typed-values`. Reading it is safe: the script writes only under the temp folder and the scratchpad.
- Check: the counts equal the ones the main session gave you with the answers (fields converted, saved-search values rewritten, values with no place). Report both outputs to the main session. Keep value texts out of every file in the repo. Leave the script in the scratchpad.

**Step 17. Hand back.** Report the two commits, the test results, the dry runs, and anything from section 5. The main session's order, written here so nobody improvises it: check your Aleph's pid, quit it, wait for the pid to go, run the script with `--write`, `pnpm package`, open the app, check its start time, then tick the item.

## 4. Verification

Run from `packages/desktop` in the worktree. Check `vm_stat` first; another agent may be testing.

1. Typechecks: `pnpm -C ../shared typecheck`, `pnpm -C ../org typecheck`, `pnpm typecheck`. Expect all clean. Measured at main on 2026-11-24: 1.7 s, 1.2 s and 7.5 s, clean.
2. `pnpm -C ../org exec vitest run src/tag-field-settings.test.ts`: passes, in seconds.
3. Fast unit files, one guarded call: `pnpm test:guarded electron/main/org-sync/property-value-modes.test.ts electron/main/org-sync/options-from-search.test.ts electron/main/services/field-mentions.test.ts electron/main/services/inverse-relations.test.ts electron/main/services/inverse-by-tag.test.ts electron/main/services/part-of.test.ts electron/main/services/this-node.test.ts electron/main/org-sync/load-version.test.ts src/lib/bullet-glyph.test.ts electron/main/services/field-defaults.test.ts electron/main/services/field-from-parent.test.ts electron/main/org-sync/snapshot.test.ts electron/main/services/workspace-ops.test.ts electron/main/services/recent-blocks.test.ts electron/main/services/library-home.test.ts electron/main/services/related.test.ts electron/main/services/value-labels.test.ts electron/main/services/search-candidates.test.ts electron/main/statement-scans.test.ts electron/main/org-sync/kept-index.test.ts`. Expect every test to pass. The first twelve passed at main on 2026-11-24: 97 tests in 5.4 s.
4. The held tests the new scenario joins, three files a call at most (ten at once passed the guard's 2.5 GB limit on 2026-11-21):
   - `pnpm test:guarded electron/main/org-sync/org-writer.test.ts electron/main/change-sets.test.ts electron/main/document/document.test.ts` (the first two took 147 s on 2026-11-24);
   - `pnpm test:guarded electron/main/save-job.test.ts electron/main/semantic/indexer.test.ts electron/main/services/graph-kept.test.ts`;
   - `pnpm test:guarded electron/main/services/kept-counts.test.ts electron/main/services/list-rows.test.ts electron/main/services/row-facts.test.ts`;
   - `pnpm test:guarded electron/main/services/search-kept.test.ts`.
   Expect all to pass.
5. E2E against a scratch build, about 1 min to build and about 5 min for the specs:
   ```
   export npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64"
   node_modules/.bin/electron-vite build && \
   node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
   ls -l $SCRATCH/release/mac-arm64/Aleph.app/Contents/Resources/app.asar
   env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
     node_modules/.bin/playwright test e2e/values-nodes.spec.ts e2e/inverse-relations.spec.ts e2e/field-defaults.spec.ts e2e/field-mention.spec.ts e2e/field-content-disc.spec.ts e2e/connect-trail.spec.ts e2e/keep-trail.spec.ts e2e/library-home.spec.ts e2e/link-portal.spec.ts e2e/mention-recent.spec.ts e2e/related-blocks.spec.ts e2e/value-pick-focus.spec.ts e2e/value-suggest-flicker.spec.ts e2e/fixed-options-picker.spec.ts e2e/value-children.spec.ts --workers=1
   ```
   The `app.asar` is about 116 MB for a whole build. Expect every test to pass. Stop the test's app by its pid.
6. The phone, in a booted simulator (`xcrun simctl list devices booted`), 1 to 2 min: `xcodebuild -project packages/mobile/Aleph.xcodeproj -scheme Aleph -destination 'platform=iOS Simulator,id=<udid>' -derivedDataPath $SCRATCH/dd -parallel-testing-enabled NO test`. Read the `✔ Test run with N tests` line. With no simulator booted, leave the three edits in and say the phone's tests were not run.
7. The full unit suite isn't run: once a stage, after asking, and this is a backlog item.

## 5. Risks and stop conditions

Stop and report in each case. Work around none of them.
- A held test in item 4 fails on the new scenario. Report the file and the label. Don't change `org-writer.ts`, `change-sets.ts` or `document/reader.ts`.
- `load-version.test.ts` moves its digest for a reason other than the corpus's new field.
- The `git grep` of Step 6 finds `search-result` in product code you didn't expect, the MCP's or the API's tool lists among them. Report where.
- Step 11's test shows an undo's move back deleting the parent's node.
- A Step 14 test fails after one informed retry. Report the step, what the cell held, and the focus order you saw. The blur path is the fragile one.
- An e2e build whose `app.asar` is under about 100 MB (`docs/testing.md`, Working in a worktree).
- The dry run's canonical check fails: the main session lets your Aleph save, then the dry run runs again.
- The dry run's counts differ from the ones you were given.
- Anything that would write the workspace folder.
- A typecheck error in a file another agent is editing.

For the main session:
- **The order at the end is strict.** A build without this change reads `:VALUES: nodes` as freeform and drops the line at its next save (measured 2026-11-24). Convert only with your Aleph quit, and open the new build next. Every other Mac that opens the workspace needs the new build first. The script's backup folder is the way back.
- `LOAD_VERSION` rises: the index rebuilds once at the next launch, behind the window.
- Until the conversion runs, a field still written `:TYPE: search-result` works as a Free freeform field, and its file keeps the old word.

## 6. Open questions

Each is asked through the picker, from a brief with your own fields and counts, which stays out of this file.

1. **The third Values choice's name.** "Nodes", "Nodes from a search" or "Search results". The plan's text uses "Nodes", the recommendation: it is true with a search and with none. *Your answer, 2026-11-24:* Nodes.
2. **Values with no row in the converted fields.** Leave them (A), or point each at the one row with its name (B, the script's `--point-typed-values`). Recommendation: A now, B any day after from the same script, with its list read first. *Taken as, 2026-11-24:* A, leave them: the user’s word the same day that his current workspace doesn’t shape the product; B stays a flag on the script, and the duplicates clean-up (phase 3) covers the ground.
3. **The bullet of a field whose values are nodes.** Free's glyph (A), or keep the filter glyph by the Values choice (B, a separate item with a snapshot and a phone change). Recommendation: A. *Your answer, 2026-11-24:* A, Free’s glyph.

## 7. For the nesting item (parked, next)

"On a field's page, a field's search sits nested under the setting it belongs to, and the Options list under Values · Fixed options" (your choice of both parts) is built after this lands, with its own plan: it changes where rows sit in the list the keyboard walks, and no data. What this plan fixes for it:
- The search belongs to the Values row, shown while Values is Nodes. The Options list belongs to the Values row, shown while Values is Fixed options.
- The empty search's placeholder, proposed for your word then: "Any node. Add conditions to narrow the choices." The parked wording was "Optional filter: any node fits until you set one".
- The type's name "Node" from the parked copy item is withdrawn: there is no such type.

## As built

Built 2026-11-24 on branch `claude/one-field-type`. Part 1 was begun on Fable
(87fb391, stopped at the account's Fable limit) and finished on Opus in a
cloud session; Part 2 was built on Opus there. The cloud session had no Mac,
no copy of the workspace and Node 22.

- Every step as written. Part 1's documents are its own commit after the
  work in progress. LOAD_VERSION is 28, main having moved to 27 meanwhile.
- Step 14's spec gained a second task row, Liftoff, for the second holder.
  `startProjectValue`, `projectCell` and `valueText` take which row's field.
- Checks run in the cloud: the three typechecks clean; the org package's
  test; Verification item 3's files, 317 of 318 passing, the one failure a
  50 ms budget in `value-labels.test.ts` that fails on main there too (61 ms);
  item 4's held walks all passing, but `semantic/indexer.test.ts`, which
  needs `Float16Array` (Node 22 has it behind a flag only); the new unit
  tests of Steps 11 to 13, each failing before its fix.
- Left for the Mac: item 4's `indexer.test.ts`; item 5, every e2e spec, the
  three new tests of Step 14 among them; item 6, the phone's tests; Part 3,
  the conversion's dry run on the workspace.


On the Mac, 2026-11-24, evening:

- `semantic/indexer.test.ts` 39 of 39; the phone's tests 57 of 57.
- Main merged in (c2db5d60: EA15b part 4b step 7b, the take-away test
  list's fix, the cloud's Linux e2e harness). No conflicts; the branch's
  five new Cmd presses are written `ControlOrMeta`. `LOAD_VERSION` stays 28.
- Four e2e failures, each an expectation, none a behaviour:
  - `row-consistency.spec.ts`, two tests: a Free freeform field now lists
    "Listed on the value as" and the part-of switch, as section 1 and
    decision 9 say.
  - `values-nodes.spec.ts`, the undo of `New "Mercury"`: undo lands on an
    empty value in the cell, as every first pick's undo does in a field that
    keeps only a pick (`pickValue`). The drawer names that empty block, with
    an empty label, until the cell is left. The test leaves the cell first.
  - `values-nodes.spec.ts`, the second row's `Merc`: the list answers
    150 ms after the last key, and an Enter before it picks nothing. The
    test waits for Mercury highlighted.
- After the fixes: the 16 specs the branch touches, with
  `fixed-options-picker` and `value-children`, 99 of 99 on a scratch build.
- Found, not fixed, both older than this branch (main's build shows each):
  - `org-sync/reload.test.ts`, "after one edit: retitle", fails here. The
    corpus's new `crew` field moves the walk's seed 6 onto the `Done`
    option, and a fixed option retitled outside Aleph reloads by file to an
    empty value label where a full load keeps the drawer's `Done`. A direct
    case on main fails the same way; a plain node a value names passes.
  - Undo of a first pick, then a click elsewhere before the caret is back
    in the cell: the empty value is never removed, and the file keeps
    `[[id:…][]]` naming a block with no heading.
