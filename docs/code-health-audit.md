# Code health ledger

The fourth ledger, beside the architecture audit, the design system and the efficiency audit. It holds the twelve measures of `docs/plans/code-health.md` as one run of `pnpm quality:baseline` (in `packages/desktop`) wrote them. The numbers are in `docs/quality/baseline.json`, which CH1's ratchet compares against. This file is written whole by the script: change nothing here by hand.

Measured: 1,749 TypeScript files, 339,430 lines (174,171 source, 153,673 test, 11,586 tooling), under `packages/` (declaration files, JavaScript, Astro pages and the phone's Swift are left out). The tree is `packages/` at git tree `293d44c0d35c`. Two runs on one tree write the same baseline and the same ledger; only the timings section at the end differs.

Tools and versions: eslint 10.16.0, knip 6.50.0, jscpd 5.4.3, dependency-cruiser 18.9.0, semgrep 1.187.0, gitleaks 8.30.1, typescript 5.9.3, typescript-eslint 8.74.0, eslint-plugin-sonarjs 4.2.3, type-coverage 2.31.2, pnpm 9.0.0.

## The twelve measures at a glance

| # | Measure | Headline | Worst offender |
| --- | --- | --- | --- |
| 1 | Size | 5 files over 2,000 lines, 33 over 1,000, 124 over 500; 403 functions over 100 lines | largest file `packages/desktop/electron/main/services/blocks.ts:1`: 4,081<br>longest function `packages/desktop/src/components/GraphView.tsx:421`: 2,888 |
| 2 | Complexity | 457 functions over cognitive 15; 218 over cyclomatic 20 | highest cognitive complexity `packages/desktop/electron/main/services/outline-edit.test.ts:595`: 487<br>highest cyclomatic complexity `packages/desktop/electron/main/services/outline-edit.test.ts:595`: 250 |
| 3 | Type safety | api 91.16%, desktop-main 98.56%, desktop-renderer 99%, embeddings 98.16%, org 98.25%, shared 98.85%, site 98.4%; 3 `as any`, 294 `as unknown as` | lowest type coverage (program) `packages/api/tsconfig.json`: api 91.16%<br>most untyped identifiers (strict) `packages/desktop/src/components/GraphView.tsx:1`: 216<br>most non-null assertions `packages/desktop/src/components/GraphView.tsx:1`: 165 |
| 4 | Lint | 8,555 violations of strict-type-checked, 42 rules | rule with most violations (@typescript-eslint/no-non-null-assertion), first site `packages/desktop/audit/budget-check.ts:75`: 4,451<br>file with most violations `packages/desktop/src/components/GraphView.tsx:100`: 230 |
| 5 | Duplication | 0.56% of source lines, 93 clones (2.37%, 809 clones with tests) | largest clone (source) `packages/org/src/fragment.ts:88`: 32 |
| 6 | Dead code | 1 unused files, 68 unused exports, 24 unused types, 5 unused dependencies | file with most unused exports and types `packages/desktop/src/services/history/index.ts:1`: 5 |
| 7 | Architecture | 104 imports against the layering rules (85 components import the data service), 122 import cycles | rule with most violations (no-circular), first edge `packages/desktop/electron/main/change-set-check.ts`: 164<br>longest import cycle `packages/desktop/electron/main/db/index.ts:1`: 12 |
| 8 | Dependencies | 90 direct; 101 known advisories (16 production); 6 with install scripts; 11 published in the 30 days before the lockfile | project with most direct dependencies `packages/desktop/package.json:1`: 62<br>critical advisory in proxy-addr, reached from packages/api `packages/api/package.json:1`: proxy-addr vulnerable to IP spoofing via IPv4-mapped IPv6 trust subnet |
| 9 | Security | 2 semgrep findings; 0 gitleaks hits; 1 IPC channels with no schema; 356 SQL call sites built by interpolation | semgrep finding `packages/desktop/src/components/PillWidget.tsx:535`: WARNING react-dangerouslysetinnerhtml<br>SQL built by interpolation (first of the count) `packages/desktop/electron/main/change-set-check.ts:52`: 356 |
| 10 | Tests | 5,781 test cases; 2 skips, 15 onlys; coverage and mutation not measured | file with most skips and onlys `packages/desktop/audit/graph/src/app-levels.ts:198`: 4 |
| 11 | Comments | 15 TODO, 0 FIXME; 0.345 comment lines per code line in source; 8 suppressions with no reason | least commented large source file `packages/desktop/src/assets/icons/fluent-icons.ts:1`: 0.015<br>a TODO `packages/desktop/e2e/task-blocks.spec.ts:2`: 15 |
| 12 | Hotspots | the files that are large, complex and changed often | highest hotspot score `packages/desktop/src/components/Outliner.tsx:1`: 110,182 |

## The sizing for the burn-down (CH3)

**5 files are over 2,000 lines** (4 source, 1 test). At one file a session, that is the number of sessions CH3's step 4 holds. In hotspot order, the first to split first (hotspot is the file's commit count times the sum of its functions' cyclomatic complexity):

| Order | File | Lines | Kind | Commits | Cyclomatic sum | Hotspot |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `packages/desktop/src/components/Outliner.tsx` | 2,082 | source | 178 | 619 | 110,182 |
| 2 | `packages/desktop/electron/main/services/blocks.ts` | 4,081 | source | 154 | 613 | 94,402 |
| 3 | `packages/desktop/src/components/GraphView.tsx` | 3,308 | source | 80 | 836 | 66,880 |
| 4 | `packages/desktop/electron/main/services/placements.ts` | 3,044 | source | 124 | 395 | 48,980 |
| 5 | `packages/desktop/electron/main/org-sync/reload.test.ts` | 2,016 | test | 43 | 382 | 16,426 |

A file of 2,000 lines is about 27,000 tokens and one of 4,500 about 60,000, at roughly 13 tokens a line.

## 1. Size

| Package | Files | Lines | > 500 | > 1,000 | > 2,000 |
| --- | --- | --- | --- | --- | --- |
| api | 9 | 111 | 0 | 0 | 0 |
| desktop | 1,506 | 306,430 | 116 | 31 | 5 |
| embeddings | 6 | 558 | 0 | 0 | 0 |
| org | 63 | 11,763 | 5 | 0 | 0 |
| shared | 126 | 16,954 | 3 | 2 | 0 |
| site | 39 | 3,614 | 0 | 0 | 0 |

| Folder | Files | Lines | > 500 | > 1,000 | > 2,000 |
| --- | --- | --- | --- | --- | --- |
| `api/(root)` | 1 | 8 | 0 | 0 | 0 |
| `api/src` | 8 | 103 | 0 | 0 | 0 |
| `desktop/(root)` | 3 | 160 | 0 | 0 | 0 |
| `desktop/audit` | 40 | 10,205 | 3 | 1 | 0 |
| `desktop/e2e` | 259 | 49,864 | 16 | 2 | 0 |
| `desktop/electron` | 549 | 138,056 | 63 | 15 | 3 |
| `desktop/scripts` | 10 | 2,723 | 1 | 0 | 0 |
| `desktop/src` | 608 | 102,093 | 32 | 13 | 2 |
| `desktop/test-support` | 37 | 3,329 | 1 | 0 | 0 |
| `embeddings/src` | 6 | 558 | 0 | 0 | 0 |
| `org/(root)` | 1 | 10 | 0 | 0 | 0 |
| `org/src` | 61 | 11,718 | 5 | 0 | 0 |
| `org/test-support` | 1 | 35 | 0 | 0 | 0 |
| `shared/(root)` | 1 | 10 | 0 | 0 | 0 |
| `shared/scripts` | 1 | 132 | 0 | 0 | 0 |
| `shared/src` | 124 | 16,812 | 3 | 2 | 0 |
| `site/(root)` | 3 | 84 | 0 | 0 | 0 |
| `site/e2e` | 5 | 832 | 0 | 0 | 0 |
| `site/scripts` | 5 | 844 | 0 | 0 | 0 |
| `site/src` | 15 | 750 | 0 | 0 | 0 |
| `site/test` | 11 | 1,104 | 0 | 0 | 0 |

The 20 largest files:

| File | Lines | Kind |
| --- | --- | --- |
| `packages/desktop/electron/main/services/blocks.ts` | 4,081 | source |
| `packages/desktop/src/components/GraphView.tsx` | 3,308 | source |
| `packages/desktop/electron/main/services/placements.ts` | 3,044 | source |
| `packages/desktop/src/components/Outliner.tsx` | 2,082 | source |
| `packages/desktop/electron/main/org-sync/reload.test.ts` | 2,016 | test |
| `packages/desktop/src/lib/editor-dom.ts` | 1,979 | source |
| `packages/desktop/electron/main/org-sync/reload.ts` | 1,961 | source |
| `packages/desktop/src/components/outliner/canvasHooks.ts` | 1,889 | source |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 1,848 | test |
| `packages/desktop/src/lib/ipc.ts` | 1,832 | source |
| `packages/desktop/src/contexts/DataVersion.tsx` | 1,771 | source |
| `packages/desktop/src/hooks/useBlockEditor.ts` | 1,701 | source |
| `packages/desktop/electron/main/services/search.ts` | 1,689 | source |
| `packages/desktop/src/lib/graph-gl.ts` | 1,682 | source |
| `packages/shared/src/outline-edits.ts` | 1,679 | source |
| `packages/desktop/electron/main/document/document.ts` | 1,653 | source |
| `packages/desktop/e2e/undo-gestures.spec.ts` | 1,610 | test |
| `packages/desktop/electron/main/document/devices.test.ts` | 1,603 | test |
| `packages/desktop/src/App.tsx` | 1,511 | source |
| `packages/desktop/electron/main/org-sync/org-writer.ts` | 1,479 | source |

Functions over 100 lines: 403 (desktop 382, embeddings 2, org 14, shared 3, site 2). The 10 longest, the first 30 in baseline.json:

| Function | Where | Lines |
| --- | --- | --- |
| Function 'GraphView' | `packages/desktop/src/components/GraphView.tsx:421` | 2,888 |
| Arrow function | `packages/desktop/src/components/GraphView.tsx:883` | 2,121 |
| Function 'useBlockEditor' | `packages/desktop/src/hooks/useBlockEditor.ts:156` | 1,526 |
| Function 'DataVersionProvider' | `packages/desktop/src/contexts/DataVersion.tsx:470` | 1,185 |
| Arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:594` | 1,062 |
| Function 'PropertyValueRow' | `packages/desktop/src/components/PropertyValueOutlineItem.tsx:150` | 941 |
| Function 'OutlineItemRow' | `packages/desktop/src/components/OutlineItem.tsx:51` | 900 |
| Function 'useOutlinerDnD' | `packages/desktop/src/components/outliner/useOutlinerDnD.tsx:122` | 892 |
| Function 'useRowGestures' | `packages/desktop/src/components/outline-item/useRowGestures.tsx:46` | 890 |
| Arrow function | `packages/desktop/src/services/history/history-store.test.ts:39` | 864 |

## 2. Complexity

Cognitive complexity over 15 (SonarSource's measure): 457 functions (desktop 390, embeddings 1, org 31, shared 28, site 7). The 10 worst:

| Function | Where | Score |
| --- | --- | --- |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:595` | 487 |
| Async function 'applyCommand' | `packages/desktop/src/services/history/history-store.ts:879` | 257 |
| Generator function 'planReloadSteps' | `packages/desktop/electron/main/org-sync/reload.ts:494` | 205 |
| Function 'openWorkspaceIndex' | `packages/desktop/electron/main/open-workspace.ts:260` | 161 |
| Function 'readInPart' | `packages/org/src/part.ts:331` | 150 |
| Function 'measure' | `packages/desktop/audit/graph/src/layout-measures.ts:36` | 141 |
| Function 'parseLines' | `packages/org/src/parse.ts:284` | 130 |
| Arrow function | `packages/desktop/src/components/PillWidget.tsx:344` | 123 |
| Async arrow function | `packages/desktop/src/hooks/useBlockEditor.ts:942` | 120 |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:1663` | 115 |

Cyclomatic complexity over 20: 218 functions (desktop 192, org 15, shared 10, site 1). The 10 worst:

| Function | Where | Score |
| --- | --- | --- |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:595` | 250 |
| Async function 'applyCommand' | `packages/desktop/src/services/history/history-store.ts:879` | 176 |
| Generator function 'planReloadSteps' | `packages/desktop/electron/main/org-sync/reload.ts:494` | 164 |
| Function 'OutlineItemRow' | `packages/desktop/src/components/OutlineItem.tsx:51` | 140 |
| Async arrow function | `packages/desktop/src/hooks/useBlockEditor.ts:942` | 104 |
| Function 'HoistTitle' | `packages/desktop/src/components/Outliner.tsx:130` | 96 |
| Function 'parseLines' | `packages/org/src/parse.ts:284` | 94 |
| Arrow function | `packages/desktop/src/components/PillWidget.tsx:344` | 90 |
| Function 'openWorkspaceIndex' | `packages/desktop/electron/main/open-workspace.ts:260` | 89 |
| Function 'unnamed' | `packages/desktop/electron/main/change-sets.test.ts:293` | 81 |

## 3. Type safety

Type coverage is `type-coverage --strict` per tsconfig program, run from each package, so a program counts only its own package's files. Strict mode counts `any`, assertions (`as X`) and non-null `!` as untyped.

| Program | Coverage | Typed / total identifiers | Untyped |
| --- | --- | --- | --- |
| api | 91.16% | 134 / 147 | 13 |
| desktop-main | 98.56% | 317,777 / 322,430 | 4,653 |
| desktop-renderer | 99% | 194,284 / 196,256 | 1,972 |
| embeddings | 98.16% | 1,281 / 1,305 | 24 |
| org | 98.25% | 24,655 / 25,095 | 440 |
| shared | 98.85% | 31,325 / 31,691 | 366 |
| site | 98.4% | 8,822 / 8,965 | 143 |

Counters (the baseline lists the file and line of each, except the two marked):

| Counter | Total | Source / test / tooling | By package |
| --- | --- | --- | --- |
| `as any` | 3 | 0 / 3 / 0 | desktop 3 |
| `as unknown as T` | 294 | 40 / 206 / 48 | desktop 284, org 5, shared 2, site 3 |
| `<any>x` | 0 | 0 / 0 / 0 |  |
| `@ts-ignore` | 0 | 0 / 0 / 0 |  |
| `@ts-expect-error` | 3 | 0 / 0 / 3 | desktop 3 |
| `@ts-nocheck` | 0 | 0 / 0 / 0 |  |
| `eslint-disable` | 7 | 7 / 0 / 0 | desktop 7 |
| non-null `!` (per-file counts only) | 6,223 | 1,980 / 3,767 / 476 | desktop 5,365, embeddings 19, org 421, shared 296, site 122 |
| the `any` keyword anywhere (per-file counts only) | 43 | 0 / 24 / 19 | desktop 43 |
| `catch` with no statement | 125 | 70 / 54 / 1 | desktop 125 |
| skipped or todo tests | 2 | 0 / 2 / 0 | site 2 |
| `.only` tests | 15 | 1 / 2 / 12 | desktop 15 |

Empty `catch` blocks: 125, of which 8 hold no comment either. The plan's rule is that a catch rethrows, logs or carries a reason. Sites: `packages/desktop/audit/harness.ts:425`, `packages/desktop/audit/large-write.spec.ts:184`, `packages/desktop/audit/long-lists.spec.ts:147`, `packages/desktop/audit/outside-reload.spec.ts:240`, `packages/desktop/audit/rename.spec.ts:248`, `packages/desktop/audit/take.spec.ts:134`, `packages/desktop/e2e/attachments.spec.ts:635`, `packages/desktop/e2e/graph-drag.spec.ts:218`, `packages/desktop/electron/main/change-set-check.ts:236`, `packages/desktop/electron/main/change-sets.test.ts:678`, `packages/desktop/electron/main/change-sets.test.ts:806`, `packages/desktop/electron/main/check-job.ts:53`, and 113 more in baseline.json.

`as any` sites: `packages/desktop/src/services/history/history-store.test.ts:753`, `packages/desktop/src/services/history/history-store.test.ts:841`, `packages/desktop/src/services/history/history-store.test.ts:890`.

`@ts-expect-error` sites: `packages/desktop/audit/graph/src/fa2worker.ts:3`, `packages/desktop/audit/graph/src/fa2worker.ts:5`, `packages/desktop/electron.vite.config.ts:3`. `eslint-disable` sites: `packages/desktop/src/components/OtherNamesEditor.tsx:30`, `packages/desktop/src/components/Outliner.tsx:214`, `packages/desktop/src/components/SearchClauseRow.tsx:958`, `packages/desktop/src/components/map/MapSection.tsx:307`, `packages/desktop/src/components/outline-item/useRowContent.tsx:344`, `packages/desktop/src/components/outline-item/useRowContent.tsx:349`, `packages/desktop/src/hooks/useMentionTagPopups.ts:136`.

Files with the most untyped identifiers (strict mode):

| File | Untyped |
| --- | --- |
| `packages/desktop/src/components/GraphView.tsx` | 216 |
| `packages/desktop/electron/main/services/blocks.ts` | 214 |
| `packages/shared/src/outline-edits.test.ts` | 162 |
| `packages/desktop/electron/main/copy-review.test.ts` | 150 |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 122 |
| `packages/desktop/src/lib/graph-settle.ts` | 122 |
| `packages/desktop/src/lib/graph-settle.test.ts` | 106 |
| `packages/desktop/electron/main/org-sync/snapshot.test.ts` | 105 |
| `packages/desktop/electron/main/services/placements.ts` | 104 |
| `packages/desktop/src/lib/held-graph.ts` | 84 |

Files with the most non-null `!`:

| File | Count |
| --- | --- |
| `packages/desktop/src/components/GraphView.tsx` | 165 |
| `packages/shared/src/outline-edits.test.ts` | 156 |
| `packages/desktop/src/lib/graph-settle.ts` | 120 |
| `packages/desktop/electron/main/org-sync/snapshot.test.ts` | 102 |
| `packages/desktop/src/lib/graph-settle.test.ts` | 102 |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 90 |
| `packages/desktop/src/lib/graph-gl.ts` | 78 |
| `packages/org/src/part.ts` | 74 |
| `packages/desktop/e2e/tag-chip-hover-motion.spec.ts` | 66 |
| `packages/desktop/electron/main/history/workspace-history.test.ts` | 64 |

## 4. Lint

typescript-eslint `strictTypeChecked` with ESLint's recommended rules, one run per tsconfig program, inline `eslint-disable` comments ignored. 341 files belong to no tsconfig (the end-to-end specs, the audit harness, test helpers) and are not linted here. 0 files did not parse.

| Program | Files linted | Violations |
| --- | --- | --- |
| api | 8 | 3 |
| desktop-main | 562 | 4,175 |
| desktop-renderer | 608 | 3,162 |
| embeddings | 6 | 24 |
| org | 61 | 530 |
| shared | 124 | 413 |
| site | 39 | 248 |

| Package | Violations | Its top rules |
| --- | --- | --- |
| api | 3 | `@typescript-eslint/no-unused-vars` 1, `@typescript-eslint/require-await` 1, `@typescript-eslint/restrict-template-expressions` 1 |
| desktop | 7,337 | `@typescript-eslint/no-non-null-assertion` 3,601, `@typescript-eslint/no-confusing-void-expression` 1,373, `@typescript-eslint/restrict-template-expressions` 1,189, `@typescript-eslint/no-unnecessary-condition` 282 |
| embeddings | 24 | `@typescript-eslint/no-non-null-assertion` 19, `@typescript-eslint/no-unsafe-assignment` 3, `@typescript-eslint/no-unsafe-argument` 2 |
| org | 530 | `@typescript-eslint/no-non-null-assertion` 421, `@typescript-eslint/restrict-template-expressions` 86, `@typescript-eslint/no-unnecessary-condition` 8, `@typescript-eslint/no-unnecessary-template-expression` 4 |
| shared | 413 | `@typescript-eslint/no-non-null-assertion` 288, `@typescript-eslint/restrict-template-expressions` 62, `@typescript-eslint/no-unused-vars` 16, `@typescript-eslint/no-unnecessary-type-assertion` 13 |
| site | 248 | `@typescript-eslint/no-non-null-assertion` 122, `@typescript-eslint/no-unnecessary-type-assertion` 72, `@typescript-eslint/restrict-template-expressions` 27, `@typescript-eslint/no-unsafe-assignment` 9 |

The 15 rules with the most violations:

| Rule | Violations | Files | First site |
| --- | --- | --- | --- |
| `@typescript-eslint/no-non-null-assertion` | 4,451 | 498 | `packages/desktop/audit/budget-check.ts:75` |
| `@typescript-eslint/no-confusing-void-expression` | 1,386 | 336 | `packages/desktop/electron/main/audit.ts:434` |
| `@typescript-eslint/restrict-template-expressions` | 1,365 | 309 | `packages/api/src/index.ts:24` |
| `@typescript-eslint/no-unnecessary-condition` | 302 | 105 | `packages/desktop/electron/main/change-sets.test.ts:381` |
| `@typescript-eslint/no-unnecessary-type-assertion` | 228 | 97 | `packages/desktop/electron/main/audit.ts:188` |
| `@typescript-eslint/require-await` | 218 | 44 | `packages/api/src/services/blocks.ts:5` |
| `@typescript-eslint/no-unsafe-member-access` | 106 | 12 | `packages/desktop/electron/main/change-sets.test.ts:337` |
| `@typescript-eslint/no-unused-vars` | 87 | 44 | `packages/api/src/routers/blocks.ts:1` |
| `@typescript-eslint/no-unsafe-assignment` | 61 | 23 | `packages/desktop/electron/main/copy-review.test.ts:16` |
| `@typescript-eslint/no-invalid-void-type` | 46 | 3 | `packages/desktop/src/components/outliner/canvasHooks.ts:1256` |
| `@typescript-eslint/no-unsafe-call` | 42 | 3 | `packages/desktop/electron.vite.config.ts:10` |
| `@typescript-eslint/no-unsafe-argument` | 40 | 19 | `packages/desktop/electron/main/audit.ts:436` |
| `@typescript-eslint/unbound-method` | 30 | 17 | `packages/desktop/electron/main/audit.ts:277` |
| `@typescript-eslint/no-deprecated` | 22 | 15 | `packages/desktop/electron.vite.config.ts:28` |
| `@typescript-eslint/no-unnecessary-type-conversion` | 15 | 6 | `packages/desktop/electron/main/ipc/index.ts:767` |

The 10 files with the most violations (the first line a violation sits on):

| File | Violations | First line |
| --- | --- | --- |
| `packages/desktop/src/components/GraphView.tsx` | 230 | 100 |
| `packages/shared/src/outline-edits.test.ts` | 171 | 41 |
| `packages/desktop/electron/main/org-sync/reload.test.ts` | 164 | 98 |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 139 | 156 |
| `packages/desktop/electron/main/copy-review.test.ts` | 131 | 16 |
| `packages/desktop/src/contexts/DataVersion.test.tsx` | 125 | 20 |
| `packages/desktop/src/lib/graph-settle.ts` | 122 | 113 |
| `packages/desktop/electron/main/org-sync/snapshot.test.ts` | 106 | 106 |
| `packages/desktop/src/lib/graph-settle.test.ts` | 105 | 25 |
| `packages/desktop/src/lib/graph-gl.ts` | 101 | 97 |

## 5. Duplication

.jscpd.json, the duplication gate's own configuration (50 tokens, 5 lines, typescript and tsx); "source" leaves out tests, e2e, audit, test helpers, fixtures and generated files; "allFiles" leaves out build output alone; "renamed" also treats names and literals as equal.

| Scope | Duplicated | Clones | Lines scanned | Across packages |
| --- | --- | --- | --- | --- |
| source | 0.56% (996 lines) | 93 | 176,983 | 2 |
| sourceRenamed | 6.02% (10,661 lines) | 812 | 176,983 | 31 |
| allFiles | 2.37% (8,000 lines) | 809 | 338,083 | 6 |

The 10 largest clones in source:

| One copy | The other | Lines |
| --- | --- | --- |
| `packages/org/src/fragment.ts:88-119` | `packages/org/src/parse.ts:208-239` | 32 |
| `packages/org/src/parse.ts:127-157` | `packages/org/src/types.ts:87-194` | 31 |
| `packages/desktop/electron/main/services/placements.ts:2277-2306` | `packages/desktop/electron/main/services/placements.ts:2315-2346` | 30 |
| `packages/desktop/src/components/ClonedBlockEntry.tsx:28-55` | `packages/desktop/src/components/ListedBlockEntry.tsx:44-71` | 28 |
| `packages/desktop/electron/main/services/holders-kept.ts:114-133` | `packages/desktop/electron/main/services/unlinked-kept.ts:97-116` | 20 |
| `packages/org/src/sections.ts:33-52` | `packages/org/src/version-page.ts:31-48` | 20 |
| `packages/desktop/electron/main/services/blocks.ts:1038-1053` | `packages/desktop/electron/main/services/blocks.ts:2370-2381` | 16 |
| `packages/desktop/src/lib/decoration.ts:322-337` | `packages/desktop/src/lib/decoration.ts:382-398` | 16 |
| `packages/desktop/src/lib/decoration.ts:388-403` | `packages/desktop/src/lib/decoration.ts:413-430` | 16 |
| `packages/desktop/electron/main/services/holders-kept.ts:116-130` | `packages/desktop/electron/main/services/list-kept.ts:143-166` | 15 |

Clones that join two packages in source (2): `packages/desktop/src/lib/render-links.ts:207-212` with `packages/shared/src/link-spans.ts:60-65`; `packages/desktop/src/lib/render-links.ts:207-219` with `packages/shared/src/row-text.ts:112-124`.

## 6. Dead code

knip with `knip.json`, the dead-code gate's own configuration (the end-to-end specs, the audit harness, scripts and test helpers are entry points; each kind of issue has a severity there). A count here is knip's reading: a dependency it calls unused may be loaded by a name it cannot see.

| Kind | Total | api | desktop | site |
| --- | --- | --- | --- | --- |
| files | 1 | 1 | 0 | 0 |
| exports | 68 | 1 | 65 | 2 |
| types | 24 | 1 | 21 | 2 |
| dependencies | 5 | 2 | 3 | 0 |
| devDependencies | 3 | 2 | 1 | 0 |
| duplicates | 1 | 0 | 1 | 0 |

files: `packages/api/src/db/supabase.ts`

dependencies: `packages/api/package.json:16 @aleph/shared`, `packages/api/package.json:17 @supabase/supabase-js`, `packages/desktop/package.json:50 @huggingface/tokenizers`, `packages/desktop/package.json:58 @mozilla/readability`, `packages/desktop/package.json:71 onnxruntime-node`

devDependencies: `packages/api/package.json:24 @types/express-serve-static-core`, `packages/api/package.json:26 @types/qs`, `packages/desktop/package.json:97 emojibase-data`

duplicates: `packages/desktop/electron/main/platform.ts:13 IS_MAC|HAS_WINDOW_MATERIAL`

The 10 files with the most unused exports and types:

| File | Unused |
| --- | --- |
| `packages/desktop/src/services/history/index.ts` | 5 |
| `packages/desktop/src/lib/appearance-color.ts` | 4 |
| `packages/desktop/src/lib/editor-dom.ts` | 4 |
| `packages/desktop/src/lib/graph-gl.ts` | 4 |
| `packages/desktop/src/lib/settings-catalog.ts` | 4 |
| `packages/desktop/src/hooks/useLongWrite.ts` | 3 |
| `packages/desktop/src/lib/calendar.ts` | 3 |
| `packages/desktop/src/lib/emoji-panel.ts` | 3 |
| `packages/desktop/src/lib/graph-layout.ts` | 3 |
| `packages/desktop/src/lib/render-links.ts` | 3 |

## 7. Architecture

dependency-cruiser with `.dependency-cruiser.cjs`, the architecture gate's own configuration, run without `--ignore-known` so the count includes what `.dependency-cruiser-known-violations.json` freezes. It states CLAUDE.md rules 1, 2 and 3 (the renderer and the main process import each other only through the bridge; a component calls hooks, a hook the data service; the instance server's routers call services; the package direction), tests imported by shipped code, and cycles. An import edge has no line number in this tool's report, so a finding names the two files.

1,820 modules and 8,850 dependencies cruised.

| Rule | Violations |
| --- | --- |
| `components-not-ipc` | 13 |
| `components-not-services` | 85 |
| `hooks-not-components` | 6 |
| `no-circular` | 164 |

122 distinct import cycles, the longest of 12 files. The five longest:

- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/node-sources.ts` → `packages/desktop/electron/main/services/kept-counts.ts` → `packages/desktop/electron/main/services/clone-rule.ts` → `packages/desktop/electron/main/services/calendar-blocks.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/take-away.ts` → `packages/desktop/electron/main/services/trash-held.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/asset-links.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/labels.ts` → `packages/desktop/electron/main/services/code-blocks.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/node-sources.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/asset-links.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`
- `packages/desktop/electron/main/db/index.ts` → `packages/desktop/electron/main/db/migrations/index.ts` → `packages/desktop/electron/main/db/query-functions.ts` → `packages/desktop/electron/main/services/value-labels.ts` → `packages/desktop/electron/main/services/placements.ts` → `packages/desktop/electron/main/services/blocks.ts` → `packages/desktop/electron/main/services/take-away.ts` → `packages/desktop/electron/main/services/library-filing.ts` → `packages/desktop/electron/main/services/asset-links.ts` → `packages/desktop/electron/main/services/context.ts` → `packages/desktop/electron/main/history/version-indexes.ts`

`components-not-ipc` (13):

| From | To |
| --- | --- |
| `packages/desktop/src/components/LinkToolbar.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/Outliner.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/SiteIcons.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/WebEmbed.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/map/MapCredit.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/map/MapSearch.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/map/MapSection.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/outline-item/useRowMenu.tsx` | `packages/desktop/src/lib/ipc.ts` |
| `packages/desktop/src/components/outline-item/useRowPointer.tsx` | `packages/desktop/src/lib/ipc.ts` |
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

Components that import the renderer's data service (85), by the service file: `packages/desktop/src/services/local-data-service.ts` 43, `packages/desktop/src/services/history/index.ts` 18, `packages/desktop/src/services/data-version-bridge.ts` 8, `packages/desktop/src/services/outline-edit.ts` 6, `packages/desktop/src/services/code-block.ts` 2; every edge is in baseline.json.

## 8. Dependencies

| Project | Direct | Production | Development | Workspace links |
| --- | --- | --- | --- | --- |
| . | 19 | 0 | 19 | 0 |
| packages/api | 12 | 5 | 7 | 1 |
| packages/desktop | 62 | 33 | 29 | 3 |
| packages/embeddings | 5 | 2 | 3 | 0 |
| packages/org | 6 | 1 | 5 | 1 |
| packages/shared | 5 | 1 | 4 | 0 |
| packages/site | 11 | 4 | 7 | 2 |

Known advisories (pnpm audit, the registry's service as of the run): 101 distinct advisories. pnpm's own summary counts each affected version of a package and reads 10 low, 42 moderate, 55 high, 4 critical. An advisory has no line: it names a package and the projects whose dependencies reach it.

| Where | critical | high | moderate | low |
| --- | --- | --- | --- | --- |
| all | 4 | 54 | 34 | 9 |
| production dependencies only | 1 | 7 | 6 | 2 |
| reached from . | 3 | 8 | 9 | 4 |
| reached from packages/api | 3 | 13 | 13 | 3 |
| reached from packages/desktop | 3 | 45 | 27 | 7 |
| reached from packages/embeddings | 2 | 4 | 7 | 2 |
| reached from packages/org | 3 | 13 | 13 | 2 |
| reached from packages/shared | 3 | 13 | 13 | 2 |
| reached from packages/site | 2 | 10 | 12 | 4 |

Packages with an install script: 6; direct: `dugite@3.2.3`, `lefthook@2.2.4`, `onnxruntime-node@1.30.0`.

Direct dependencies whose locked version was published in the 30 days before 2026-12-03, the lockfile's last change: 11 of 113. `@maplibre/geojson-vt@6.3.3` (2026-11-17), `@maplibre/maplibre-gl-style-spec@26.8.0` (2026-11-14), `astro@7.4.13` (2026-11-18), `dependency-cruiser@18.9.0` (2026-11-22), `eslint-plugin-sonarjs@4.2.3` (2026-11-25), `eslint-plugin-unicorn@80.0.0` (2026-11-15), `eslint@10.16.0` (2026-11-27), `jscpd@5.4.3` (2026-11-08), `knip@6.50.0` (2026-12-01), `lefthook@2.2.4` (2026-11-26), `typescript-eslint@8.74.0` (2026-11-23).

## 9. Security

The call-site audit by reading is in `docs/quality/security-findings.md`. This section counts the same things by tool and by script, so a later run shows whether they moved.

semgrep (p/typescript, p/javascript, p/nodejs, p/owasp-top-ten): 2 findings in 1,927 files scanned, 9 files it parsed in part. `packages/desktop/src/components/PillWidget.tsx:535` warning react-dangerouslysetinnerhtml; `packages/desktop/src/hooks/useAutoRenamePills.test.tsx:48` warning react-dangerouslysetinnerhtml.

gitleaks over every branch's history: 0 hits: . Each hit's fingerprint is in baseline.json. The history audit of 2026-11-30 (`docs/quality/security-findings.md`) read the six it found as keyboard shortcuts and model checksums.

| Electron and code check | Result |
| --- | --- |
| Window settings (`webPreferences` sites) | `packages/desktop/electron/main/index.ts:199 -> WEB_PREFERENCES`<br>`packages/desktop/electron/main/index.ts:278 WEB_PREFERENCES: contextIsolation: true, nodeIntegration: false, sandbox: true`<br>`packages/desktop/electron/main/index.ts:599 -> WEB_PREFERENCES`<br>`packages/desktop/electron/main/keep-page.ts:185 sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true`<br>`packages/desktop/electron/main/keep-page.ts:210 sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: false` |
| Fuses set in the builder | yes |
| Hardened runtime | `false` |
| Content-Security-Policy meta tag | present; unsafe-inline allowed; unsafe-eval not allowed; connect-src `'self' ws: aleph-asset: aleph-map:` |
| IPC channels with no schema | 1 of 0 registry channels and 2 direct handlers that take arguments. A channel counts as checked when its handler calls `parse`, `safeParse`, `validate*`, `assert*` or `check*`: 0 registry channels and 1 direct handlers do |
| `shell.openExternal`, `openPath`, `showItemInFolder` call sites | `packages/desktop/electron/main/ipc/index.ts:490 shell.openPath`<br>`packages/desktop/electron/main/ipc/index.ts:493 shell.showItemInFolder`<br>`packages/desktop/electron/main/ipc/index.ts:498 shell.showItemInFolder`<br>`packages/desktop/electron/main/ipc/index.ts:667 shell.openExternal`<br>`packages/desktop/electron/main/menu.ts:135 shell.openExternal`<br>`packages/desktop/electron/main/window-guard.ts:15 shell.openExternal`<br>`packages/desktop/electron/main/window-guard.ts:21 shell.openExternal`<br>`packages/desktop/electron/main/workspace.ts:108 shell.showItemInFolder`<br>`packages/desktop/electron/main/workspace.ts:118 shell.showItemInFolder`<br>`packages/desktop/electron/main/workspace.ts:223 shell.openExternal` |
| SQL built by interpolation | 356 call sites in source (42 more in tests and tooling) whose SQL text holds an interpolation, counted by syntax. The call-site audit read about 150 interpolated strings by hand and found each to be a constant, a table name from the code, a list of `?`, a number or a fixed operator |
| `eval` and `new Function` | none |
| HTML sinks (`innerHTML`, `dangerouslySetInnerHTML`, `insertAdjacentHTML`, `document.write`) | 8: `packages/desktop/src/components/GroupHead.tsx:83 dangerouslySetInnerHTML`, `packages/desktop/src/components/OutlineItem.tsx:645 dangerouslySetInnerHTML`, `packages/desktop/src/components/PillWidget.tsx:535 dangerouslySetInnerHTML`, `packages/desktop/src/hooks/useEditLinkLabel.ts:44 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:168 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:179 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:353 innerHTML`, `packages/site/src/lib/demo.ts:133 innerHTML` |
| `child_process` call sites | 6: `packages/desktop/electron/main/history/git.ts:70 execFile`, `packages/desktop/electron/main/history/git.ts:88 spawnSync`, `packages/desktop/electron/main/history/git.ts:101 spawnSync`, `packages/desktop/electron/main/platform.ts:65 execFileSync`, `packages/desktop/electron/main/platform.ts:100 execFile`, `packages/desktop/electron/main/platform.ts:127 execFile` |

The SQL interpolation sites are listed in baseline.json: `packages/desktop/electron/main/change-set-check.ts:52`, `packages/desktop/electron/main/change-sets.ts:338`, `packages/desktop/electron/main/change-sets.ts:525`, `packages/desktop/electron/main/change-sets.ts:530`, `packages/desktop/electron/main/change-sets.ts:544`, `packages/desktop/electron/main/change-sets.ts:546`, `packages/desktop/electron/main/change-sets.ts:582`, `packages/desktop/electron/main/change-sets.ts:583`, and 348 more in baseline.json.

## 10. Tests

| Package | Test files | Test cases | Source files | Source lines | Test lines | Skips | Onlys |
| --- | --- | --- | --- | --- | --- | --- | --- |
| api | 1 | 1 | 7 | 95 | 8 | 0 | 0 |
| desktop | 692 | 4,852 | 769 | 155,210 | 140,722 | 0 | 15 |
| embeddings | 2 | 15 | 4 | 236 | 322 | 0 | 0 |
| org | 35 | 388 | 27 | 6,142 | 5,611 | 0 | 0 |
| shared | 46 | 418 | 78 | 11,738 | 5,074 | 0 | 0 |
| site | 16 | 107 | 15 | 750 | 1,936 | 2 | 0 |

Skips and todo tests: `packages/site/e2e/drawings.spec.ts:268`, `packages/site/e2e/og.spec.ts:9`. Onlys: `packages/desktop/audit/graph/src/app-draw.ts:143`, `packages/desktop/audit/graph/src/app-gpu-layout.ts:177`, `packages/desktop/audit/graph/src/app-levels.ts:198`, `packages/desktop/audit/graph/src/app-levels.ts:226`, `packages/desktop/audit/graph/src/app-levels.ts:276`, `packages/desktop/audit/graph/src/app-levels.ts:361`, `packages/desktop/audit/graph/src/draw.ts:15`, `packages/desktop/audit/graph/src/draw.ts:73`, `packages/desktop/audit/graph/src/draw.ts:138`, `packages/desktop/audit/graph/src/layout.ts:16`, `packages/desktop/audit/graph/src/layout.ts:49`, `packages/desktop/audit/graph/src/layout.ts:65`, `packages/desktop/e2e/tag-wave.spec.ts:196`, `packages/desktop/e2e/tag-wave.spec.ts:196`, `packages/desktop/src/hooks/useZoomPan.ts:111`. A `test.skip(condition)` inside an end-to-end test counts as a skip.

**Coverage: not measured.** A coverage run executes the unit suite (the desktop package alone is about 3,400 tests, 15 minutes on one worker), the brief for this run forbids the full suite, and the coverage provider is not a dependency of any package. CH1 sets coverage floors from a full run at a stage end.

**Mutation score: not measured.** Stryker runs the suite once per mutant and needs its Vitest runner beside the project. CH4 (the test audit) scopes it to @aleph/org and @aleph/shared.

## 11. Comments

TODO: 15, FIXME: 0. TODO sites: `packages/desktop/e2e/task-blocks.spec.ts:2`, `packages/desktop/e2e/task-blocks.spec.ts:162`, `packages/desktop/electron/main/services/placements.ts:1192`, `packages/desktop/electron/main/services/tag-tasks.ts:3`, `packages/desktop/electron/main/services/task-blocks.test.ts:1`, `packages/desktop/src/components/Outliner.tsx:203`, `packages/desktop/src/hooks/useBlockEditor.ts:121`, `packages/desktop/src/hooks/useBlockEditor.ts:1300`, `packages/desktop/src/hooks/useTaskActions.ts:54`, `packages/desktop/src/lib/task.ts:7`, `packages/desktop/src/lib/task.ts:24`, `packages/org/src/task-keyword.ts:3`, `packages/org/src/task-keyword.ts:6`, `packages/org/src/types.ts:201`, `packages/shared/src/types/block.ts:97`.

Comment lines per code line: 0.23 over everything, 0.345 in source, 0.126 in tests.

| Package | Code lines | Comment lines | Comments per code line |
| --- | --- | --- | --- |
| api | 89 | 3 | 0.034 |
| desktop | 232,764 | 52,515 | 0.226 |
| embeddings | 459 | 54 | 0.118 |
| org | 8,581 | 2,268 | 0.264 |
| shared | 11,690 | 3,852 | 0.33 |
| site | 2,841 | 407 | 0.143 |

| Folder | Code lines | Comment lines | Comments per code line |
| --- | --- | --- | --- |
| `api/(root)` | 7 | 0 | 0 |
| `api/src` | 82 | 3 | 0.037 |
| `desktop/(root)` | 93 | 60 | 0.645 |
| `desktop/audit` | 8,398 | 1,252 | 0.149 |
| `desktop/e2e` | 39,915 | 5,966 | 0.149 |
| `desktop/electron` | 104,170 | 24,548 | 0.236 |
| `desktop/scripts` | 2,120 | 393 | 0.185 |
| `desktop/src` | 75,374 | 19,856 | 0.263 |
| `desktop/test-support` | 2,694 | 440 | 0.163 |
| `embeddings/src` | 459 | 54 | 0.118 |
| `org/(root)` | 8 | 1 | 0.125 |
| `org/src` | 8,547 | 2,261 | 0.265 |
| `org/test-support` | 26 | 6 | 0.231 |
| `shared/(root)` | 8 | 1 | 0.125 |
| `shared/scripts` | 114 | 6 | 0.053 |
| `shared/src` | 11,568 | 3,845 | 0.332 |
| `site/(root)` | 47 | 25 | 0.532 |
| `site/e2e` | 679 | 81 | 0.119 |
| `site/scripts` | 680 | 87 | 0.128 |
| `site/src` | 508 | 154 | 0.303 |
| `site/test` | 927 | 60 | 0.065 |

The least commented source files (200 or more code lines):

| File | Code lines | Comment lines | Ratio |
| --- | --- | --- | --- |
| `packages/desktop/src/assets/icons/fluent-icons.ts` | 263 | 4 | 0.015 |
| `packages/desktop/electron/main/services/connection-query.ts` | 265 | 14 | 0.053 |
| `packages/shared/src/formula/functions.ts` | 312 | 20 | 0.064 |
| `packages/shared/src/formula/evaluate.ts` | 258 | 17 | 0.066 |
| `packages/desktop/electron/main/db/schema.ts` | 240 | 19 | 0.079 |
| `packages/desktop/src/components/settings/EmojiPanel.tsx` | 235 | 20 | 0.085 |
| `packages/desktop/electron/main/services/connection-tools.ts` | 731 | 64 | 0.088 |
| `packages/desktop/src/components/PdfViewer.tsx` | 592 | 62 | 0.105 |
| `packages/desktop/src/components/OutlineItem.tsx` | 883 | 96 | 0.109 |
| `packages/desktop/src/lib/graph-canvas.ts` | 208 | 24 | 0.115 |

The most commented (100 or more code lines):

| File | Code lines | Comment lines | Ratio |
| --- | --- | --- | --- |
| `packages/org/src/types.ts` | 142 | 214 | 1.507 |
| `packages/shared/src/types/block.ts` | 463 | 683 | 1.475 |
| `packages/org/src/serialize-types.ts` | 127 | 180 | 1.417 |
| `packages/desktop/src/lib/decoration.ts` | 197 | 261 | 1.325 |
| `packages/desktop/electron/main/session/state.ts` | 132 | 140 | 1.061 |

Suppressions with no reason beside them (`eslint-disable` without `-- why`, `@ts-expect-error` and `@ts-ignore` with no text): 8. `packages/desktop/audit/graph/src/fa2worker.ts:5 @ts-expect-error`, `packages/desktop/src/components/OtherNamesEditor.tsx:30 eslint-disable`, `packages/desktop/src/components/Outliner.tsx:214 eslint-disable`, `packages/desktop/src/components/SearchClauseRow.tsx:958 eslint-disable`, `packages/desktop/src/components/map/MapSection.tsx:307 eslint-disable`, `packages/desktop/src/components/outline-item/useRowContent.tsx:344 eslint-disable`, `packages/desktop/src/components/outline-item/useRowContent.tsx:349 eslint-disable`, `packages/desktop/src/hooks/useMentionTagPopups.ts:136 eslint-disable`.

## 12. Hotspots

Source files only. The score is commits that changed the file (renames not followed) times the sum of its functions' cyclomatic complexity.

| Order | File | Commits | Cyclomatic sum | Lines | Score |
| --- | --- | --- | --- | --- | --- |
| 1 | `packages/desktop/src/components/Outliner.tsx` | 178 | 619 | 2,082 | 110,182 |
| 2 | `packages/desktop/electron/main/services/blocks.ts` | 154 | 613 | 4,081 | 94,402 |
| 3 | `packages/desktop/src/components/OutlineItem.tsx` | 322 | 219 | 997 | 70,518 |
| 4 | `packages/desktop/src/components/GraphView.tsx` | 80 | 836 | 3,308 | 66,880 |
| 5 | `packages/desktop/electron/main/services/placements.ts` | 124 | 395 | 3,044 | 48,980 |
| 6 | `packages/desktop/src/services/history/history-store.ts` | 85 | 491 | 1,365 | 41,735 |
| 7 | `packages/desktop/src/lib/ipc.ts` | 181 | 222 | 1,832 | 40,182 |
| 8 | `packages/desktop/src/components/outliner/canvasHooks.ts` | 62 | 580 | 1,889 | 35,960 |
| 9 | `packages/desktop/src/hooks/useBlockEditor.ts` | 83 | 420 | 1,701 | 34,860 |
| 10 | `packages/desktop/src/App.tsx` | 132 | 264 | 1,511 | 34,848 |
| 11 | `packages/desktop/src/components/PropertyValueOutlineItem.tsx` | 109 | 290 | 1,159 | 31,610 |
| 12 | `packages/desktop/src/lib/editor-dom.ts` | 41 | 763 | 1,979 | 31,283 |
| 13 | `packages/desktop/electron/main/org-sync/load.ts` | 113 | 275 | 1,466 | 31,075 |
| 14 | `packages/desktop/electron/main/org-sync/reload.ts` | 43 | 628 | 1,961 | 27,004 |
| 15 | `packages/desktop/electron/main/services/search.ts` | 63 | 385 | 1,689 | 24,255 |
| 16 | `packages/org/src/serialize.ts` | 71 | 338 | 927 | 23,998 |
| 17 | `packages/desktop/src/contexts/DataVersion.tsx` | 40 | 532 | 1,771 | 21,280 |
| 18 | `packages/desktop/electron/main/ipc/index.ts` | 72 | 267 | 781 | 19,224 |
| 19 | `packages/desktop/electron/main/org-sync/serialize-data.ts` | 65 | 285 | 1,280 | 18,525 |
| 20 | `packages/desktop/electron/main/workspace-session.ts` | 128 | 133 | 678 | 17,024 |

## The gates that hold these numbers

Stage CH1 (`docs/plans/code-health.md`) put a command behind each measure. They are described in `docs/quality/gates.md`; this section says which number each one holds.

- **The ratchet** (`pnpm check:ratchet`): the counters of measure 3, 10 and 11 (`as any`, `as unknown as`, `@ts-ignore`, `eslint-disable`, skipped and focused tests, TODO, FIXME) against ceilings in `docs/quality/ratchet.json`; every file over 1,000 lines against its ceiling in `docs/quality/file-size-ceilings.json` (measure 1; ESLint's own freeze of `max-lines` lets a frozen file grow, the ceiling does not); and the numbers of this baseline, of the suppressions and of the other gates' frozen lists against the last commit. A number rises only in a commit whose message starts with `ratchet:`.

- **The commit hook** (`lefthook.yml`, installed by `pnpm install`): on each commit the changed files go through ESLint (the frozen suppressions held), a Prettier check that rewrites nothing and spares a file that did not match at HEAD, the type check of their packages, and the whole-repo checks of dead code, architecture and duplication, a secrets scan and the ratchet; the commit message is read for the `ratchet:` marker. It takes 4 to 17 seconds on commits of 1 to 200 files, against a budget of 30.

- **The Claude Code hooks** (`.claude/settings.json`): after each edit of a TypeScript file ESLint, the Prettier check and the size ceiling run on that file; a session may not edit a gate's configuration, the suppressions, the baseline or the ratchet, skip the commit hooks, freeze new violations or make a `ratchet:` commit (the user can allow an edit for one session with `ALEPH_GATES_OVERRIDE`); and a session that is about to end runs the ratchet and the commit hook's checks on what it changed, and goes on until they pass, within 50 seconds and three tries at one failure.

- **The supply chain**: a dependency a `package.json` gains needs a line in `docs/dependencies.md` with its reason, checked by `pnpm check:dependencies`, which also reads the lockfile's hosts and hashes (measure 8); `pnpm audit:deps` and `pnpm audit:osv` fail on an advisory that is not on `docs/quality/advisories-known.json`, the list of the day the gates went in. The packaged-app spec (`packages/desktop/e2e/packaged-app.spec.ts`, measure 9) reads the build's window settings, page policy and fuses and holds each no weaker than it was.

## Not measured, and why

- **Test coverage and mutation score** (measure 10): see section 10.
- **Files outside the count:** 9 `.mjs`, 6 `.cjs`, 7 `.d.ts`, 33 `.swift`, 35 `.astro` under `packages/` (fixtures aside), and the phone's Swift (`packages/mobile`). The Astro pages of the site are not TypeScript files.
- **Files with no tsconfig** are measured for size, complexity, counters, comments and duplication, and left out of the type-aware lint and the type coverage (section 4).
- **What no command can check** (the plan names three): whether a component breaks rule 10, whether a comment says why, whether a new name is a synonym of an old one. The proxies are measures 5, 7 and 11.

## How long each tool took

<!-- timings:begin (not deterministic: the comparison leaves this section out) -->

Seconds of wall-clock time on 10 cores, 16 GB, darwin arm64, one tool at a time. These change from run to run; CH1's hook design reads them. The same numbers are in `docs/quality/baseline-timings.json`.

| Tool | Seconds |
| --- | --- |
| syntax scan (TypeScript API, every file) | 1.5 |
| git history (commits per file) | 0.1 |
| eslint: function length and complexity | 7.5 |
| eslint strict-type-checked: api | 1.1 |
| eslint strict-type-checked: desktop-main | 12.4 |
| eslint strict-type-checked: desktop-renderer | 11.9 |
| eslint strict-type-checked: embeddings | 1.2 |
| eslint strict-type-checked: org | 2.0 |
| eslint strict-type-checked: shared | 2.4 |
| eslint strict-type-checked: site | 2.0 |
| type-coverage: api | 0.7 |
| type-coverage: desktop-main | 4.6 |
| type-coverage: desktop-renderer | 5.7 |
| type-coverage: embeddings | 0.5 |
| type-coverage: org | 0.9 |
| type-coverage: shared | 1.1 |
| type-coverage: site | 1.2 |
| jscpd: source | 0.2 |
| jscpd: source, names and literals ignored | 0.2 |
| jscpd: all files | 0.3 |
| knip | 1.9 |
| dependency-cruiser | 1.9 |
| semgrep (4 rule packs) | 18.1 |
| gitleaks (whole history) | 2.4 |
| pnpm audit | 5.5 |
| pnpm audit --prod | 1.3 |
| install scripts (installed packages) | 0.2 |
| npm registry (publish dates of direct dependencies) | 6.1 |
| **all together** | **97.2** |

<!-- timings:end -->
