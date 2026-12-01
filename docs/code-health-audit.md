# Code health ledger

The fourth ledger, beside the architecture audit, the design system and the efficiency audit. It holds the twelve measures of `docs/plans/code-health.md` as one run of `pnpm quality:baseline` (in `packages/desktop`) wrote them. The numbers are in `docs/quality/baseline.json`, which CH1's ratchet compares against. This file is written whole by the script: change nothing here by hand.

Measured: 1,563 TypeScript files, 310,742 lines (166,546 source, 133,192 test, 11,004 tooling), under `packages/` (declaration files, JavaScript, Astro pages and the phone's Swift are left out). The tree is `packages/` at git tree `cde0e335d8a9`. Two runs on one tree write the same baseline and the same ledger; only the timings section at the end differs.

Tools and versions: eslint 10.16.0, knip 6.49.0, jscpd 5.4.3, dependency-cruiser 18.9.0, semgrep 1.187.0, gitleaks 8.30.1, typescript 5.9.3, typescript-eslint 8.74.0, eslint-plugin-sonarjs 4.2.3, type-coverage 2.31.2, pnpm 9.0.0.

## The twelve measures at a glance

| # | Measure | Headline | Worst offender |
| --- | --- | --- | --- |
| 1 | Size | 7 files over 2,000 lines, 34 over 1,000, 109 over 500; 362 functions over 100 lines | largest file `packages/desktop/src/components/OutlineItem.tsx:1`: 4,547<br>longest function `packages/desktop/src/components/OutlineItem.tsx:346`: 4,155 |
| 2 | Complexity | 436 functions over cognitive 15; 204 over cyclomatic 20 | highest cognitive complexity `packages/desktop/electron/main/services/outline-edit.test.ts:627`: 467<br>highest cyclomatic complexity `packages/desktop/src/components/OutlineItem.tsx:346`: 449 |
| 3 | Type safety | api 91.16%, desktop-main 98.43%, desktop-renderer 98.92%, embeddings 95.22%, org 98.17%, shared 98.52%, site 98.4%; 14 `as any`, 302 `as unknown as` | lowest type coverage (program) `packages/api/tsconfig.json`: api 91.16%<br>most untyped identifiers (strict) `packages/desktop/src/components/GraphView.tsx:1`: 222<br>most non-null assertions `packages/desktop/src/components/GraphView.tsx:1`: 171 |
| 4 | Lint | 8,715 violations of strict-type-checked, 44 rules | rule with most violations (@typescript-eslint/no-non-null-assertion), first site `packages/desktop/audit/budget-check.ts:75`: 4,475<br>file with most violations `packages/desktop/src/components/GraphView.tsx:156`: 236 |
| 5 | Duplication | 0.71% of source lines, 113 clones (2.76%, 850 clones with tests) | largest clone (source) `packages/org/src/fragment.ts:88`: 32 |
| 6 | Dead code | 2 unused files, 190 unused exports, 43 unused types, 5 unused dependencies | file with most unused exports and types `packages/desktop/electron/main/db/seed.ts:1`: 7 |
| 7 | Architecture | 71 components import the data service, 5 main-to-renderer imports, 120 import cycles | rule with most violations (no-circular), first edge `packages/desktop/electron/main/change-set-check.ts`: 160<br>longest import cycle `packages/desktop/electron/main/db/index.ts:1`: 12 |
| 8 | Dependencies | 77 direct; 79 known advisories (13 production); 5 with install scripts; 5 published in the 30 days before the lockfile | project with most direct dependencies `packages/desktop/package.json:1`: 61<br>critical advisory in proxy-addr, reached from packages/api `packages/api/package.json:1`: proxy-addr vulnerable to IP spoofing via IPv4-mapped IPv6 trust subnet |
| 9 | Security | 3 semgrep findings; 7 gitleaks hits; 236 IPC channels with no schema; 367 SQL call sites built by interpolation | semgrep finding `packages/desktop/src/components/PillWidget.tsx:535`: WARNING react-dangerouslysetinnerhtml<br>SQL built by interpolation (first of the count) `packages/desktop/electron/main/change-set-check.ts:52`: 367 |
| 10 | Tests | 4,795 test cases; 3 skips, 15 onlys; coverage and mutation not measured | file with most skips and onlys `packages/desktop/audit/graph/src/app-levels.ts:198`: 4 |
| 11 | Comments | 15 TODO, 0 FIXME; 0.345 comment lines per code line in source; 11 suppressions with no reason | least commented large source file `packages/desktop/src/assets/icons/fluent-icons.ts:1`: 0.015<br>a TODO `packages/desktop/e2e/task-blocks.spec.ts:2`: 15 |
| 12 | Hotspots | the files that are large, complex and changed often | highest hotspot score `packages/desktop/src/components/OutlineItem.tsx:1`: 441,815 |

## The sizing for the burn-down (CH3)

**7 files are over 2,000 lines** (6 source, 1 test). At one file a session, that is the number of sessions CH3's step 4 holds. In hotspot order, the first to split first (hotspot is the file's commit count times the sum of its functions' cyclomatic complexity):

| Order | File | Lines | Kind | Commits | Cyclomatic sum | Hotspot |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `packages/desktop/src/components/OutlineItem.tsx` | 4,547 | source | 319 | 1,385 | 441,815 |
| 2 | `packages/desktop/electron/main/workspace-session.ts` | 3,876 | source | 112 | 1,191 | 133,392 |
| 3 | `packages/desktop/src/components/Outliner.tsx` | 2,082 | source | 177 | 619 | 109,563 |
| 4 | `packages/desktop/electron/main/services/blocks.ts` | 4,082 | source | 149 | 613 | 91,337 |
| 5 | `packages/desktop/src/components/GraphView.tsx` | 3,386 | source | 76 | 848 | 64,448 |
| 6 | `packages/desktop/electron/main/services/placements.ts` | 3,036 | source | 118 | 392 | 46,256 |
| 7 | `packages/desktop/electron/main/org-sync/reload.test.ts` | 2,027 | test | 39 | 390 | 15,210 |

A file of 2,000 lines is about 27,000 tokens and one of 4,500 about 60,000, at roughly 13 tokens a line.

## 1. Size

| Package | Files | Lines | > 500 | > 1,000 | > 2,000 |
| --- | --- | --- | --- | --- | --- |
| api | 9 | 111 | 0 | 0 | 0 |
| desktop | 1,363 | 284,063 | 102 | 32 | 7 |
| embeddings | 4 | 236 | 0 | 0 | 0 |
| org | 58 | 10,640 | 4 | 0 | 0 |
| shared | 90 | 12,078 | 3 | 2 | 0 |
| site | 39 | 3,614 | 0 | 0 | 0 |

| Folder | Files | Lines | > 500 | > 1,000 | > 2,000 |
| --- | --- | --- | --- | --- | --- |
| `api/(root)` | 1 | 8 | 0 | 0 | 0 |
| `api/src` | 8 | 103 | 0 | 0 | 0 |
| `desktop/(root)` | 3 | 137 | 0 | 0 | 0 |
| `desktop/audit` | 39 | 9,851 | 3 | 1 | 0 |
| `desktop/e2e` | 248 | 47,694 | 16 | 2 | 0 |
| `desktop/electron` | 486 | 126,224 | 52 | 15 | 4 |
| `desktop/scripts` | 9 | 2,367 | 1 | 0 | 0 |
| `desktop/src` | 563 | 95,914 | 29 | 14 | 3 |
| `desktop/test-support` | 15 | 1,876 | 1 | 0 | 0 |
| `embeddings/src` | 4 | 236 | 0 | 0 | 0 |
| `org/(root)` | 1 | 5 | 0 | 0 | 0 |
| `org/src` | 57 | 10,635 | 4 | 0 | 0 |
| `shared/(root)` | 1 | 8 | 0 | 0 | 0 |
| `shared/src` | 89 | 12,070 | 3 | 2 | 0 |
| `site/(root)` | 3 | 84 | 0 | 0 | 0 |
| `site/e2e` | 5 | 832 | 0 | 0 | 0 |
| `site/scripts` | 5 | 844 | 0 | 0 | 0 |
| `site/src` | 15 | 750 | 0 | 0 | 0 |
| `site/test` | 11 | 1,104 | 0 | 0 | 0 |

The 20 largest files:

| File | Lines | Kind |
| --- | --- | --- |
| `packages/desktop/src/components/OutlineItem.tsx` | 4,547 | source |
| `packages/desktop/electron/main/services/blocks.ts` | 4,082 | source |
| `packages/desktop/electron/main/workspace-session.ts` | 3,876 | source |
| `packages/desktop/src/components/GraphView.tsx` | 3,386 | source |
| `packages/desktop/electron/main/services/placements.ts` | 3,036 | source |
| `packages/desktop/src/components/Outliner.tsx` | 2,082 | source |
| `packages/desktop/electron/main/org-sync/reload.test.ts` | 2,027 | test |
| `packages/desktop/src/lib/editor-dom.ts` | 1,979 | source |
| `packages/desktop/electron/main/org-sync/reload.ts` | 1,961 | source |
| `packages/desktop/src/lib/ipc.ts` | 1,926 | source |
| `packages/desktop/src/components/outliner/canvasHooks.ts` | 1,889 | source |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 1,789 | test |
| `packages/desktop/src/contexts/DataVersion.tsx` | 1,773 | source |
| `packages/desktop/src/hooks/useBlockEditor.ts` | 1,714 | source |
| `packages/desktop/electron/main/services/search.ts` | 1,692 | source |
| `packages/desktop/src/lib/graph-gl.ts` | 1,682 | source |
| `packages/shared/src/outline-edits.ts` | 1,674 | source |
| `packages/desktop/electron/main/document/document.ts` | 1,670 | source |
| `packages/desktop/electron/main/document/devices.test.ts` | 1,642 | test |
| `packages/desktop/e2e/undo-gestures.spec.ts` | 1,604 | test |

Functions over 100 lines: 362 (desktop 345, embeddings 1, org 12, shared 2, site 2). The 10 longest, the first 30 in baseline.json:

| Function | Where | Lines |
| --- | --- | --- |
| Function 'OutlineItemRow' | `packages/desktop/src/components/OutlineItem.tsx:346` | 4,155 |
| Function 'createWorkspaceSession' | `packages/desktop/electron/main/workspace-session.ts:441` | 3,436 |
| Function 'open' | `packages/desktop/electron/main/workspace-session.ts:503` | 3,255 |
| Function 'GraphView' | `packages/desktop/src/components/GraphView.tsx:477` | 2,910 |
| Arrow function | `packages/desktop/src/components/GraphView.tsx:939` | 2,143 |
| Function 'useBlockEditor' | `packages/desktop/src/hooks/useBlockEditor.ts:155` | 1,540 |
| Function 'DataVersionProvider' | `packages/desktop/src/contexts/DataVersion.tsx:470` | 1,187 |
| Arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:626` | 975 |
| Function 'PropertyValueRow' | `packages/desktop/src/components/PropertyValueOutlineItem.tsx:150` | 941 |
| Function 'useOutlinerDnD' | `packages/desktop/src/components/outliner/useOutlinerDnD.tsx:122` | 892 |

## 2. Complexity

Cognitive complexity over 15 (SonarSource's measure): 436 functions (desktop 378, embeddings 1, org 29, shared 21, site 7). The 10 worst:

| Function | Where | Score |
| --- | --- | --- |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:627` | 467 |
| Async function 'applyCommand' | `packages/desktop/src/services/history/history-store.ts:875` | 260 |
| Function 'OutlineItemRow' | `packages/desktop/src/components/OutlineItem.tsx:346` | 232 |
| Generator function 'planReloadSteps' | `packages/desktop/electron/main/org-sync/reload.ts:494` | 205 |
| Function 'openWorkspaceIndex' | `packages/desktop/electron/main/open-workspace.ts:258` | 161 |
| Function 'readInPart' | `packages/org/src/part.ts:331` | 150 |
| Function 'measure' | `packages/desktop/audit/graph/src/layout-measures.ts:36` | 141 |
| Function 'parseLines' | `packages/org/src/parse.ts:284` | 130 |
| Arrow function | `packages/desktop/src/components/PillWidget.tsx:344` | 123 |
| Async arrow function | `packages/desktop/src/hooks/useBlockEditor.ts:941` | 120 |

Cyclomatic complexity over 20: 204 functions (desktop 180, org 15, shared 8, site 1). The 10 worst:

| Function | Where | Score |
| --- | --- | --- |
| Function 'OutlineItemRow' | `packages/desktop/src/components/OutlineItem.tsx:346` | 449 |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:627` | 233 |
| Async function 'applyCommand' | `packages/desktop/src/services/history/history-store.ts:875` | 178 |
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
| desktop-main | 98.43% | 287,197 / 291,792 | 4,595 |
| desktop-renderer | 98.92% | 182,496 / 184,497 | 2,001 |
| embeddings | 95.22% | 478 / 502 | 24 |
| org | 98.17% | 22,287 / 22,702 | 415 |
| shared | 98.52% | 21,016 / 21,332 | 316 |
| site | 98.4% | 8,822 / 8,965 | 143 |

Counters (the baseline lists the file and line of each, except the two marked):

| Counter | Total | Source / test / tooling | By package |
| --- | --- | --- | --- |
| `as any` | 14 | 0 / 14 / 0 | desktop 14 |
| `as unknown as T` | 302 | 40 / 214 / 48 | desktop 293, org 4, shared 2, site 3 |
| `<any>x` | 0 | 0 / 0 / 0 |  |
| `@ts-ignore` | 0 | 0 / 0 / 0 |  |
| `@ts-expect-error` | 3 | 0 / 0 / 3 | desktop 3 |
| `@ts-nocheck` | 0 | 0 / 0 / 0 |  |
| `eslint-disable` | 10 | 10 / 0 / 0 | desktop 10 |
| non-null `!` (per-file counts only) | 6,243 | 1,963 / 3,809 / 471 | desktop 5,430, embeddings 19, org 397, shared 275, site 122 |
| the `any` keyword anywhere (per-file counts only) | 54 | 0 / 35 / 19 | desktop 54 |
| `catch` with no statement | 131 | 76 / 54 / 1 | desktop 131 |
| skipped or todo tests | 3 | 0 / 3 / 0 | desktop 1, site 2 |
| `.only` tests | 15 | 1 / 2 / 12 | desktop 15 |

Empty `catch` blocks: 131, of which 8 hold no comment either. The plan's rule is that a catch rethrows, logs or carries a reason. Sites: `packages/desktop/audit/harness.ts:418`, `packages/desktop/audit/large-write.spec.ts:184`, `packages/desktop/audit/long-lists.spec.ts:147`, `packages/desktop/audit/outside-reload.spec.ts:240`, `packages/desktop/audit/rename.spec.ts:230`, `packages/desktop/audit/take.spec.ts:70`, `packages/desktop/e2e/attachments.spec.ts:635`, `packages/desktop/e2e/graph-drag.spec.ts:218`, `packages/desktop/electron/main/change-set-check.ts:227`, `packages/desktop/electron/main/change-sets.test.ts:623`, `packages/desktop/electron/main/check-job.ts:52`, `packages/desktop/electron/main/db/search-words.test.ts:134`, and 119 more in baseline.json.

`as any` sites: `packages/desktop/src/services/history/history-store.test.ts:748`, `packages/desktop/src/services/history/history-store.test.ts:836`, `packages/desktop/src/services/history/history-store.test.ts:885`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:41`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:61`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:73`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:88`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:102`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:113`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:127`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:136`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:142`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:151`, `packages/desktop/src/services/history/text-edit-coalesce.test.ts:160`.

`@ts-expect-error` sites: `packages/desktop/audit/graph/src/fa2worker.ts:3`, `packages/desktop/audit/graph/src/fa2worker.ts:5`, `packages/desktop/electron.vite.config.ts:3`. `eslint-disable` sites: `packages/desktop/src/components/OtherNamesEditor.tsx:30`, `packages/desktop/src/components/OutlineItem.tsx:2696`, `packages/desktop/src/components/OutlineItem.tsx:2701`, `packages/desktop/src/components/Outliner.tsx:214`, `packages/desktop/src/components/SearchClauseRow.tsx:958`, `packages/desktop/src/components/map/MapSection.tsx:307`, `packages/desktop/src/hooks/useMentionTagPopups.ts:136`, `packages/desktop/src/services/history/history-store.ts:540`, `packages/desktop/src/services/history/history-store.ts:567`, `packages/desktop/src/services/history/history-store.ts:585`.

Files with the most untyped identifiers (strict mode):

| File | Untyped |
| --- | --- |
| `packages/desktop/src/components/GraphView.tsx` | 222 |
| `packages/desktop/electron/main/services/blocks.ts` | 214 |
| `packages/shared/src/outline-edits.test.ts` | 162 |
| `packages/desktop/electron/main/copy-review.test.ts` | 150 |
| `packages/desktop/src/lib/graph-settle.ts` | 122 |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 120 |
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
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 89 |
| `packages/desktop/src/lib/graph-gl.ts` | 78 |
| `packages/org/src/part.ts` | 74 |
| `packages/desktop/e2e/tag-chip-hover-motion.spec.ts` | 66 |
| `packages/desktop/audit/crdt/measure.ts` | 63 |

## 4. Lint

typescript-eslint `strictTypeChecked` with ESLint's recommended rules, one run per tsconfig program, inline `eslint-disable` comments ignored. 305 files belong to no tsconfig (the end-to-end specs, the audit harness, test helpers) and are not linted here. 0 files did not parse.

| Program | Files linted | Violations |
| --- | --- | --- |
| api | 8 | 3 |
| desktop-main | 498 | 4,254 |
| desktop-renderer | 563 | 3,317 |
| embeddings | 4 | 24 |
| org | 57 | 490 |
| shared | 89 | 379 |
| site | 39 | 248 |

| Package | Violations | Its top rules |
| --- | --- | --- |
| api | 3 | `@typescript-eslint/no-unused-vars` 1, `@typescript-eslint/require-await` 1, `@typescript-eslint/restrict-template-expressions` 1 |
| desktop | 7,571 | `@typescript-eslint/no-non-null-assertion` 3,662, `@typescript-eslint/no-confusing-void-expression` 1,375, `@typescript-eslint/restrict-template-expressions` 1,195, `@typescript-eslint/no-unnecessary-condition` 292 |
| embeddings | 24 | `@typescript-eslint/no-non-null-assertion` 19, `@typescript-eslint/no-unsafe-assignment` 3, `@typescript-eslint/no-unsafe-argument` 2 |
| org | 490 | `@typescript-eslint/no-non-null-assertion` 397, `@typescript-eslint/restrict-template-expressions` 72, `@typescript-eslint/no-unnecessary-condition` 8, `@typescript-eslint/no-unnecessary-template-expression` 4 |
| shared | 379 | `@typescript-eslint/no-non-null-assertion` 275, `@typescript-eslint/restrict-template-expressions` 53, `@typescript-eslint/no-unused-vars` 16, `@typescript-eslint/no-unnecessary-type-assertion` 12 |
| site | 248 | `@typescript-eslint/no-non-null-assertion` 122, `@typescript-eslint/no-unnecessary-type-assertion` 72, `@typescript-eslint/restrict-template-expressions` 27, `@typescript-eslint/no-unsafe-assignment` 9 |

The 15 rules with the most violations:

| Rule | Violations | Files | First site |
| --- | --- | --- | --- |
| `@typescript-eslint/no-non-null-assertion` | 4,475 | 489 | `packages/desktop/audit/budget-check.ts:75` |
| `@typescript-eslint/no-confusing-void-expression` | 1,388 | 323 | `packages/desktop/electron/main/audit.ts:441` |
| `@typescript-eslint/restrict-template-expressions` | 1,348 | 298 | `packages/api/src/index.ts:24` |
| `@typescript-eslint/no-unnecessary-condition` | 312 | 103 | `packages/desktop/electron/main/audit.ts:130` |
| `@typescript-eslint/no-unnecessary-type-assertion` | 242 | 96 | `packages/desktop/electron/main/audit.ts:196` |
| `@typescript-eslint/require-await` | 222 | 46 | `packages/api/src/services/blocks.ts:5` |
| `@typescript-eslint/no-unsafe-member-access` | 112 | 14 | `packages/desktop/electron/main/change-sets.test.ts:331` |
| `@typescript-eslint/no-unused-vars` | 93 | 44 | `packages/api/src/routers/blocks.ts:1` |
| `@typescript-eslint/no-unsafe-assignment` | 61 | 23 | `packages/desktop/electron/main/copy-review.test.ts:16` |
| `@typescript-eslint/no-misused-promises` | 50 | 10 | `packages/desktop/src/App.tsx:265` |
| `@typescript-eslint/no-invalid-void-type` | 46 | 3 | `packages/desktop/src/components/outliner/canvasHooks.ts:1256` |
| `@typescript-eslint/no-unsafe-call` | 42 | 3 | `packages/desktop/electron.vite.config.ts:10` |
| `@typescript-eslint/no-unsafe-argument` | 38 | 20 | `packages/desktop/electron/main/audit.ts:443` |
| `@typescript-eslint/no-floating-promises` | 36 | 17 | `packages/desktop/electron/main/link-preview.ts:121` |
| `@typescript-eslint/unbound-method` | 31 | 18 | `packages/desktop/electron/main/audit.ts:285` |

The 10 files with the most violations (the first line a violation sits on):

| File | Violations | First line |
| --- | --- | --- |
| `packages/desktop/src/components/GraphView.tsx` | 236 | 156 |
| `packages/shared/src/outline-edits.test.ts` | 171 | 77 |
| `packages/desktop/electron/main/org-sync/reload.test.ts` | 170 | 98 |
| `packages/desktop/electron/main/workspace-session.ts` | 151 | 88 |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 139 | 155 |
| `packages/desktop/electron/main/copy-review.test.ts` | 131 | 16 |
| `packages/desktop/src/contexts/DataVersion.test.tsx` | 128 | 23 |
| `packages/desktop/src/lib/graph-settle.ts` | 122 | 113 |
| `packages/desktop/src/components/OutlineItem.tsx` | 108 | 12 |
| `packages/desktop/electron/main/org-sync/snapshot.test.ts` | 106 | 106 |

## 5. Duplication

jscpd defaults (50 tokens, 5 lines), typescript and tsx; "source" leaves out tests, e2e, audit, test helpers and fixtures; "renamed" also treats names and literals as equal.

| Scope | Duplicated | Clones | Lines scanned | Across packages |
| --- | --- | --- | --- | --- |
| source | 0.71% (1,206 lines) | 113 | 169,088 | 3 |
| sourceRenamed | 5.7% (9,634 lines) | 796 | 169,088 | 30 |
| allFiles | 2.76% (8,539 lines) | 850 | 309,358 | 6 |

The 10 largest clones in source:

| One copy | The other | Lines |
| --- | --- | --- |
| `packages/org/src/fragment.ts:88-119` | `packages/org/src/parse.ts:208-239` | 32 |
| `packages/org/src/parse.ts:127-157` | `packages/org/src/types.ts:87-194` | 31 |
| `packages/desktop/electron/main/services/placements.ts:2269-2298` | `packages/desktop/electron/main/services/placements.ts:2307-2338` | 30 |
| `packages/desktop/src/components/ClonedBlockEntry.tsx:28-55` | `packages/desktop/src/components/ListedBlockEntry.tsx:44-71` | 28 |
| `packages/desktop/electron/main/semantic/eval-keyword.ts:36-60` | `packages/shared/src/search-words.ts:104-128` | 25 |
| `packages/desktop/electron/main/services/holders-kept.ts:114-133` | `packages/desktop/electron/main/services/unlinked-kept.ts:97-116` | 20 |
| `packages/desktop/src/components/OutlineItem.tsx:2035-2054` | `packages/desktop/src/components/OutlineItem.tsx:2077-2095` | 20 |
| `packages/org/src/sections.ts:33-52` | `packages/org/src/version-page.ts:31-48` | 20 |
| `packages/desktop/electron/main/services/blocks.ts:1038-1053` | `packages/desktop/electron/main/services/blocks.ts:2370-2381` | 16 |
| `packages/desktop/electron/main/services/paste-rows.ts:761-776` | `packages/desktop/src/lib/plain-paste.ts:115-130` | 16 |

Clones that join two packages in source (3): `packages/desktop/electron/main/semantic/eval-keyword.ts:36-60` with `packages/shared/src/search-words.ts:104-128`; `packages/desktop/src/lib/render-links.ts:207-212` with `packages/shared/src/link-spans.ts:60-65`; `packages/desktop/src/lib/render-links.ts:207-219` with `packages/shared/src/row-text.ts:110-122`.

## 6. Dead code

knip with `scripts/quality/knip.json` (the end-to-end specs, the audit harness, scripts and test helpers are entry points). A count here is knip's reading: a dependency it calls unused may be loaded by a name it cannot see.

| Kind | Total | (repo) | api | desktop | org | site |
| --- | --- | --- | --- | --- | --- | --- |
| files | 2 | 0 | 1 | 0 | 1 | 0 |
| exports | 190 | 0 | 1 | 180 | 1 | 8 |
| types | 43 | 0 | 1 | 38 | 0 | 4 |
| dependencies | 5 | 0 | 2 | 3 | 0 | 0 |
| devDependencies | 5 | 2 | 2 | 1 | 0 | 0 |
| unlisted | 1 | 0 | 0 | 1 | 0 | 0 |
| duplicates | 1 | 0 | 0 | 1 | 0 | 0 |

files: `packages/api/src/db/supabase.ts`, `packages/org/scripts/spike-parse.mjs`

dependencies: `packages/api/package.json:16 @aleph/shared`, `packages/api/package.json:17 @supabase/supabase-js`, `packages/desktop/package.json:51 @huggingface/tokenizers`, `packages/desktop/package.json:59 @mozilla/readability`, `packages/desktop/package.json:72 onnxruntime-node`

devDependencies: `package.json:14 eslint`, `package.json:15 prettier`, `packages/api/package.json:24 @types/express-serve-static-core`, `packages/api/package.json:26 @types/qs`, `packages/desktop/package.json:97 emojibase-data`

unlisted: `packages/desktop/audit/graph/src/fa2worker.ts:4 graphology-layout-forceatlas2`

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

dependency-cruiser with `scripts/quality/depcruise.config.cjs`: CLAUDE.md rules 1 and 2 (the renderer and the main process import each other; a component reaches the data service), the package direction, tests imported by shipped code, and cycles. An import edge has no line number in this tool's report, so a finding names the two files.

1,632 modules and 7,814 dependencies cruised.

| Rule | Violations |
| --- | --- |
| `components-not-services` | 71 |
| `main-not-renderer` | 5 |
| `no-circular` | 160 |

120 distinct import cycles, the longest of 12 files. The five longest:

- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/node-sources.ts` → `packages/desktop/electron/main/services/kept-counts.ts` → `packages/desktop/electron/main/services/clone-rule.ts` → `packages/desktop/electron/main/services/calendar-blocks.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/take-away.ts` → `packages/desktop/electron/main/services/trash-held.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/asset-links.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/labels.ts` → `packages/desktop/electron/main/services/code-blocks.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/node-sources.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/asset-links.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/take-away.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/asset-links.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`

Main-process files that import the renderer:

| From | To |
| --- | --- |
| `packages/desktop/electron/main/services/graph-kept.test.ts` | `packages/desktop/src/lib/held-graph.ts` |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | `packages/desktop/src/lib/clone-wrapper.ts` |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | `packages/desktop/src/lib/definition-rows.ts` |
| `packages/desktop/electron/main/services/row-facts.test.ts` | `packages/desktop/src/lib/task.ts` |
| `packages/desktop/electron/main/services/search-kept.test.ts` | `packages/desktop/src/lib/land-changes.ts` |

Components that import the renderer's data service (71), by the service file: `packages/desktop/src/services/local-data-service.ts` 38, `packages/desktop/src/services/history/index.ts` 12, `packages/desktop/src/services/data-version-bridge.ts` 8, `packages/desktop/src/services/outline-edit.ts` 3, `packages/desktop/src/services/code-block.ts` 2; every edge is in baseline.json.

## 8. Dependencies

| Project | Direct | Production | Development | Workspace links |
| --- | --- | --- | --- | --- |
| . | 4 | 0 | 4 | 0 |
| packages/api | 12 | 5 | 7 | 1 |
| packages/desktop | 61 | 33 | 28 | 3 |
| packages/embeddings | 5 | 2 | 3 | 0 |
| packages/org | 5 | 1 | 4 | 1 |
| packages/shared | 3 | 1 | 2 | 0 |
| packages/site | 11 | 4 | 7 | 2 |

Known advisories (pnpm audit, the registry's service as of the run): 79 distinct advisories. pnpm's own summary counts each affected version of a package and reads 10 low, 39 moderate, 36 high, 3 critical. An advisory has no line: it names a package and the projects whose dependencies reach it.

| Where | critical | high | moderate | low |
| --- | --- | --- | --- | --- |
| all | 3 | 35 | 32 | 9 |
| production dependencies only | 1 | 5 | 5 | 2 |
| reached from . | 0 | 9 | 5 | 1 |
| reached from packages/api | 3 | 12 | 13 | 3 |
| reached from packages/desktop | 2 | 31 | 26 | 7 |
| reached from packages/embeddings | 2 | 9 | 9 | 2 |
| reached from packages/org | 2 | 9 | 9 | 2 |
| reached from packages/shared | 2 | 9 | 9 | 2 |
| reached from packages/site | 2 | 9 | 12 | 4 |

Packages with an install script: 5; direct: `dugite@3.2.3`, `onnxruntime-node@1.30.0`.

Direct dependencies whose locked version was published in the 30 days before 2026-11-23, the lockfile's last change: 5 of 94. `@maplibre/geojson-vt@6.3.3` (2026-11-17), `@maplibre/maplibre-gl-style-spec@26.8.0` (2026-11-14), `@maplibre/vt-pbf@4.3.3` (2026-10-25), `astro@7.4.13` (2026-11-18), `maplibre-gl@6.16.0` (2026-10-25).

## 9. Security

The call-site audit by reading is in `docs/quality/security-findings.md`. This section counts the same things by tool and by script, so a later run shows whether they moved.

semgrep (p/typescript, p/javascript, p/nodejs, p/owasp-top-ten): 3 findings in 1,732 files scanned, 4 files it parsed in part. `packages/desktop/src/components/PillWidget.tsx:535` warning react-dangerouslysetinnerhtml; `packages/desktop/src/components/editor-seed.test.tsx:47` warning react-dangerouslysetinnerhtml; `packages/desktop/src/hooks/useAutoRenamePills.test.tsx:48` warning react-dangerouslysetinnerhtml.

gitleaks over every branch's history: 7 hits: `packages/desktop/src/App.tsx:100` (generic-api-key), `packages/desktop/src/lib/action-catalog.ts:69` (generic-api-key), `docs/quality/security-findings.md:16` (generic-api-key), `packages/desktop/src/lib/action-catalog.ts:20` (generic-api-key), `packages/desktop/src/lib/action-catalog.ts:21` (generic-api-key), `packages/desktop/scripts/fetch-model.mjs:26` (generic-api-key), `packages/desktop/scripts/fetch-model.mjs:27` (generic-api-key). Each hit's fingerprint is in baseline.json. The history audit of 2026-11-30 (`docs/quality/security-findings.md`) read the six it found as keyboard shortcuts and model checksums.

| Electron and code check | Result |
| --- | --- |
| Window settings (`webPreferences` sites) | `packages/desktop/electron/main/index.ts:188 -> WEB_PREFERENCES`<br>`packages/desktop/electron/main/index.ts:260 WEB_PREFERENCES: contextIsolation: true, nodeIntegration: false, sandbox: true`<br>`packages/desktop/electron/main/index.ts:589 -> WEB_PREFERENCES`<br>`packages/desktop/electron/main/keep-page.ts:182 sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true`<br>`packages/desktop/electron/main/keep-page.ts:207 sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: false` |
| Fuses set in the builder | none set |
| Hardened runtime | `false` |
| Content-Security-Policy meta tag | present; unsafe-inline allowed; unsafe-eval not allowed; connect-src `'self' ws: aleph-asset: aleph-map:` |
| IPC channels with no schema | 236 of 200 registry channels and 36 direct handlers that take arguments. A channel counts as checked when its handler calls `parse`, `safeParse`, `validate*`, `assert*` or `check*`: 0 registry channels and 0 direct handlers do |
| `shell.openExternal`, `openPath`, `showItemInFolder` call sites | `packages/desktop/electron/main/index.ts:250 shell.openExternal`<br>`packages/desktop/electron/main/ipc/index.ts:475 shell.openPath`<br>`packages/desktop/electron/main/ipc/index.ts:478 shell.showItemInFolder`<br>`packages/desktop/electron/main/ipc/index.ts:483 shell.showItemInFolder`<br>`packages/desktop/electron/main/ipc/index.ts:648 shell.openExternal`<br>`packages/desktop/electron/main/menu.ts:135 shell.openExternal`<br>`packages/desktop/electron/main/workspace.ts:107 shell.showItemInFolder`<br>`packages/desktop/electron/main/workspace.ts:212 shell.openExternal` |
| SQL built by interpolation | 367 call sites in source (38 more in tests and tooling) whose SQL text holds an interpolation, counted by syntax. The call-site audit read about 150 interpolated strings by hand and found each to be a constant, a table name from the code, a list of `?`, a number or a fixed operator |
| `eval` and `new Function` | none |
| HTML sinks (`innerHTML`, `dangerouslySetInnerHTML`, `insertAdjacentHTML`, `document.write`) | 8: `packages/desktop/src/components/GroupHead.tsx:83 dangerouslySetInnerHTML`, `packages/desktop/src/components/OutlineItem.tsx:4210 dangerouslySetInnerHTML`, `packages/desktop/src/components/PillWidget.tsx:535 dangerouslySetInnerHTML`, `packages/desktop/src/hooks/useEditLinkLabel.ts:44 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:168 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:179 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:353 innerHTML`, `packages/site/src/lib/demo.ts:133 innerHTML` |
| `child_process` call sites | 6: `packages/desktop/electron/main/history/git.ts:70 execFile`, `packages/desktop/electron/main/history/git.ts:88 spawnSync`, `packages/desktop/electron/main/history/git.ts:101 spawnSync`, `packages/desktop/electron/main/platform.ts:44 execFileSync`, `packages/desktop/electron/main/platform.ts:79 execFile`, `packages/desktop/electron/main/platform.ts:106 execFile` |

The SQL interpolation sites are listed in baseline.json: `packages/desktop/electron/main/change-set-check.ts:52`, `packages/desktop/electron/main/change-sets.ts:294`, `packages/desktop/electron/main/change-sets.ts:444`, `packages/desktop/electron/main/change-sets.ts:493`, `packages/desktop/electron/main/change-sets.ts:498`, `packages/desktop/electron/main/change-sets.ts:512`, `packages/desktop/electron/main/change-sets.ts:514`, `packages/desktop/electron/main/change-sets.ts:533`, and 359 more in baseline.json.

## 10. Tests

| Package | Test files | Test cases | Source files | Source lines | Test lines | Skips | Onlys |
| --- | --- | --- | --- | --- | --- | --- | --- |
| api | 1 | 1 | 7 | 95 | 8 | 0 | 0 |
| desktop | 605 | 4,140 | 715 | 150,060 | 123,948 | 1 | 15 |
| embeddings | 0 | 0 | 4 | 236 | 0 | 0 | 0 |
| org | 30 | 326 | 27 | 5,968 | 4,667 | 0 | 0 |
| shared | 27 | 221 | 62 | 9,437 | 2,633 | 0 | 0 |
| site | 16 | 107 | 15 | 750 | 1,936 | 2 | 0 |

Skips and todo tests: `packages/desktop/e2e/text-fields.spec.ts:531`, `packages/site/e2e/drawings.spec.ts:268`, `packages/site/e2e/og.spec.ts:9`. Onlys: `packages/desktop/audit/graph/src/app-draw.ts:143`, `packages/desktop/audit/graph/src/app-gpu-layout.ts:177`, `packages/desktop/audit/graph/src/app-levels.ts:198`, `packages/desktop/audit/graph/src/app-levels.ts:226`, `packages/desktop/audit/graph/src/app-levels.ts:276`, `packages/desktop/audit/graph/src/app-levels.ts:361`, `packages/desktop/audit/graph/src/draw.ts:15`, `packages/desktop/audit/graph/src/draw.ts:73`, `packages/desktop/audit/graph/src/draw.ts:138`, `packages/desktop/audit/graph/src/layout.ts:16`, `packages/desktop/audit/graph/src/layout.ts:49`, `packages/desktop/audit/graph/src/layout.ts:65`, `packages/desktop/e2e/tag-wave.spec.ts:196`, `packages/desktop/e2e/tag-wave.spec.ts:196`, `packages/desktop/src/hooks/useZoomPan.ts:111`. A `test.skip(condition)` inside an end-to-end test counts as a skip.

**Coverage: not measured.** A coverage run executes the unit suite (the desktop package alone is about 3,400 tests, 15 minutes on one worker), the brief for this run forbids the full suite, and the coverage provider is not a dependency of any package. CH1 sets coverage floors from a full run at a stage end.

**Mutation score: not measured.** Stryker runs the suite once per mutant and needs its Vitest runner beside the project. CH4 (the test audit) scopes it to @aleph/org and @aleph/shared.

## 11. Comments

TODO: 15, FIXME: 0. TODO sites: `packages/desktop/e2e/task-blocks.spec.ts:2`, `packages/desktop/e2e/task-blocks.spec.ts:162`, `packages/desktop/electron/main/services/placements.ts:1192`, `packages/desktop/electron/main/services/tag-tasks.ts:3`, `packages/desktop/electron/main/services/task-blocks.test.ts:1`, `packages/desktop/src/components/Outliner.tsx:203`, `packages/desktop/src/hooks/useBlockEditor.ts:120`, `packages/desktop/src/hooks/useBlockEditor.ts:1301`, `packages/desktop/src/hooks/useTaskActions.ts:54`, `packages/desktop/src/lib/task.ts:7`, `packages/desktop/src/lib/task.ts:24`, `packages/org/src/task-keyword.ts:3`, `packages/org/src/task-keyword.ts:6`, `packages/org/src/types.ts:201`, `packages/shared/src/types/block.ts:95`.

Comment lines per code line: 0.236 over everything, 0.345 in source, 0.126 in tests.

| Package | Code lines | Comment lines | Comments per code line |
| --- | --- | --- | --- |
| api | 89 | 3 | 0.034 |
| desktop | 215,452 | 49,148 | 0.228 |
| embeddings | 184 | 37 | 0.201 |
| org | 7,677 | 2,158 | 0.281 |
| shared | 7,649 | 3,442 | 0.45 |
| site | 2,841 | 407 | 0.143 |

| Folder | Code lines | Comment lines | Comments per code line |
| --- | --- | --- | --- |
| `api/(root)` | 7 | 0 | 0 |
| `api/src` | 82 | 3 | 0.037 |
| `desktop/(root)` | 79 | 52 | 0.658 |
| `desktop/audit` | 8,156 | 1,151 | 0.141 |
| `desktop/e2e` | 38,348 | 5,551 | 0.145 |
| `desktop/electron` | 95,216 | 22,524 | 0.237 |
| `desktop/scripts` | 1,845 | 338 | 0.183 |
| `desktop/src` | 70,276 | 19,283 | 0.274 |
| `desktop/test-support` | 1,532 | 249 | 0.163 |
| `embeddings/src` | 184 | 37 | 0.201 |
| `org/(root)` | 4 | 0 | 0 |
| `org/src` | 7,673 | 2,158 | 0.281 |
| `shared/(root)` | 7 | 0 | 0 |
| `shared/src` | 7,642 | 3,442 | 0.45 |
| `site/(root)` | 47 | 25 | 0.532 |
| `site/e2e` | 679 | 81 | 0.119 |
| `site/scripts` | 680 | 87 | 0.128 |
| `site/src` | 508 | 154 | 0.303 |
| `site/test` | 927 | 60 | 0.065 |

The least commented source files (200 or more code lines):

| File | Code lines | Comment lines | Ratio |
| --- | --- | --- | --- |
| `packages/desktop/src/assets/icons/fluent-icons.ts` | 259 | 4 | 0.015 |
| `packages/desktop/electron/main/services/connection-query.ts` | 265 | 14 | 0.053 |
| `packages/desktop/electron/main/db/schema.ts` | 240 | 19 | 0.079 |
| `packages/desktop/src/components/settings/EmojiPanel.tsx` | 235 | 20 | 0.085 |
| `packages/desktop/electron/main/services/connection-tools.ts` | 731 | 64 | 0.088 |
| `packages/desktop/src/components/PdfViewer.tsx` | 592 | 62 | 0.105 |
| `packages/desktop/src/lib/graph-canvas.ts` | 208 | 24 | 0.115 |
| `packages/desktop/src/services/history/recorded-data-service.ts` | 606 | 79 | 0.13 |
| `packages/desktop/src/lib/graph-gl.ts` | 1,400 | 195 | 0.139 |
| `packages/desktop/src/components/map/MapPins.tsx` | 249 | 35 | 0.141 |

The most commented (100 or more code lines):

| File | Code lines | Comment lines | Ratio |
| --- | --- | --- | --- |
| `packages/org/src/types.ts` | 142 | 214 | 1.507 |
| `packages/shared/src/types/block.ts` | 463 | 685 | 1.479 |
| `packages/org/src/serialize-types.ts` | 127 | 180 | 1.417 |
| `packages/desktop/src/lib/decoration.ts` | 197 | 261 | 1.325 |
| `packages/shared/src/types/outline-edit.ts` | 115 | 118 | 1.026 |

Suppressions with no reason beside them (`eslint-disable` without `-- why`, `@ts-expect-error` and `@ts-ignore` with no text): 11. `packages/desktop/audit/graph/src/fa2worker.ts:5 @ts-expect-error`, `packages/desktop/src/components/OtherNamesEditor.tsx:30 eslint-disable`, `packages/desktop/src/components/OutlineItem.tsx:2696 eslint-disable`, `packages/desktop/src/components/OutlineItem.tsx:2701 eslint-disable`, `packages/desktop/src/components/Outliner.tsx:214 eslint-disable`, `packages/desktop/src/components/SearchClauseRow.tsx:958 eslint-disable`, `packages/desktop/src/components/map/MapSection.tsx:307 eslint-disable`, `packages/desktop/src/hooks/useMentionTagPopups.ts:136 eslint-disable`, `packages/desktop/src/services/history/history-store.ts:540 eslint-disable`, `packages/desktop/src/services/history/history-store.ts:567 eslint-disable`, `packages/desktop/src/services/history/history-store.ts:585 eslint-disable`.

## 12. Hotspots

Source files only. The score is commits that changed the file (renames not followed) times the sum of its functions' cyclomatic complexity.

| Order | File | Commits | Cyclomatic sum | Lines | Score |
| --- | --- | --- | --- | --- | --- |
| 1 | `packages/desktop/src/components/OutlineItem.tsx` | 319 | 1,385 | 4,547 | 441,815 |
| 2 | `packages/desktop/electron/main/workspace-session.ts` | 112 | 1,191 | 3,876 | 133,392 |
| 3 | `packages/desktop/src/components/Outliner.tsx` | 177 | 619 | 2,082 | 109,563 |
| 4 | `packages/desktop/electron/main/services/blocks.ts` | 149 | 613 | 4,082 | 91,337 |
| 5 | `packages/desktop/src/components/GraphView.tsx` | 76 | 848 | 3,386 | 64,448 |
| 6 | `packages/desktop/electron/main/services/placements.ts` | 118 | 392 | 3,036 | 46,256 |
| 7 | `packages/desktop/src/lib/ipc.ts` | 177 | 219 | 1,926 | 38,763 |
| 8 | `packages/desktop/src/services/history/history-store.ts` | 79 | 490 | 1,376 | 38,710 |
| 9 | `packages/desktop/src/components/outliner/canvasHooks.ts` | 62 | 580 | 1,889 | 35,960 |
| 10 | `packages/desktop/src/App.tsx` | 128 | 264 | 1,509 | 33,792 |
| 11 | `packages/desktop/src/hooks/useBlockEditor.ts` | 80 | 420 | 1,714 | 33,600 |
| 12 | `packages/desktop/src/components/PropertyValueOutlineItem.tsx` | 108 | 290 | 1,159 | 31,320 |
| 13 | `packages/desktop/src/lib/editor-dom.ts` | 41 | 763 | 1,979 | 31,283 |
| 14 | `packages/desktop/electron/main/org-sync/load.ts` | 108 | 288 | 1,520 | 31,104 |
| 15 | `packages/desktop/electron/main/org-sync/reload.ts` | 39 | 628 | 1,961 | 24,492 |
| 16 | `packages/org/src/serialize.ts` | 71 | 338 | 927 | 23,998 |
| 17 | `packages/desktop/electron/main/services/search.ts` | 60 | 385 | 1,692 | 23,100 |
| 18 | `packages/desktop/src/contexts/DataVersion.tsx` | 38 | 536 | 1,773 | 20,368 |
| 19 | `packages/desktop/electron/main/org-sync/serialize-data.ts` | 64 | 285 | 1,280 | 18,240 |
| 20 | `packages/desktop/electron/main/ipc/index.ts` | 67 | 259 | 759 | 17,353 |

## Not measured, and why

- **Test coverage and mutation score** (measure 10): see section 10.
- **Files outside the count:** 9 `.mjs`, 6 `.cjs`, 5 `.d.ts`, 33 `.swift`, 35 `.astro` under `packages/` (fixtures aside), and the phone's Swift (`packages/mobile`). The Astro pages of the site are not TypeScript files.
- **Files with no tsconfig** are measured for size, complexity, counters, comments and duplication, and left out of the type-aware lint and the type coverage (section 4).
- **What no command can check** (the plan names three): whether a component breaks rule 10, whether a comment says why, whether a new name is a synonym of an old one. The proxies are measures 5, 7 and 11.

## How long each tool took

<!-- timings:begin (not deterministic: the comparison leaves this section out) -->

Seconds of wall-clock time on 10 cores, 16 GB, darwin arm64, one tool at a time. These change from run to run; CH1's hook design reads them. The same numbers are in `docs/quality/baseline-timings.json`.

| Tool | Seconds |
| --- | --- |
| syntax scan (TypeScript API, every file) | 1.3 |
| git history (commits per file) | 0.1 |
| eslint: function length and complexity | 6.5 |
| eslint strict-type-checked: api | 0.9 |
| eslint strict-type-checked: desktop-main | 10.9 |
| eslint strict-type-checked: desktop-renderer | 11.4 |
| eslint strict-type-checked: embeddings | 0.7 |
| eslint strict-type-checked: org | 1.8 |
| eslint strict-type-checked: shared | 1.8 |
| eslint strict-type-checked: site | 2.0 |
| type-coverage: api | 0.6 |
| type-coverage: desktop-main | 3.9 |
| type-coverage: desktop-renderer | 5.4 |
| type-coverage: embeddings | 0.4 |
| type-coverage: org | 0.8 |
| type-coverage: shared | 0.9 |
| type-coverage: site | 1.3 |
| jscpd: source | 0.2 |
| jscpd: source, names and literals ignored | 0.2 |
| jscpd: all files | 0.3 |
| knip | 1.7 |
| dependency-cruiser | 1.6 |
| semgrep (4 rule packs) | 15.3 |
| gitleaks (whole history) | 1.4 |
| pnpm audit | 3.4 |
| pnpm audit --prod | 1.1 |
| install scripts (installed packages) | 0.1 |
| npm registry (publish dates of direct dependencies) | 4.6 |
| **all together** | **82.4** |

<!-- timings:end -->
