# Code health ledger

The fourth ledger, beside the architecture audit, the design system and the efficiency audit. It holds the twelve measures of `docs/plans/code-health.md` as one run of `pnpm quality:baseline` (in `packages/desktop`) wrote them. The numbers are in `docs/quality/baseline.json`, which CH1's ratchet compares against. This file is written whole by the script: change nothing here by hand.

Measured: 1,595 TypeScript files, 316,974 lines (169,651 source, 136,184 test, 11,139 tooling), under `packages/` (declaration files, JavaScript, Astro pages and the phone's Swift are left out). The tree is `packages/` at git tree `d2a45fef75e0`. Two runs on one tree write the same baseline and the same ledger; only the timings section at the end differs.

Tools and versions: eslint 10.16.0, knip 6.50.0, jscpd 5.4.3, dependency-cruiser 18.9.0, semgrep 1.187.0, gitleaks 8.30.1, typescript 5.9.3, typescript-eslint 8.74.0, eslint-plugin-sonarjs 4.2.3, type-coverage 2.31.2, pnpm 9.0.0.

## The twelve measures at a glance

| # | Measure | Headline | Worst offender |
| --- | --- | --- | --- |
| 1 | Size | 7 files over 2,000 lines, 35 over 1,000, 111 over 500; 368 functions over 100 lines | largest file `packages/desktop/src/components/OutlineItem.tsx:1`: 4,546<br>longest function `packages/desktop/src/components/OutlineItem.tsx:346`: 4,154 |
| 2 | Complexity | 450 functions over cognitive 15; 211 over cyclomatic 20 | highest cognitive complexity `packages/desktop/electron/main/services/outline-edit.test.ts:627`: 467<br>highest cyclomatic complexity `packages/desktop/src/components/OutlineItem.tsx:346`: 449 |
| 3 | Type safety | api 91.16%, desktop-main 98.43%, desktop-renderer 98.91%, embeddings 95.22%, org 98.13%, shared 98.67%, site 98.36%; 14 `as any`, 306 `as unknown as` | lowest type coverage (program) `packages/api/tsconfig.json`: api 91.16%<br>most untyped identifiers (strict) `packages/desktop/src/components/GraphView.tsx:1`: 222<br>most non-null assertions `packages/desktop/src/components/GraphView.tsx:1`: 171 |
| 4 | Lint | 8,914 violations of strict-type-checked, 44 rules | rule with most violations (@typescript-eslint/no-non-null-assertion), first site `packages/desktop/audit/budget-check.ts:75`: 4,582<br>file with most violations `packages/desktop/src/components/GraphView.tsx:156`: 236 |
| 5 | Duplication | 0.72% of source lines, 116 clones (2.75%, 865 clones with tests) | largest clone (source) `packages/org/src/fragment.ts:88`: 32 |
| 6 | Dead code | 2 unused files, 188 unused exports, 42 unused types, 5 unused dependencies | file with most unused exports and types `packages/desktop/electron/main/db/seed.ts:1`: 7 |
| 7 | Architecture | 89 imports against the layering rules (71 components import the data service), 121 import cycles | rule with most violations (no-circular), first edge `packages/desktop/electron/main/change-set-check.ts`: 162<br>longest import cycle `packages/desktop/electron/main/db/index.ts:1`: 12 |
| 8 | Dependencies | 88 direct; 78 known advisories (14 production); 5 with install scripts; 10 published in the 30 days before the lockfile | project with most direct dependencies `packages/desktop/package.json:1`: 61<br>critical advisory in proxy-addr, reached from packages/api `packages/api/package.json:1`: proxy-addr vulnerable to IP spoofing via IPv4-mapped IPv6 trust subnet |
| 9 | Security | 3 semgrep findings; 7 gitleaks hits; 201 IPC channels with no schema; 368 SQL call sites built by interpolation | semgrep finding `packages/desktop/src/components/PillWidget.tsx:535`: WARNING react-dangerouslysetinnerhtml<br>SQL built by interpolation (first of the count) `packages/desktop/electron/main/change-set-check.ts:52`: 368 |
| 10 | Tests | 4,922 test cases; 3 skips, 15 onlys; coverage and mutation not measured | file with most skips and onlys `packages/desktop/audit/graph/src/app-levels.ts:198`: 4 |
| 11 | Comments | 15 TODO, 0 FIXME; 0.343 comment lines per code line in source; 11 suppressions with no reason | least commented large source file `packages/desktop/src/assets/icons/fluent-icons.ts:1`: 0.015<br>a TODO `packages/desktop/e2e/task-blocks.spec.ts:2`: 15 |
| 12 | Hotspots | the files that are large, complex and changed often | highest hotspot score `packages/desktop/src/components/OutlineItem.tsx:1`: 442,560 |

## The sizing for the burn-down (CH3)

**7 files are over 2,000 lines** (6 source, 1 test). At one file a session, that is the number of sessions CH3's step 4 holds. In hotspot order, the first to split first (hotspot is the file's commit count times the sum of its functions' cyclomatic complexity):

| Order | File | Lines | Kind | Commits | Cyclomatic sum | Hotspot |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `packages/desktop/src/components/OutlineItem.tsx` | 4,546 | source | 320 | 1,383 | 442,560 |
| 2 | `packages/desktop/electron/main/workspace-session.ts` | 3,947 | source | 117 | 1,244 | 145,548 |
| 3 | `packages/desktop/src/components/Outliner.tsx` | 2,082 | source | 178 | 619 | 110,182 |
| 4 | `packages/desktop/electron/main/services/blocks.ts` | 4,082 | source | 150 | 613 | 91,950 |
| 5 | `packages/desktop/src/components/GraphView.tsx` | 3,386 | source | 76 | 848 | 64,448 |
| 6 | `packages/desktop/electron/main/services/placements.ts` | 3,044 | source | 119 | 392 | 46,648 |
| 7 | `packages/desktop/electron/main/org-sync/reload.test.ts` | 2,027 | test | 39 | 390 | 15,210 |

A file of 2,000 lines is about 27,000 tokens and one of 4,500 about 60,000, at roughly 13 tokens a line.

## 1. Size

| Package | Files | Lines | > 500 | > 1,000 | > 2,000 |
| --- | --- | --- | --- | --- | --- |
| api | 9 | 111 | 0 | 0 | 0 |
| desktop | 1,376 | 287,256 | 103 | 33 | 7 |
| embeddings | 4 | 236 | 0 | 0 | 0 |
| org | 58 | 10,919 | 5 | 0 | 0 |
| shared | 109 | 14,838 | 3 | 2 | 0 |
| site | 39 | 3,614 | 0 | 0 | 0 |

| Folder | Files | Lines | > 500 | > 1,000 | > 2,000 |
| --- | --- | --- | --- | --- | --- |
| `api/(root)` | 1 | 8 | 0 | 0 | 0 |
| `api/src` | 8 | 103 | 0 | 0 | 0 |
| `desktop/(root)` | 3 | 140 | 0 | 0 | 0 |
| `desktop/audit` | 39 | 10,030 | 3 | 1 | 0 |
| `desktop/e2e` | 250 | 48,157 | 16 | 2 | 0 |
| `desktop/electron` | 493 | 128,534 | 53 | 16 | 4 |
| `desktop/scripts` | 9 | 2,367 | 1 | 0 | 0 |
| `desktop/src` | 567 | 96,152 | 29 | 14 | 3 |
| `desktop/test-support` | 15 | 1,876 | 1 | 0 | 0 |
| `embeddings/src` | 4 | 236 | 0 | 0 | 0 |
| `org/(root)` | 1 | 5 | 0 | 0 | 0 |
| `org/src` | 57 | 10,914 | 5 | 0 | 0 |
| `shared/(root)` | 1 | 8 | 0 | 0 | 0 |
| `shared/scripts` | 1 | 132 | 0 | 0 | 0 |
| `shared/src` | 107 | 14,698 | 3 | 2 | 0 |
| `site/(root)` | 3 | 84 | 0 | 0 | 0 |
| `site/e2e` | 5 | 832 | 0 | 0 | 0 |
| `site/scripts` | 5 | 844 | 0 | 0 | 0 |
| `site/src` | 15 | 750 | 0 | 0 | 0 |
| `site/test` | 11 | 1,104 | 0 | 0 | 0 |

The 20 largest files:

| File | Lines | Kind |
| --- | --- | --- |
| `packages/desktop/src/components/OutlineItem.tsx` | 4,546 | source |
| `packages/desktop/electron/main/services/blocks.ts` | 4,082 | source |
| `packages/desktop/electron/main/workspace-session.ts` | 3,947 | source |
| `packages/desktop/src/components/GraphView.tsx` | 3,386 | source |
| `packages/desktop/electron/main/services/placements.ts` | 3,044 | source |
| `packages/desktop/src/components/Outliner.tsx` | 2,082 | source |
| `packages/desktop/electron/main/org-sync/reload.test.ts` | 2,027 | test |
| `packages/desktop/src/lib/editor-dom.ts` | 1,979 | source |
| `packages/desktop/electron/main/org-sync/reload.ts` | 1,961 | source |
| `packages/desktop/src/lib/ipc.ts` | 1,921 | source |
| `packages/desktop/src/components/outliner/canvasHooks.ts` | 1,889 | source |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 1,849 | test |
| `packages/desktop/src/contexts/DataVersion.tsx` | 1,773 | source |
| `packages/desktop/src/hooks/useBlockEditor.ts` | 1,714 | source |
| `packages/desktop/electron/main/services/search.ts` | 1,692 | source |
| `packages/desktop/src/lib/graph-gl.ts` | 1,682 | source |
| `packages/shared/src/outline-edits.ts` | 1,679 | source |
| `packages/desktop/electron/main/document/document.ts` | 1,670 | source |
| `packages/desktop/electron/main/document/devices.test.ts` | 1,642 | test |
| `packages/desktop/e2e/undo-gestures.spec.ts` | 1,615 | test |

Functions over 100 lines: 368 (desktop 350, embeddings 1, org 13, shared 2, site 2). The 10 longest, the first 30 in baseline.json:

| Function | Where | Lines |
| --- | --- | --- |
| Function 'OutlineItemRow' | `packages/desktop/src/components/OutlineItem.tsx:346` | 4,154 |
| Function 'createWorkspaceSession' | `packages/desktop/electron/main/workspace-session.ts:440` | 3,508 |
| Function 'open' | `packages/desktop/electron/main/workspace-session.ts:502` | 3,327 |
| Function 'GraphView' | `packages/desktop/src/components/GraphView.tsx:477` | 2,910 |
| Arrow function | `packages/desktop/src/components/GraphView.tsx:939` | 2,143 |
| Function 'useBlockEditor' | `packages/desktop/src/hooks/useBlockEditor.ts:155` | 1,540 |
| Function 'DataVersionProvider' | `packages/desktop/src/contexts/DataVersion.tsx:470` | 1,187 |
| Arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:626` | 1,031 |
| Function 'PropertyValueRow' | `packages/desktop/src/components/PropertyValueOutlineItem.tsx:150` | 941 |
| Function 'useOutlinerDnD' | `packages/desktop/src/components/outliner/useOutlinerDnD.tsx:122` | 892 |

## 2. Complexity

Cognitive complexity over 15 (SonarSource's measure): 450 functions (desktop 383, embeddings 1, org 31, shared 28, site 7). The 10 worst:

| Function | Where | Score |
| --- | --- | --- |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:627` | 467 |
| Async function 'applyCommand' | `packages/desktop/src/services/history/history-store.ts:873` | 257 |
| Function 'OutlineItemRow' | `packages/desktop/src/components/OutlineItem.tsx:346` | 232 |
| Generator function 'planReloadSteps' | `packages/desktop/electron/main/org-sync/reload.ts:494` | 205 |
| Function 'openWorkspaceIndex' | `packages/desktop/electron/main/open-workspace.ts:258` | 161 |
| Function 'readInPart' | `packages/org/src/part.ts:331` | 150 |
| Function 'measure' | `packages/desktop/audit/graph/src/layout-measures.ts:36` | 141 |
| Function 'parseLines' | `packages/org/src/parse.ts:284` | 130 |
| Arrow function | `packages/desktop/src/components/PillWidget.tsx:344` | 123 |
| Async arrow function | `packages/desktop/src/hooks/useBlockEditor.ts:941` | 120 |

Cyclomatic complexity over 20: 211 functions (desktop 185, org 15, shared 10, site 1). The 10 worst:

| Function | Where | Score |
| --- | --- | --- |
| Function 'OutlineItemRow' | `packages/desktop/src/components/OutlineItem.tsx:346` | 449 |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:627` | 233 |
| Async function 'applyCommand' | `packages/desktop/src/services/history/history-store.ts:873` | 176 |
| Generator function 'planReloadSteps' | `packages/desktop/electron/main/org-sync/reload.ts:494` | 164 |
| Async arrow function | `packages/desktop/src/hooks/useBlockEditor.ts:941` | 101 |
| Function 'HoistTitle' | `packages/desktop/src/components/Outliner.tsx:130` | 96 |
| Function 'parseLines' | `packages/org/src/parse.ts:284` | 94 |
| Arrow function | `packages/desktop/src/components/PillWidget.tsx:344` | 90 |
| Function 'openWorkspaceIndex' | `packages/desktop/electron/main/open-workspace.ts:258` | 89 |
| Function 'unnamed' | `packages/desktop/electron/main/change-sets.test.ts:287` | 82 |

## 3. Type safety

Type coverage is `type-coverage --strict` per tsconfig program, run from each package, so a program counts only its own package's files. Strict mode counts `any`, assertions (`as X`) and non-null `!` as untyped.

| Program | Coverage | Typed / total identifiers | Untyped |
| --- | --- | --- | --- |
| api | 91.16% | 134 / 147 | 13 |
| desktop-main | 98.43% | 292,697 / 297,374 | 4,677 |
| desktop-renderer | 98.91% | 182,938 / 184,950 | 2,012 |
| embeddings | 95.22% | 478 / 502 | 24 |
| org | 98.13% | 23,152 / 23,593 | 441 |
| shared | 98.67% | 26,305 / 26,659 | 354 |
| site | 98.36% | 8,527 / 8,669 | 142 |

Counters (the baseline lists the file and line of each, except the two marked):

| Counter | Total | Source / test / tooling | By package |
| --- | --- | --- | --- |
| `as any` | 14 | 0 / 14 / 0 | desktop 14 |
| `as unknown as T` | 306 | 40 / 218 / 48 | desktop 296, org 5, shared 2, site 3 |
| `<any>x` | 0 | 0 / 0 / 0 |  |
| `@ts-ignore` | 0 | 0 / 0 / 0 |  |
| `@ts-expect-error` | 3 | 0 / 0 / 3 | desktop 3 |
| `@ts-nocheck` | 0 | 0 / 0 / 0 |  |
| `eslint-disable` | 10 | 10 / 0 / 0 | desktop 10 |
| non-null `!` (per-file counts only) | 6,371 | 2,005 / 3,887 / 479 | desktop 5,512, embeddings 19, org 422, shared 296, site 122 |
| the `any` keyword anywhere (per-file counts only) | 54 | 0 / 35 / 19 | desktop 54 |
| `catch` with no statement | 131 | 76 / 54 / 1 | desktop 131 |
| skipped or todo tests | 3 | 0 / 3 / 0 | desktop 1, site 2 |
| `.only` tests | 15 | 1 / 2 / 12 | desktop 15 |

Empty `catch` blocks: 131, of which 8 hold no comment either. The plan's rule is that a catch rethrows, logs or carries a reason. Sites: `packages/desktop/audit/harness.ts:418`, `packages/desktop/audit/large-write.spec.ts:184`, `packages/desktop/audit/long-lists.spec.ts:147`, `packages/desktop/audit/outside-reload.spec.ts:240`, `packages/desktop/audit/rename.spec.ts:244`, `packages/desktop/audit/take.spec.ts:134`, `packages/desktop/e2e/attachments.spec.ts:635`, `packages/desktop/e2e/graph-drag.spec.ts:218`, `packages/desktop/electron/main/change-set-check.ts:227`, `packages/desktop/electron/main/change-sets.test.ts:623`, `packages/desktop/electron/main/check-job.ts:52`, `packages/desktop/electron/main/db/search-words.test.ts:134`, and 119 more in baseline.json.

`as any` sites: `packages/desktop/src/services/history/history-store.test.ts:748`, `packages/desktop/src/services/history/history-store.test.ts:836`, `packages/desktop/src/services/history/history-store.test.ts:885`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:41`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:61`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:73`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:88`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:102`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:113`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:127`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:136`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:142`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:151`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:160`.

`@ts-expect-error` sites: `packages/desktop/audit/graph/src/fa2worker.ts:3`, `packages/desktop/audit/graph/src/fa2worker.ts:5`, `packages/desktop/electron.vite.config.ts:3`. `eslint-disable` sites: `packages/desktop/src/components/OtherNamesEditor.tsx:30`, `packages/desktop/src/components/OutlineItem.tsx:2695`, `packages/desktop/src/components/OutlineItem.tsx:2700`, `packages/desktop/src/components/Outliner.tsx:214`, `packages/desktop/src/components/SearchClauseRow.tsx:958`, `packages/desktop/src/components/map/MapSection.tsx:307`, `packages/desktop/src/hooks/useMentionTagPopups.ts:136`, `packages/desktop/src/services/history/history-store.ts:540`, `packages/desktop/src/services/history/history-store.ts:567`, `packages/desktop/src/services/history/history-store.ts:585`.

Files with the most untyped identifiers (strict mode):

| File | Untyped |
| --- | --- |
| `packages/desktop/src/components/GraphView.tsx` | 222 |
| `packages/desktop/electron/main/services/blocks.ts` | 214 |
| `packages/shared/src/outline-edits.test.ts` | 162 |
| `packages/desktop/electron/main/copy-review.test.ts` | 150 |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 123 |
| `packages/desktop/src/lib/graph-settle.ts` | 122 |
| `packages/desktop/src/lib/graph-settle.test.ts` | 106 |
| `packages/desktop/electron/main/org-sync/snapshot.test.ts` | 105 |
| `packages/desktop/electron/main/services/placements.ts` | 104 |
| `packages/desktop/src/lib/held-graph.ts` | 84 |

Files with the most non-null `!`:

| File | Count |
| --- | --- |
| `packages/desktop/src/components/GraphView.tsx` | 171 |
| `packages/shared/src/outline-edits.test.ts` | 156 |
| `packages/desktop/src/lib/graph-settle.ts` | 120 |
| `packages/desktop/electron/main/org-sync/snapshot.test.ts` | 102 |
| `packages/desktop/src/lib/graph-settle.test.ts` | 102 |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 91 |
| `packages/desktop/src/lib/graph-gl.ts` | 78 |
| `packages/org/src/part.ts` | 74 |
| `packages/desktop/e2e/tag-chip-hover-motion.spec.ts` | 66 |
| `packages/desktop/electron/main/history/workspace-history.test.ts` | 64 |

## 4. Lint

typescript-eslint `strictTypeChecked` with ESLint's recommended rules, one run per tsconfig program, inline `eslint-disable` comments ignored. 308 files belong to no tsconfig (the end-to-end specs, the audit harness, test helpers) and are not linted here. 0 files did not parse.

| Program | Files linted | Violations |
| --- | --- | --- |
| api | 8 | 3 |
| desktop-main | 505 | 4,357 |
| desktop-renderer | 567 | 3,326 |
| embeddings | 4 | 24 |
| org | 57 | 531 |
| shared | 107 | 413 |
| site | 39 | 260 |

| Package | Violations | Its top rules |
| --- | --- | --- |
| api | 3 | `@typescript-eslint/no-unused-vars` 1, `@typescript-eslint/require-await` 1, `@typescript-eslint/restrict-template-expressions` 1 |
| desktop | 7,683 | `@typescript-eslint/no-non-null-assertion` 3,731, `@typescript-eslint/no-confusing-void-expression` 1,378, `@typescript-eslint/restrict-template-expressions` 1,221, `@typescript-eslint/no-unnecessary-condition` 295 |
| embeddings | 24 | `@typescript-eslint/no-non-null-assertion` 19, `@typescript-eslint/no-unsafe-assignment` 3, `@typescript-eslint/no-unsafe-argument` 2 |
| org | 531 | `@typescript-eslint/no-non-null-assertion` 422, `@typescript-eslint/restrict-template-expressions` 86, `@typescript-eslint/no-unnecessary-condition` 8, `@typescript-eslint/no-unnecessary-template-expression` 4 |
| shared | 413 | `@typescript-eslint/no-non-null-assertion` 288, `@typescript-eslint/restrict-template-expressions` 62, `@typescript-eslint/no-unused-vars` 16, `@typescript-eslint/no-unnecessary-type-assertion` 13 |
| site | 260 | `@typescript-eslint/no-non-null-assertion` 122, `@typescript-eslint/no-unnecessary-type-assertion` 71, `@typescript-eslint/restrict-template-expressions` 29, `@typescript-eslint/no-unsafe-assignment` 11 |

The 15 rules with the most violations:

| Rule | Violations | Files | First site |
| --- | --- | --- | --- |
| `@typescript-eslint/no-non-null-assertion` | 4,582 | 498 | `packages/desktop/audit/budget-check.ts:75` |
| `@typescript-eslint/restrict-template-expressions` | 1,399 | 306 | `packages/api/src/index.ts:24` |
| `@typescript-eslint/no-confusing-void-expression` | 1,391 | 323 | `packages/desktop/electron/main/audit.ts:441` |
| `@typescript-eslint/no-unnecessary-condition` | 315 | 103 | `packages/desktop/electron/main/audit.ts:130` |
| `@typescript-eslint/no-unnecessary-type-assertion` | 245 | 97 | `packages/desktop/electron/main/audit.ts:196` |
| `@typescript-eslint/require-await` | 222 | 46 | `packages/api/src/services/blocks.ts:5` |
| `@typescript-eslint/no-unsafe-member-access` | 119 | 17 | `packages/desktop/electron/main/change-sets.test.ts:331` |
| `@typescript-eslint/no-unused-vars` | 95 | 45 | `packages/api/src/routers/blocks.ts:1` |
| `@typescript-eslint/no-unsafe-assignment` | 65 | 27 | `packages/desktop/electron/main/copy-review.test.ts:16` |
| `@typescript-eslint/no-misused-promises` | 50 | 10 | `packages/desktop/src/App.tsx:267` |
| `@typescript-eslint/no-invalid-void-type` | 46 | 3 | `packages/desktop/src/components/outliner/canvasHooks.ts:1256` |
| `@typescript-eslint/no-unsafe-call` | 45 | 5 | `packages/desktop/electron.vite.config.ts:10` |
| `@typescript-eslint/no-unsafe-argument` | 42 | 21 | `packages/desktop/electron/main/audit.ts:443` |
| `@typescript-eslint/no-floating-promises` | 36 | 17 | `packages/desktop/electron/main/link-preview.ts:121` |
| `@typescript-eslint/unbound-method` | 31 | 18 | `packages/desktop/electron/main/audit.ts:285` |

The 10 files with the most violations (the first line a violation sits on):

| File | Violations | First line |
| --- | --- | --- |
| `packages/desktop/src/components/GraphView.tsx` | 236 | 156 |
| `packages/shared/src/outline-edits.test.ts` | 171 | 77 |
| `packages/desktop/electron/main/org-sync/reload.test.ts` | 170 | 98 |
| `packages/desktop/electron/main/workspace-session.ts` | 155 | 88 |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 142 | 155 |
| `packages/desktop/electron/main/copy-review.test.ts` | 131 | 16 |
| `packages/desktop/src/contexts/DataVersion.test.tsx` | 128 | 23 |
| `packages/desktop/src/lib/graph-settle.ts` | 122 | 113 |
| `packages/desktop/src/components/OutlineItem.tsx` | 108 | 12 |
| `packages/desktop/electron/main/org-sync/snapshot.test.ts` | 106 | 106 |

## 5. Duplication

.jscpd.json, the duplication gate's own configuration (50 tokens, 5 lines, typescript and tsx); "source" leaves out tests, e2e, audit, test helpers, fixtures and generated files; "allFiles" leaves out build output alone; "renamed" also treats names and literals as equal.

| Scope | Duplicated | Clones | Lines scanned | Across packages |
| --- | --- | --- | --- | --- |
| source | 0.72% (1,236 lines) | 116 | 172,133 | 3 |
| sourceRenamed | 5.54% (9,541 lines) | 774 | 172,133 | 30 |
| allFiles | 2.75% (8,681 lines) | 865 | 315,590 | 7 |

The 10 largest clones in source:

| One copy | The other | Lines |
| --- | --- | --- |
| `packages/org/src/fragment.ts:88-119` | `packages/org/src/parse.ts:208-239` | 32 |
| `packages/org/src/parse.ts:127-157` | `packages/org/src/types.ts:87-194` | 31 |
| `packages/desktop/electron/main/services/placements.ts:2277-2306` | `packages/desktop/electron/main/services/placements.ts:2315-2346` | 30 |
| `packages/desktop/src/components/ClonedBlockEntry.tsx:28-55` | `packages/desktop/src/components/ListedBlockEntry.tsx:44-71` | 28 |
| `packages/desktop/electron/main/semantic/eval-keyword.ts:36-60` | `packages/shared/src/search-words.ts:104-128` | 25 |
| `packages/desktop/electron/main/services/holders-kept.ts:114-133` | `packages/desktop/electron/main/services/unlinked-kept.ts:97-116` | 20 |
| `packages/desktop/src/components/OutlineItem.tsx:2034-2053` | `packages/desktop/src/components/OutlineItem.tsx:2076-2094` | 20 |
| `packages/org/src/sections.ts:33-52` | `packages/org/src/version-page.ts:31-48` | 20 |
| `packages/desktop/electron/main/services/blocks.ts:1038-1053` | `packages/desktop/electron/main/services/blocks.ts:2370-2381` | 16 |
| `packages/desktop/electron/main/services/paste-rows.ts:761-776` | `packages/desktop/src/lib/plain-paste.ts:115-130` | 16 |

Clones that join two packages in source (3): `packages/desktop/electron/main/semantic/eval-keyword.ts:36-60` with `packages/shared/src/search-words.ts:104-128`; `packages/desktop/src/lib/render-links.ts:207-212` with `packages/shared/src/link-spans.ts:60-65`; `packages/desktop/src/lib/render-links.ts:207-219` with `packages/shared/src/row-text.ts:110-122`.

## 6. Dead code

knip with `knip.json`, the dead-code gate's own configuration (the end-to-end specs, the audit harness, scripts and test helpers are entry points; each kind of issue has a severity there). A count here is knip's reading: a dependency it calls unused may be loaded by a name it cannot see.

| Kind | Total | (repo) | api | desktop | org | shared | site |
| --- | --- | --- | --- | --- | --- | --- | --- |
| files | 2 | 0 | 1 | 0 | 1 | 0 | 0 |
| exports | 188 | 0 | 1 | 182 | 1 | 2 | 2 |
| types | 42 | 0 | 1 | 38 | 0 | 1 | 2 |
| dependencies | 5 | 0 | 2 | 3 | 0 | 0 | 0 |
| devDependencies | 5 | 1 | 2 | 2 | 0 | 0 | 0 |
| duplicates | 1 | 0 | 0 | 1 | 0 | 0 | 0 |

files: `packages/api/src/db/supabase.ts`, `packages/org/scripts/spike-parse.mjs`

dependencies: `packages/api/package.json:16 @aleph/shared`, `packages/api/package.json:17 @supabase/supabase-js`, `packages/desktop/package.json:51 @huggingface/tokenizers`, `packages/desktop/package.json:59 @mozilla/readability`, `packages/desktop/package.json:72 onnxruntime-node`

devDependencies: `package.json:30 prettier`, `packages/api/package.json:24 @types/express-serve-static-core`, `packages/api/package.json:26 @types/qs`, `packages/desktop/package.json:93 dugite`, `packages/desktop/package.json:97 emojibase-data`

duplicates: `packages/desktop/electron/main/platform.ts:13 IS_MAC|HAS_WINDOW_MATERIAL`

The 10 files with the most unused exports and types:

| File | Unused |
| --- | --- |
| `packages/desktop/electron/main/db/seed.ts` | 7 |
| `packages/desktop/electron/main/services/search.ts` | 7 |
| `packages/desktop/electron/main/db/index.ts` | 6 |
| `packages/desktop/electron/main/services/tag-tasks.ts` | 6 |
| `packages/desktop/electron/main/connections.ts` | 5 |
| `packages/desktop/src/services/history/index.ts` | 5 |
| `packages/desktop/electron/main/change-set-check.ts` | 4 |
| `packages/desktop/electron/main/org-sync/load.ts` | 4 |
| `packages/desktop/electron/main/semantic/eval-keyword.ts` | 4 |
| `packages/desktop/electron/main/services/blocks.ts` | 4 |

## 7. Architecture

dependency-cruiser with `.dependency-cruiser.cjs`, the architecture gate's own configuration, run without `--ignore-known` so the count includes what `.dependency-cruiser-known-violations.json` freezes. It states CLAUDE.md rules 1, 2 and 3 (the renderer and the main process import each other only through the bridge; a component calls hooks, a hook the data service; the instance server's routers call services; the package direction), tests imported by shipped code, and cycles. An import edge has no line number in this tool's report, so a finding names the two files.

1,668 modules and 7,935 dependencies cruised.

| Rule | Violations |
| --- | --- |
| `components-not-ipc` | 12 |
| `components-not-services` | 71 |
| `hooks-not-components` | 6 |
| `no-circular` | 162 |

121 distinct import cycles, the longest of 12 files. The five longest:

- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/node-sources.ts` → `packages/desktop/electron/main/services/kept-counts.ts` → `packages/desktop/electron/main/services/clone-rule.ts` → `packages/desktop/electron/main/services/calendar-blocks.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/take-away.ts` → `packages/desktop/electron/main/services/trash-held.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/asset-links.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/labels.ts` → `packages/desktop/electron/main/services/code-blocks.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/node-sources.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/asset-links.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/take-away.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/asset-links.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`

`components-not-ipc` (12):

| From | To |
| --- | --- |
| `packages/desktop/src/components/LinkToolbar.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/OutlineItem.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/Outliner.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/SiteIcons.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/WebEmbed.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/map/MapCredit.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/map/MapSearch.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/map/MapSection.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/settings/ConnectionsSection.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/settings/PlacesSection.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/settings/ShortcutsSection.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/settings/WorkspaceSettingsSection.tsx` | `packages/desktop/src/lib/ipc.ts` |

`hooks-not-components` (6):

| From | To |
| --- | --- |
| `packages/desktop/src/hooks/useDeleteRendering.tsx` | `packages/desktop/src/components/ConfirmDialog.tsx` |
| `packages/desktop/src/hooks/useDeleteRendering.tsx` | `packages/desktop/src/components/TagName.tsx` |
| `packages/desktop/src/hooks/useDeleteRendering.tsx` | `packages/desktop/src/components/buttons/Button.tsx` |
| `packages/desktop/src/hooks/useDeleteRendering.tsx` | `packages/desktop/src/components/picker/PickerPopover.tsx` |
| `packages/desktop/src/hooks/useLibraryDissolve.tsx` | `packages/desktop/src/components/ConfirmDialog.tsx` |
| `packages/desktop/src/hooks/useLibraryDissolve.tsx` | `packages/desktop/src/components/buttons/Button.tsx` |

Components that import the renderer's data service (71), by the service file: `packages/desktop/src/services/local-data-service.ts` 38, `packages/desktop/src/services/history/index.ts` 12, `packages/desktop/src/services/data-version-bridge.ts` 8, `packages/desktop/src/services/outline-edit.ts` 3, `packages/desktop/src/services/code-block.ts` 2; every edge is in baseline.json.

## 8. Dependencies

| Project | Direct | Production | Development | Workspace links |
| --- | --- | --- | --- | --- |
| . | 17 | 0 | 17 | 0 |
| packages/api | 12 | 5 | 7 | 1 |
| packages/desktop | 61 | 33 | 28 | 3 |
| packages/embeddings | 5 | 2 | 3 | 0 |
| packages/org | 5 | 1 | 4 | 1 |
| packages/shared | 4 | 1 | 3 | 0 |
| packages/site | 11 | 4 | 7 | 2 |

Known advisories (pnpm audit, the registry's service as of the run): 78 distinct advisories. pnpm's own summary counts each affected version of a package and reads 10 low, 39 moderate, 35 high, 4 critical. An advisory has no line: it names a package and the projects whose dependencies reach it.

| Where | critical | high | moderate | low |
| --- | --- | --- | --- | --- |
| all | 4 | 34 | 31 | 9 |
| production dependencies only | 1 | 6 | 5 | 2 |
| reached from . | 3 | 7 | 9 | 4 |
| reached from packages/api | 3 | 13 | 13 | 3 |
| reached from packages/desktop | 3 | 25 | 24 | 7 |
| reached from packages/embeddings | 2 | 4 | 7 | 2 |
| reached from packages/org | 2 | 10 | 9 | 2 |
| reached from packages/shared | 2 | 10 | 9 | 2 |
| reached from packages/site | 2 | 10 | 12 | 4 |

Packages with an install script: 5; direct: `dugite@3.2.3`, `onnxruntime-node@1.30.0`.

Direct dependencies whose locked version was published in the 30 days before 2026-12-02, the lockfile's last change: 10 of 108. `@maplibre/geojson-vt@6.3.3` (2026-11-17), `@maplibre/maplibre-gl-style-spec@26.8.0` (2026-11-14), `astro@7.4.13` (2026-11-18), `dependency-cruiser@18.9.0` (2026-11-22), `eslint-plugin-sonarjs@4.2.3` (2026-11-25), `eslint-plugin-unicorn@80.0.0` (2026-11-15), `eslint@10.16.0` (2026-11-27), `jscpd@5.4.3` (2026-11-08), `knip@6.50.0` (2026-12-01), `typescript-eslint@8.74.0` (2026-11-23).

## 9. Security

The call-site audit by reading is in `docs/quality/security-findings.md`. This section counts the same things by tool and by script, so a later run shows whether they moved.

semgrep (p/typescript, p/javascript, p/nodejs, p/owasp-top-ten): 3 findings in 1,772 files scanned, 4 files it parsed in part. `packages/desktop/src/components/PillWidget.tsx:535` warning react-dangerouslysetinnerhtml; `packages/desktop/src/components/editor-seed.test.tsx:47` warning react-dangerouslysetinnerhtml; `packages/desktop/src/hooks/useAutoRenamePills.test.tsx:48` warning react-dangerouslysetinnerhtml.

gitleaks over every branch's history: 7 hits: `packages/desktop/src/App.tsx:100` (generic-api-key), `packages/desktop/src/lib/action-catalog.ts:69` (generic-api-key), `docs/quality/security-findings.md:16` (generic-api-key), `packages/desktop/src/lib/action-catalog.ts:20` (generic-api-key), `packages/desktop/src/lib/action-catalog.ts:21` (generic-api-key), `packages/desktop/scripts/fetch-model.mjs:26` (generic-api-key), `packages/desktop/scripts/fetch-model.mjs:27` (generic-api-key). Each hit's fingerprint is in baseline.json. The history audit of 2026-11-30 (`docs/quality/security-findings.md`) read the six it found as keyboard shortcuts and model checksums.

| Electron and code check | Result |
| --- | --- |
| Window settings (`webPreferences` sites) | `packages/desktop/electron/main/index.ts:198 -> WEB_PREFERENCES`<br>`packages/desktop/electron/main/index.ts:277 WEB_PREFERENCES: contextIsolation: true, nodeIntegration: false, sandbox: true`<br>`packages/desktop/electron/main/index.ts:606 -> WEB_PREFERENCES`<br>`packages/desktop/electron/main/keep-page.ts:182 sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true`<br>`packages/desktop/electron/main/keep-page.ts:207 sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: false` |
| Fuses set in the builder | none set |
| Hardened runtime | `false` |
| Content-Security-Policy meta tag | present; unsafe-inline allowed; unsafe-eval not allowed; connect-src `'self' ws: aleph-asset: aleph-map:` |
| IPC channels with no schema | 201 of 199 registry channels and 2 direct handlers that take arguments. A channel counts as checked when its handler calls `parse`, `safeParse`, `validate*`, `assert*` or `check*`: 0 registry channels and 0 direct handlers do |
| `shell.openExternal`, `openPath`, `showItemInFolder` call sites | `packages/desktop/electron/main/ipc/index.ts:476 shell.openPath`<br>`packages/desktop/electron/main/ipc/index.ts:479 shell.showItemInFolder`<br>`packages/desktop/electron/main/ipc/index.ts:484 shell.showItemInFolder`<br>`packages/desktop/electron/main/ipc/index.ts:649 shell.openExternal`<br>`packages/desktop/electron/main/menu.ts:135 shell.openExternal`<br>`packages/desktop/electron/main/window-guard.ts:15 shell.openExternal`<br>`packages/desktop/electron/main/window-guard.ts:21 shell.openExternal`<br>`packages/desktop/electron/main/workspace.ts:107 shell.showItemInFolder`<br>`packages/desktop/electron/main/workspace.ts:212 shell.openExternal` |
| SQL built by interpolation | 368 call sites in source (38 more in tests and tooling) whose SQL text holds an interpolation, counted by syntax. The call-site audit read about 150 interpolated strings by hand and found each to be a constant, a table name from the code, a list of `?`, a number or a fixed operator |
| `eval` and `new Function` | none |
| HTML sinks (`innerHTML`, `dangerouslySetInnerHTML`, `insertAdjacentHTML`, `document.write`) | 8: `packages/desktop/src/components/GroupHead.tsx:83 dangerouslySetInnerHTML`, `packages/desktop/src/components/OutlineItem.tsx:4209 dangerouslySetInnerHTML`, `packages/desktop/src/components/PillWidget.tsx:535 dangerouslySetInnerHTML`, `packages/desktop/src/hooks/useEditLinkLabel.ts:44 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:168 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:179 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:353 innerHTML`, `packages/site/src/lib/demo.ts:133 innerHTML` |
| `child_process` call sites | 6: `packages/desktop/electron/main/history/git.ts:70 execFile`, `packages/desktop/electron/main/history/git.ts:88 spawnSync`, `packages/desktop/electron/main/history/git.ts:101 spawnSync`, `packages/desktop/electron/main/platform.ts:65 execFileSync`, `packages/desktop/electron/main/platform.ts:100 execFile`, `packages/desktop/electron/main/platform.ts:127 execFile` |

The SQL interpolation sites are listed in baseline.json: `packages/desktop/electron/main/change-set-check.ts:52`, `packages/desktop/electron/main/change-sets.ts:294`, `packages/desktop/electron/main/change-sets.ts:444`, `packages/desktop/electron/main/change-sets.ts:493`, `packages/desktop/electron/main/change-sets.ts:498`, `packages/desktop/electron/main/change-sets.ts:512`, `packages/desktop/electron/main/change-sets.ts:514`, `packages/desktop/electron/main/change-sets.ts:533`, and 360 more in baseline.json.

## 10. Tests

| Package | Test files | Test cases | Source files | Source lines | Test lines | Skips | Onlys |
| --- | --- | --- | --- | --- | --- | --- | --- |
| api | 1 | 1 | 7 | 95 | 8 | 0 | 0 |
| desktop | 614 | 4,218 | 719 | 151,142 | 126,056 | 1 | 15 |
| embeddings | 0 | 0 | 4 | 236 | 0 | 0 | 0 |
| org | 30 | 327 | 27 | 6,102 | 4,812 | 0 | 0 |
| shared | 33 | 269 | 74 | 11,326 | 3,372 | 0 | 0 |
| site | 16 | 107 | 15 | 750 | 1,936 | 2 | 0 |

Skips and todo tests: `packages/desktop/e2e/text-fields.spec.ts:531`, `packages/site/e2e/drawings.spec.ts:268`, `packages/site/e2e/og.spec.ts:9`. Onlys: `packages/desktop/audit/graph/src/app-draw.ts:143`, `packages/desktop/audit/graph/src/app-gpu-layout.ts:177`, `packages/desktop/audit/graph/src/app-levels.ts:198`, `packages/desktop/audit/graph/src/app-levels.ts:226`, `packages/desktop/audit/graph/src/app-levels.ts:276`, `packages/desktop/audit/graph/src/app-levels.ts:361`, `packages/desktop/audit/graph/src/draw.ts:15`, `packages/desktop/audit/graph/src/draw.ts:73`, `packages/desktop/audit/graph/src/draw.ts:138`, `packages/desktop/audit/graph/src/layout.ts:16`, `packages/desktop/audit/graph/src/layout.ts:49`, `packages/desktop/audit/graph/src/layout.ts:65`, `packages/desktop/e2e/tag-wave.spec.ts:196`, `packages/desktop/e2e/tag-wave.spec.ts:196`, `packages/desktop/src/hooks/useZoomPan.ts:111`. A `test.skip(condition)` inside an end-to-end test counts as a skip.

**Coverage: not measured.** A coverage run executes the unit suite (the desktop package alone is about 3,400 tests, 15 minutes on one worker), the brief for this run forbids the full suite, and the coverage provider is not a dependency of any package. CH1 sets coverage floors from a full run at a stage end.

**Mutation score: not measured.** Stryker runs the suite once per mutant and needs its Vitest runner beside the project. CH4 (the test audit) scopes it to @aleph/org and @aleph/shared.

## 11. Comments

TODO: 15, FIXME: 0. TODO sites: `packages/desktop/e2e/task-blocks.spec.ts:2`, `packages/desktop/e2e/task-blocks.spec.ts:162`, `packages/desktop/electron/main/services/placements.ts:1192`, `packages/desktop/electron/main/services/tag-tasks.ts:3`, `packages/desktop/electron/main/services/task-blocks.test.ts:1`, `packages/desktop/src/components/Outliner.tsx:203`, `packages/desktop/src/hooks/useBlockEditor.ts:120`, `packages/desktop/src/hooks/useBlockEditor.ts:1301`, `packages/desktop/src/hooks/useTaskActions.ts:54`, `packages/desktop/src/lib/task.ts:7`, `packages/desktop/src/lib/task.ts:24`, `packages/org/src/task-keyword.ts:3`, `packages/org/src/task-keyword.ts:6`, `packages/org/src/types.ts:201`, `packages/shared/src/types/block.ts:95`.

Comment lines per code line: 0.235 over everything, 0.343 in source, 0.126 in tests.

| Package | Code lines | Comment lines | Comments per code line |
| --- | --- | --- | --- |
| api | 89 | 3 | 0.034 |
| desktop | 217,818 | 49,774 | 0.229 |
| embeddings | 184 | 37 | 0.201 |
| org | 7,894 | 2,199 | 0.279 |
| shared | 9,971 | 3,664 | 0.367 |
| site | 2,841 | 407 | 0.143 |

| Folder | Code lines | Comment lines | Comments per code line |
| --- | --- | --- | --- |
| `api/(root)` | 7 | 0 | 0 |
| `api/src` | 82 | 3 | 0.037 |
| `desktop/(root)` | 80 | 54 | 0.675 |
| `desktop/audit` | 8,297 | 1,185 | 0.143 |
| `desktop/e2e` | 38,700 | 5,621 | 0.145 |
| `desktop/electron` | 96,917 | 23,002 | 0.237 |
| `desktop/scripts` | 1,845 | 338 | 0.183 |
| `desktop/src` | 70,447 | 19,325 | 0.274 |
| `desktop/test-support` | 1,532 | 249 | 0.163 |
| `embeddings/src` | 184 | 37 | 0.201 |
| `org/(root)` | 4 | 0 | 0 |
| `org/src` | 7,890 | 2,199 | 0.279 |
| `shared/(root)` | 7 | 0 | 0 |
| `shared/scripts` | 114 | 6 | 0.053 |
| `shared/src` | 9,850 | 3,658 | 0.371 |
| `site/(root)` | 47 | 25 | 0.532 |
| `site/e2e` | 679 | 81 | 0.119 |
| `site/scripts` | 680 | 87 | 0.128 |
| `site/src` | 508 | 154 | 0.303 |
| `site/test` | 927 | 60 | 0.065 |

The least commented source files (200 or more code lines):

| File | Code lines | Comment lines | Ratio |
| --- | --- | --- | --- |
| `packages/desktop/src/assets/icons/fluent-icons.ts` | 262 | 4 | 0.015 |
| `packages/desktop/electron/main/services/connection-query.ts` | 265 | 14 | 0.053 |
| `packages/shared/src/formula/functions.ts` | 312 | 20 | 0.064 |
| `packages/shared/src/formula/evaluate.ts` | 258 | 17 | 0.066 |
| `packages/desktop/electron/main/db/schema.ts` | 240 | 19 | 0.079 |
| `packages/desktop/src/components/settings/EmojiPanel.tsx` | 235 | 20 | 0.085 |
| `packages/desktop/electron/main/services/connection-tools.ts` | 731 | 64 | 0.088 |
| `packages/desktop/src/components/PdfViewer.tsx` | 592 | 62 | 0.105 |
| `packages/desktop/src/lib/graph-canvas.ts` | 208 | 24 | 0.115 |
| `packages/shared/src/formula/oracle/corpus.ts` | 250 | 31 | 0.124 |

The most commented (100 or more code lines):

| File | Code lines | Comment lines | Ratio |
| --- | --- | --- | --- |
| `packages/org/src/types.ts` | 142 | 214 | 1.507 |
| `packages/shared/src/types/block.ts` | 462 | 684 | 1.481 |
| `packages/org/src/serialize-types.ts` | 127 | 180 | 1.417 |
| `packages/desktop/src/lib/decoration.ts` | 197 | 261 | 1.325 |
| `packages/shared/src/types/outline-edit.ts` | 115 | 119 | 1.035 |

Suppressions with no reason beside them (`eslint-disable` without `-- why`, `@ts-expect-error` and `@ts-ignore` with no text): 11. `packages/desktop/audit/graph/src/fa2worker.ts:5 @ts-expect-error`, `packages/desktop/src/components/OtherNamesEditor.tsx:30 eslint-disable`, `packages/desktop/src/components/OutlineItem.tsx:2695 eslint-disable`, `packages/desktop/src/components/OutlineItem.tsx:2700 eslint-disable`, `packages/desktop/src/components/Outliner.tsx:214 eslint-disable`, `packages/desktop/src/components/SearchClauseRow.tsx:958 eslint-disable`, `packages/desktop/src/components/map/MapSection.tsx:307 eslint-disable`, `packages/desktop/src/hooks/useMentionTagPopups.ts:136 eslint-disable`, `packages/desktop/src/services/history/history-store.ts:540 eslint-disable`, `packages/desktop/src/services/history/history-store.ts:567 eslint-disable`, `packages/desktop/src/services/history/history-store.ts:585 eslint-disable`.

## 12. Hotspots

Source files only. The score is commits that changed the file (renames not followed) times the sum of its functions' cyclomatic complexity.

| Order | File | Commits | Cyclomatic sum | Lines | Score |
| --- | --- | --- | --- | --- | --- |
| 1 | `packages/desktop/src/components/OutlineItem.tsx` | 320 | 1,383 | 4,546 | 442,560 |
| 2 | `packages/desktop/electron/main/workspace-session.ts` | 117 | 1,244 | 3,947 | 145,548 |
| 3 | `packages/desktop/src/components/Outliner.tsx` | 178 | 619 | 2,082 | 110,182 |
| 4 | `packages/desktop/electron/main/services/blocks.ts` | 150 | 613 | 4,082 | 91,950 |
| 5 | `packages/desktop/src/components/GraphView.tsx` | 76 | 848 | 3,386 | 64,448 |
| 6 | `packages/desktop/electron/main/services/placements.ts` | 119 | 392 | 3,044 | 46,648 |
| 7 | `packages/desktop/src/lib/ipc.ts` | 178 | 219 | 1,921 | 38,982 |
| 8 | `packages/desktop/src/services/history/history-store.ts` | 80 | 487 | 1,365 | 38,960 |
| 9 | `packages/desktop/src/components/outliner/canvasHooks.ts` | 62 | 580 | 1,889 | 35,960 |
| 10 | `packages/desktop/src/App.tsx` | 131 | 264 | 1,511 | 34,584 |
| 11 | `packages/desktop/src/hooks/useBlockEditor.ts` | 80 | 420 | 1,714 | 33,600 |
| 12 | `packages/desktop/src/components/PropertyValueOutlineItem.tsx` | 108 | 290 | 1,159 | 31,320 |
| 13 | `packages/desktop/src/lib/editor-dom.ts` | 41 | 763 | 1,979 | 31,283 |
| 14 | `packages/desktop/electron/main/org-sync/load.ts` | 108 | 288 | 1,520 | 31,104 |
| 15 | `packages/desktop/electron/main/org-sync/reload.ts` | 39 | 628 | 1,961 | 24,492 |
| 16 | `packages/org/src/serialize.ts` | 71 | 338 | 927 | 23,998 |
| 17 | `packages/desktop/electron/main/services/search.ts` | 60 | 385 | 1,692 | 23,100 |
| 18 | `packages/desktop/src/contexts/DataVersion.tsx` | 38 | 536 | 1,773 | 20,368 |
| 19 | `packages/desktop/electron/main/org-sync/serialize-data.ts` | 64 | 285 | 1,280 | 18,240 |
| 20 | `packages/desktop/electron/main/ipc/index.ts` | 69 | 262 | 760 | 18,078 |

## The gates that hold these numbers

Stage CH1 (`docs/plans/code-health.md`) put a command behind each measure. They are described in `docs/quality/gates.md`; this section says which number each one holds.

- **The ratchet** (`pnpm check:ratchet`): the counters of measure 3, 10 and 11 (`as any`, `as unknown as`, `@ts-ignore`, `eslint-disable`, skipped and focused tests, TODO, FIXME) against ceilings in `docs/quality/ratchet.json`; every file over 1,000 lines against its ceiling in `docs/quality/file-size-ceilings.json` (measure 1; ESLint's own freeze of `max-lines` lets a frozen file grow, the ceiling does not); and the numbers of this baseline, of the suppressions and of the other gates' frozen lists against the last commit. A number rises only in a commit whose message starts with `ratchet:`.

- **The commit hook** (`lefthook.yml`, installed by `pnpm install`): on each commit the changed files go through ESLint (the frozen suppressions held), a Prettier check that rewrites nothing and spares a file that did not match at HEAD, the type check of their packages, and the whole-repo checks of dead code, architecture and duplication, a secrets scan and the ratchet; the commit message is read for the `ratchet:` marker. It takes 4 to 17 seconds on commits of 1 to 200 files, against a budget of 30.

- **The Claude Code hooks** (`.claude/settings.json`): after each edit of a TypeScript file ESLint, the Prettier check and the size ceiling run on that file; a session may not edit a gate's configuration, the suppressions, the baseline or the ratchet, skip the commit hooks, freeze new violations or make a `ratchet:` commit (the user can allow an edit for one session with `ALEPH_GATES_OVERRIDE`); and a session that is about to end runs the ratchet and the commit hook's checks on what it changed, and goes on until they pass, within 50 seconds and three tries at one failure.

- **The supply chain**: a dependency a `package.json` gains needs a line in `docs/dependencies.md` with its reason, checked by `pnpm check:dependencies`, which also reads the lockfile's hosts and hashes (measure 8); `pnpm audit:deps` and `pnpm audit:osv` fail on an advisory that is not on `docs/quality/advisories-known.json`, the list of the day the gates went in. The packaged-app spec (`packages/desktop/e2e/packaged-app.spec.ts`, measure 9) reads the build's window settings, page policy and fuses and holds each no weaker than it was.

## Not measured, and why

- **Test coverage and mutation score** (measure 10): see section 10.
- **Files outside the count:** 10 `.mjs`, 6 `.cjs`, 5 `.d.ts`, 33 `.swift`, 35 `.astro` under `packages/` (fixtures aside), and the phone's Swift (`packages/mobile`). The Astro pages of the site are not TypeScript files.
- **Files with no tsconfig** are measured for size, complexity, counters, comments and duplication, and left out of the type-aware lint and the type coverage (section 4).
- **What no command can check** (the plan names three): whether a component breaks rule 10, whether a comment says why, whether a new name is a synonym of an old one. The proxies are measures 5, 7 and 11.

## How long each tool took

<!-- timings:begin (not deterministic: the comparison leaves this section out) -->

Seconds of wall-clock time on 10 cores, 16 GB, darwin arm64, one tool at a time. These change from run to run; CH1's hook design reads them. The same numbers are in `docs/quality/baseline-timings.json`.

| Tool | Seconds |
| --- | --- |
| syntax scan (TypeScript API, every file) | 1.4 |
| git history (commits per file) | 0.1 |
| eslint: function length and complexity | 6.8 |
| eslint strict-type-checked: api | 0.9 |
| eslint strict-type-checked: desktop-main | 11.3 |
| eslint strict-type-checked: desktop-renderer | 11.5 |
| eslint strict-type-checked: embeddings | 0.8 |
| eslint strict-type-checked: org | 1.9 |
| eslint strict-type-checked: shared | 2.1 |
| eslint strict-type-checked: site | 1.9 |
| type-coverage: api | 0.6 |
| type-coverage: desktop-main | 4.0 |
| type-coverage: desktop-renderer | 5.4 |
| type-coverage: embeddings | 0.4 |
| type-coverage: org | 0.9 |
| type-coverage: shared | 0.9 |
| type-coverage: site | 1.2 |
| jscpd: source | 0.2 |
| jscpd: source, names and literals ignored | 0.2 |
| jscpd: all files | 0.3 |
| knip | 1.7 |
| dependency-cruiser | 1.7 |
| semgrep (4 rule packs) | 15.7 |
| gitleaks (whole history) | 1.5 |
| pnpm audit | 4.1 |
| pnpm audit --prod | 1.9 |
| install scripts (installed packages) | 0.1 |
| npm registry (publish dates of direct dependencies) | 6.1 |
| **all together** | **88.1** |

<!-- timings:end -->
