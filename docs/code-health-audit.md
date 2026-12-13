# Code health ledger

> **Reference since 2026-12-13** (`docs/plans/lighter-process.md`, item 8): code health ended with CH3, and what is still frozen falls as the code is worked (the user's answer of 2026-12-08), held by the ratchet, so it has no items. "What's next?" reads the backlog alone. This file keeps what was measured and how.

The fourth ledger, beside the architecture audit, the design system and the efficiency audit. It holds the twelve measures of `docs/plans/code-health.md` as one run of `pnpm quality:baseline` (in `packages/desktop`) wrote them. The numbers are in `docs/quality/baseline.json`, which CH1's ratchet compares against. This file is written whole by the script: change nothing here by hand.

Measured: 1,941 TypeScript files, 356,529 lines (180,818 source, 164,010 test, 11,701 tooling), under `packages/` (declaration files, JavaScript, Astro pages and the phone's Swift are left out). The tree is `packages/` at git tree `2e9e188d82be`. Two runs on one tree write the same baseline and the same ledger; only the timings section at the end differs.

Tools and versions: eslint 10.16.0, knip 6.50.0, jscpd 5.4.3, dependency-cruiser 18.9.0, semgrep 1.188.0, gitleaks 8.30.1, typescript 6.0.3, typescript-eslint 8.74.0, eslint-plugin-sonarjs 4.2.3, type-coverage 2.31.2, pnpm 9.0.0.

## The twelve measures at a glance

| # | Measure | Headline | Worst offender |
| --- | --- | --- | --- |
| 1 | Size | 0 files over 2,000 lines, 26 over 1,000, 129 over 500; 394 functions over 100 lines | largest file `packages/desktop/src/lib/editor-dom.ts:1`: 1,972<br>longest function `packages/desktop/src/hooks/useBlockEditor.ts:156`: 1,450 |
| 2 | Complexity | 343 functions over cognitive 15; 169 over cyclomatic 20 | highest cognitive complexity `packages/desktop/electron/main/services/outline-edit.test.ts:600`: 486<br>highest cyclomatic complexity `packages/desktop/electron/main/services/outline-edit.test.ts:600`: 254 |
| 3 | Type safety | api 100%, desktop-main 99.33%, desktop-renderer 99.82%, embeddings 99.92%, org 99.91%, shared 99.8%, site 99.78%; 0 `as any`, 279 `as unknown as` | lowest type coverage (program) `packages/desktop/tsconfig.node.json`: desktop-main 99.33%<br>most untyped identifiers (strict) `packages/desktop/electron/main/org-sync/serialize-data.ts:1`: 49<br>most non-null assertions `packages/desktop/audit/graph/src/layout-measures.ts:1`: 61 |
| 4 | Lint | 1,765 violations of strict-type-checked, 23 rules | rule with most violations (@typescript-eslint/restrict-template-expressions), first site `packages/api/src/index.ts:24`: 1,192<br>file with most violations `packages/desktop/electron/main/org-sync/reload-parts.test.ts:29`: 41 |
| 5 | Duplication | 0.03% of source lines, 5 clones (1.97%, 739 clones with tests) | largest clone (source) `packages/desktop/src/components/SearchClauseRow.tsx:665`: 14 |
| 6 | Dead code | 0 unused files, 0 unused exports, 0 unused types, 0 unused dependencies |  |
| 7 | Architecture | 98 imports against the layering rules (80 components import the data service), 30 import cycles | rule with most violations (components-not-services), first edge `packages/desktop/src/components/AddBlockRow.tsx`: 80<br>longest import cycle `packages/desktop/src/components/OutlineItem.tsx:1`: 6 |
| 8 | Dependencies | 86 direct; 97 known advisories (10 production); 6 with install scripts; 11 published in the 30 days before the lockfile | project with most direct dependencies `packages/desktop/package.json:1`: 62<br>critical advisory in proxy-addr, reached from packages/api `packages/api/package.json:1`: proxy-addr vulnerable to IP spoofing via IPv4-mapped IPv6 trust subnet |
| 9 | Security | 2 semgrep findings; 0 gitleaks hits; 1 IPC channels with no schema; 353 SQL call sites built by interpolation | semgrep finding `packages/desktop/src/components/PillWidget.tsx:536`: WARNING react-dangerouslysetinnerhtml<br>SQL built by interpolation (first of the count) `packages/desktop/electron/main/change-set-check.ts:54`: 353 |
| 10 | Tests | 6,175 test cases; 2 skips, 15 onlys; coverage and mutation not measured | file with most skips and onlys `packages/desktop/audit/graph/src/app-levels.ts:198`: 4 |
| 11 | Comments | 15 TODO, 0 FIXME; 0.349 comment lines per code line in source; 1 suppressions with no reason | least commented large source file `packages/desktop/src/assets/icons/fluent-icons.ts:1`: 0.015<br>a TODO `packages/desktop/e2e/task-blocks.spec.ts:2`: 15 |
| 12 | Hotspots | the files that are large, complex and changed often | highest hotspot score `packages/desktop/src/components/OutlineItem.tsx:1`: 70,850 |

## The sizing for the burn-down (CH3)

**0 files are over 2,000 lines** (0 source, 0 test). At one file a session, that is the number of sessions CH3's step 4 holds. In hotspot order, the first to split first (hotspot is the file's commit count times the sum of its functions' cyclomatic complexity):

_none_

A file of 2,000 lines is about 27,000 tokens and one of 4,500 about 60,000, at roughly 13 tokens a line.

## 1. Size

| Package | Files | Lines | > 500 | > 1,000 | > 2,000 |
| --- | --- | --- | --- | --- | --- |
| api | 8 | 85 | 0 | 0 | 0 |
| desktop | 1,691 | 322,914 | 121 | 24 | 0 |
| embeddings | 6 | 560 | 0 | 0 | 0 |
| org | 65 | 11,891 | 4 | 0 | 0 |
| shared | 132 | 17,410 | 4 | 2 | 0 |
| site | 39 | 3,669 | 0 | 0 | 0 |

| Folder | Files | Lines | > 500 | > 1,000 | > 2,000 |
| --- | --- | --- | --- | --- | --- |
| `api/(root)` | 1 | 8 | 0 | 0 | 0 |
| `api/src` | 7 | 77 | 0 | 0 | 0 |
| `desktop/(root)` | 3 | 163 | 0 | 0 | 0 |
| `desktop/audit` | 41 | 10,602 | 3 | 1 | 0 |
| `desktop/e2e` | 281 | 52,090 | 16 | 2 | 0 |
| `desktop/electron` | 623 | 146,810 | 66 | 11 | 0 |
| `desktop/scripts` | 13 | 2,759 | 1 | 0 | 0 |
| `desktop/src` | 684 | 106,036 | 32 | 10 | 0 |
| `desktop/test-support` | 46 | 4,454 | 3 | 0 | 0 |
| `embeddings/src` | 6 | 560 | 0 | 0 | 0 |
| `org/(root)` | 1 | 10 | 0 | 0 | 0 |
| `org/src` | 63 | 11,846 | 4 | 0 | 0 |
| `org/test-support` | 1 | 35 | 0 | 0 | 0 |
| `shared/(root)` | 1 | 10 | 0 | 0 | 0 |
| `shared/scripts` | 1 | 133 | 0 | 0 | 0 |
| `shared/src` | 130 | 17,267 | 4 | 2 | 0 |
| `site/(root)` | 3 | 84 | 0 | 0 | 0 |
| `site/e2e` | 5 | 847 | 0 | 0 | 0 |
| `site/scripts` | 5 | 870 | 0 | 0 | 0 |
| `site/src` | 15 | 756 | 0 | 0 | 0 |
| `site/test` | 11 | 1,112 | 0 | 0 | 0 |

The 20 largest files:

| File | Lines | Kind |
| --- | --- | --- |
| `packages/desktop/src/lib/editor-dom.ts` | 1,972 | source |
| `packages/desktop/src/components/outliner/canvasHooks.ts` | 1,887 | source |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 1,852 | test |
| `packages/desktop/src/lib/ipc.ts` | 1,827 | source |
| `packages/desktop/src/contexts/DataVersion.tsx` | 1,771 | source |
| `packages/desktop/src/lib/graph-gl.ts` | 1,636 | source |
| `packages/desktop/electron/main/document/document.ts` | 1,633 | source |
| `packages/desktop/src/hooks/useBlockEditor.ts` | 1,625 | source |
| `packages/desktop/electron/main/document/devices.test.ts` | 1,608 | test |
| `packages/desktop/electron/main/services/search.ts` | 1,604 | source |
| `packages/shared/src/outline-edits.ts` | 1,587 | source |
| `packages/desktop/src/App.tsx` | 1,506 | source |
| `packages/desktop/e2e/undo-gestures.spec.ts` | 1,490 | test |
| `packages/desktop/electron/main/org-sync/org-writer.test.ts` | 1,478 | test |
| `packages/desktop/electron/main/org-sync/org-writer.ts` | 1,439 | source |
| `packages/desktop/electron/main/org-sync/load.ts` | 1,436 | source |
| `packages/desktop/audit/crdt/measure.ts` | 1,306 | tooling |
| `packages/desktop/electron/main/org-sync/serialize-data.ts` | 1,256 | source |
| `packages/desktop/src/components/SearchClauseRow.tsx` | 1,254 | source |
| `packages/desktop/electron/main/history/workspace-history.ts` | 1,243 | source |

Functions over 100 lines: 394 (desktop 376, embeddings 2, org 11, shared 3, site 2). The 10 longest, the first 30 in baseline.json:

| Function | Where | Lines |
| --- | --- | --- |
| Function 'useBlockEditor' | `packages/desktop/src/hooks/useBlockEditor.ts:156` | 1,450 |
| Function 'DataVersionProvider' | `packages/desktop/src/contexts/DataVersion.tsx:470` | 1,185 |
| Arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:599` | 1,061 |
| Function 'PropertyValueRow' | `packages/desktop/src/components/PropertyValueOutlineItem.tsx:150` | 933 |
| Function 'OutlineItemRow' | `packages/desktop/src/components/OutlineItem.tsx:51` | 902 |
| Function 'useRowGestures' | `packages/desktop/src/components/outline-item/useRowGestures.tsx:49` | 901 |
| Function 'useOutlinerDnD' | `packages/desktop/src/components/outliner/useOutlinerDnD.tsx:122` | 892 |
| Function 'useRowContent' | `packages/desktop/src/components/outline-item/useRowContent.tsx:73` | 883 |
| Arrow function | `packages/desktop/src/services/history/history-store.test.ts:39` | 864 |
| Arrow function | `packages/desktop/src/components/outliner/useOutlinerDnD.tsx:153` | 858 |

## 2. Complexity

Cognitive complexity over 15 (SonarSource's measure): 343 functions (desktop 320, embeddings 1, org 12, shared 6, site 4). The 10 worst:

| Function | Where | Score |
| --- | --- | --- |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:600` | 486 |
| Generator function 'planReloadSteps' | `packages/desktop/electron/main/org-sync/reload-plan.ts:144` | 205 |
| Function 'measure' | `packages/desktop/audit/graph/src/layout-measures.ts:36` | 141 |
| Arrow function | `packages/desktop/src/components/PillWidget.tsx:345` | 123 |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:1667` | 122 |
| Async arrow function | `packages/desktop/src/hooks/useBlockEditor.ts:876` | 120 |
| Async function 'appLayout' | `packages/desktop/audit/graph/src/app-layout.ts:138` | 103 |
| Method 'translate' | `packages/desktop/electron/main/document/translator.ts:348` | 100 |
| Function 'buildSnapshot' | `packages/desktop/electron/main/org-sync/snapshot.ts:217` | 91 |
| Function 'check' | `packages/desktop/audit/budget-check.ts:255` | 87 |

Cyclomatic complexity over 20: 169 functions (desktop 160, org 7, shared 1, site 1). The 10 worst:

| Function | Where | Score |
| --- | --- | --- |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:600` | 254 |
| Generator function 'planReloadSteps' | `packages/desktop/electron/main/org-sync/reload-plan.ts:144` | 164 |
| Function 'OutlineItemRow' | `packages/desktop/src/components/OutlineItem.tsx:51` | 139 |
| Async arrow function | `packages/desktop/src/hooks/useBlockEditor.ts:876` | 104 |
| Arrow function | `packages/desktop/src/components/PillWidget.tsx:345` | 90 |
| Function 'HoistTitle' | `packages/desktop/src/components/outliner/HoistTitle.tsx:51` | 83 |
| Function 'unnamed' | `packages/desktop/electron/main/change-sets.test.ts:293` | 81 |
| Function 'useRowStructure' | `packages/desktop/src/components/outline-item/useRowStructure.tsx:45` | 81 |
| Async arrow function | `packages/desktop/electron/main/services/outline-edit.test.ts:1667` | 70 |
| Function 'PropertyValueRow' | `packages/desktop/src/components/PropertyValueOutlineItem.tsx:150` | 67 |

## 3. Type safety

Type coverage is `type-coverage --strict` per tsconfig program, run from each package, so a program counts only its own package's files. Strict mode counts `any`, assertions (`as X`) and non-null `!` as untyped.

| Program | Coverage | Typed / total identifiers | Untyped |
| --- | --- | --- | --- |
| api | 100% | 109 / 109 | 0 |
| desktop-main | 99.33% | 342,803 / 345,101 | 2,298 |
| desktop-renderer | 99.82% | 202,976 / 203,343 | 367 |
| embeddings | 99.92% | 1,298 / 1,299 | 1 |
| org | 99.91% | 25,277 / 25,299 | 22 |
| shared | 99.8% | 32,669 / 32,734 | 65 |
| site | 99.78% | 8,765 / 8,784 | 19 |

Counters (the baseline lists the file and line of each, except the two marked):

| Counter | Total | Source / test / tooling | By package |
| --- | --- | --- | --- |
| `as any` | 0 | 0 / 0 / 0 |  |
| `as unknown as T` | 279 | 40 / 194 / 45 | desktop 269, org 5, shared 2, site 3 |
| `<any>x` | 0 | 0 / 0 / 0 |  |
| `@ts-ignore` | 0 | 0 / 0 / 0 |  |
| `@ts-expect-error` | 3 | 0 / 0 / 3 | desktop 3 |
| `@ts-nocheck` | 0 | 0 / 0 / 0 |  |
| `eslint-disable` | 6 | 6 / 0 / 0 | desktop 6 |
| non-null `!` (per-file counts only) | 284 | 0 / 0 / 284 | desktop 284 |
| the `any` keyword anywhere (per-file counts only) | 9 | 0 / 0 / 9 | desktop 9 |
| `catch` with no statement | 125 | 70 / 54 / 1 | desktop 125 |
| skipped or todo tests | 2 | 0 / 2 / 0 | site 2 |
| `.only` tests | 15 | 1 / 2 / 12 | desktop 15 |

Empty `catch` blocks: 125, of which 0 hold no comment either. The plan's rule is that a catch rethrows, logs or carries a reason. Sites: `packages/desktop/audit/harness.ts:441`, `packages/desktop/audit/large-write.spec.ts:195`, `packages/desktop/audit/long-lists.spec.ts:153`, `packages/desktop/audit/outside-reload.spec.ts:249`, `packages/desktop/audit/rename.spec.ts:255`, `packages/desktop/audit/take.spec.ts:119`, `packages/desktop/e2e/attachments.spec.ts:635`, `packages/desktop/e2e/graph-drag.spec.ts:219`, `packages/desktop/electron/main/change-set-check.ts:238`, `packages/desktop/electron/main/change-sets.test.ts:679`, `packages/desktop/electron/main/change-sets.test.ts:816`, `packages/desktop/electron/main/change-sets.test.ts:912`, and 113 more in baseline.json.

`as any` sites: .

`@ts-expect-error` sites: `packages/desktop/audit/graph/src/fa2worker.ts:3`, `packages/desktop/audit/graph/src/fa2worker.ts:5`, `packages/desktop/electron.vite.config.ts:3`. `eslint-disable` sites: `packages/desktop/src/components/OtherNamesEditor.tsx:30`, `packages/desktop/src/components/SearchClauseRow.tsx:944`, `packages/desktop/src/components/map/MapSection.tsx:308`, `packages/desktop/src/components/outline-item/useRowContent.tsx:345`, `packages/desktop/src/components/outline-item/useRowContent.tsx:355`, `packages/desktop/src/hooks/useMentionTagPopups.ts:136`.

Files with the most untyped identifiers (strict mode):

| File | Untyped |
| --- | --- |
| `packages/desktop/electron/main/org-sync/serialize-data.ts` | 49 |
| `packages/desktop/electron/main/save-away.test.ts` | 42 |
| `packages/desktop/electron/main/services/library-filing.ts` | 41 |
| `packages/desktop/electron/main/services/graph-kept.ts` | 39 |
| `packages/desktop/electron/main/document/document.ts` | 36 |
| `packages/desktop/electron/main/document/translator.ts` | 36 |
| `packages/desktop/electron/main/services/block-properties.ts` | 35 |
| `packages/desktop/electron/main/services/search.ts` | 35 |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 32 |
| `packages/desktop/electron/main/org-sync/org-writer.ts` | 31 |

Files with the most non-null `!`:

| File | Count |
| --- | --- |
| `packages/desktop/audit/graph/src/layout-measures.ts` | 61 |
| `packages/desktop/audit/graph/src/app-levels.ts` | 41 |
| `packages/desktop/audit/graph/src/app-layout.ts` | 27 |
| `packages/desktop/audit/graph/src/app-tune.ts` | 27 |
| `packages/desktop/audit/graph/src/app-gpu-layout.ts` | 25 |
| `packages/desktop/audit/graph/src/app-draw.ts` | 19 |
| `packages/desktop/audit/graph/src/app-load.ts` | 18 |
| `packages/desktop/audit/graph/src/webgl.ts` | 15 |
| `packages/desktop/audit/graph/src/draw.ts` | 13 |
| `packages/desktop/audit/graph/src/common.ts` | 11 |

## 4. Lint

typescript-eslint `strictTypeChecked` with ESLint's recommended rules, one run per tsconfig program, inline `eslint-disable` comments ignored. 373 files belong to no tsconfig (the end-to-end specs, the audit harness, test helpers) and are not linted here. 0 files did not parse.

| Program | Files linted | Violations |
| --- | --- | --- |
| api | 7 | 2 |
| desktop-main | 639 | 1,098 |
| desktop-renderer | 684 | 500 |
| embeddings | 6 | 0 |
| org | 63 | 57 |
| shared | 130 | 58 |
| site | 39 | 50 |

| Package | Violations | Its top rules |
| --- | --- | --- |
| api | 2 | `@typescript-eslint/require-await` 1, `@typescript-eslint/restrict-template-expressions` 1 |
| desktop | 1,598 | `@typescript-eslint/restrict-template-expressions` 1,068, `@typescript-eslint/require-await` 205, `@typescript-eslint/no-unnecessary-condition` 128, `@typescript-eslint/no-confusing-void-expression` 39 |
| org | 57 | `@typescript-eslint/restrict-template-expressions` 55, `@typescript-eslint/no-unnecessary-condition` 2 |
| shared | 58 | `@typescript-eslint/restrict-template-expressions` 40, `@typescript-eslint/no-unused-vars` 16, `@typescript-eslint/no-unsafe-assignment` 2 |
| site | 50 | `@typescript-eslint/restrict-template-expressions` 28, `@typescript-eslint/no-unsafe-assignment` 11, `@typescript-eslint/no-unsafe-member-access` 4, `@typescript-eslint/no-unsafe-call` 3 |

The 15 rules with the most violations:

| Rule | Violations | Files | First site |
| --- | --- | --- | --- |
| `@typescript-eslint/restrict-template-expressions` | 1,192 | 294 | `packages/api/src/index.ts:24` |
| `@typescript-eslint/require-await` | 206 | 39 | `packages/api/src/services/blocks.ts:4` |
| `@typescript-eslint/no-unnecessary-condition` | 131 | 53 | `packages/desktop/electron/main/change-sets.test.ts:381` |
| `@typescript-eslint/no-unused-vars` | 51 | 18 | `packages/desktop/electron/main/audit.ts:469` |
| `@typescript-eslint/no-confusing-void-expression` | 39 | 16 | `packages/desktop/src/App.tsx:159` |
| `@typescript-eslint/no-unsafe-assignment` | 27 | 14 | `packages/desktop/electron/main/document/reader.ts:436` |
| `@typescript-eslint/unbound-method` | 22 | 12 | `packages/desktop/electron/main/audit.ts:279` |
| `@typescript-eslint/no-deprecated` | 21 | 15 | `packages/desktop/electron.vite.config.ts:29` |
| `@typescript-eslint/no-unsafe-argument` | 19 | 6 | `packages/desktop/electron/main/document/document.ts:395` |
| `@typescript-eslint/no-unnecessary-type-assertion` | 12 | 6 | `packages/desktop/electron/main/document/applier.ts:474` |
| `@typescript-eslint/no-unsafe-member-access` | 9 | 5 | `packages/desktop/electron/main/change-sets.test.ts:337` |
| `@typescript-eslint/no-dynamic-delete` | 7 | 7 | `packages/desktop/electron/main/document/reader.ts:572` |
| `@typescript-eslint/no-meaningless-void-operator` | 5 | 3 | `packages/desktop/electron/main/document/document.test.ts:517` |
| `@typescript-eslint/no-unsafe-call` | 5 | 4 | `packages/desktop/electron.vite.config.ts:11` |
| `@typescript-eslint/no-unnecessary-type-parameters` | 4 | 4 | `packages/desktop/electron/main/ipc/registry.ts:101` |

The 10 files with the most violations (the first line a violation sits on):

| File | Violations | First line |
| --- | --- | --- |
| `packages/desktop/electron/main/org-sync/reload-parts.test.ts` | 41 | 29 |
| `packages/desktop/electron/main/services/outline-edit.test.ts` | 39 | 212 |
| `packages/desktop/electron/main/document/devices.test.ts` | 38 | 160 |
| `packages/desktop/electron/main/org-sync/pipeline-perf.test.ts` | 29 | 49 |
| `packages/desktop/src/contexts/DataVersion.test.tsx` | 29 | 38 |
| `packages/desktop/electron/main/org-sync/org-writer.test.ts` | 27 | 69 |
| `packages/desktop/electron/main/services/graph-kept.test.ts` | 27 | 116 |
| `packages/desktop/electron/main/org-sync/step-pages.test.ts` | 22 | 47 |
| `packages/desktop/electron/main/services/tag-inheritance.test.ts` | 22 | 133 |
| `packages/desktop/electron/main/session/reload.ts` | 21 | 329 |

## 5. Duplication

.jscpd.json, the duplication gate's own configuration (50 tokens, 5 lines, typescript and tsx); "source" leaves out tests, e2e, audit, test helpers, fixtures and generated files; "allFiles" leaves out build output alone; "renamed" also treats names and literals as equal.

| Scope | Duplicated | Clones | Lines scanned | Across packages |
| --- | --- | --- | --- | --- |
| source | 0.03% (49 lines) | 5 | 183,642 | 0 |
| sourceRenamed | 6.81% (12,506 lines) | 861 | 183,642 | 52 |
| allFiles | 1.97% (7,009 lines) | 739 | 355,129 | 5 |

The 10 largest clones in source:

| One copy | The other | Lines |
| --- | --- | --- |
| `packages/desktop/src/components/SearchClauseRow.tsx:665-678` | `packages/desktop/src/components/SearchClauseRow.tsx:704-716` | 14 |
| `packages/desktop/electron/main/session/copies.ts:32-42` | `packages/desktop/electron/main/session/swap.ts:61-68` | 11 |
| `packages/desktop/src/components/OutlineItem.tsx:290-299` | `packages/desktop/src/components/OutlineItem.tsx:484-493` | 10 |
| `packages/desktop/src/components/AttachmentLightbox.tsx:103-110` | `packages/desktop/src/components/PdfViewer.tsx:689-696` | 8 |
| `packages/desktop/electron/main/document/document.ts:236-241` | `packages/desktop/electron/main/document/document.ts:361-366` | 6 |

No clone in source joins two packages.

## 6. Dead code

knip with `knip.json`, the dead-code gate's own configuration (the end-to-end specs, the audit harness, scripts and test helpers are entry points; each kind of issue has a severity there). A count here is knip's reading: a dependency it calls unused may be loaded by a name it cannot see.

_none_

The 10 files with the most unused exports and types:

_none_

## 7. Architecture

dependency-cruiser with `.dependency-cruiser.cjs`, the architecture gate's own configuration, run without `--ignore-known` so the count includes what `.dependency-cruiser-known-violations.json` freezes. It states CLAUDE.md rules 1, 2 and 3 (the renderer and the main process import each other only through the bridge; a component calls hooks, a hook the data service; the instance server's routers call services; the package direction), tests imported by shipped code, and cycles. An import edge has no line number in this tool's report, so a finding names the two files.

2,127 modules and 10,946 dependencies cruised.

| Rule | Violations |
| --- | --- |
| `components-not-ipc` | 12 |
| `components-not-services` | 80 |
| `hooks-not-components` | 6 |
| `no-circular` | 41 |

30 distinct import cycles, the longest of 6 files. The five longest:

- `packages/desktop/src/components/OutlineItem.tsx` → `packages/desktop/src/components/outline-item/useRowContent.tsx` → `packages/desktop/src/components/ViewChip.tsx` → `packages/desktop/src/components/ViewPanel.tsx` → `packages/desktop/src/components/SearchSetupPanel.tsx` → `packages/desktop/src/components/SearchClauseRow.tsx`
- `packages/desktop/src/components/OutlineItem.tsx` → `packages/desktop/src/components/ViewChip.tsx` → `packages/desktop/src/components/ViewPanel.tsx` → `packages/desktop/src/components/SearchSetupPanel.tsx` → `packages/desktop/src/components/SearchClauseRow.tsx`
- `packages/desktop/src/components/OutlineItem.tsx` → `packages/desktop/src/components/ViewPanel.tsx` → `packages/desktop/src/components/SearchSetupPanel.tsx` → `packages/desktop/src/components/SearchClauseRow.tsx`
- `packages/desktop/src/contexts/DataVersion.tsx` → `packages/desktop/src/lib/child-tags.ts` → `packages/desktop/src/services/local-data-service.ts` → `packages/desktop/src/services/data-version-bridge.ts`
- `packages/desktop/src/components/ClonedBlockEntry.tsx` → `packages/desktop/src/components/OutlineItem.tsx` → `packages/desktop/src/components/ReferencesSection.tsx`

`components-not-ipc` (12):

| From | To |
| --- | --- |
| `packages/desktop/src/components/LinkToolbar.tsx` | `packages/desktop/src/lib/ipc.ts` |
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

Components that import the renderer's data service (80), by the service file: `packages/desktop/src/services/local-data-service.ts` 40, `packages/desktop/src/services/history/index.ts` 17, `packages/desktop/src/services/data-version-bridge.ts` 8, `packages/desktop/src/services/outline-edit.ts` 6, `packages/desktop/src/services/code-block.ts` 2; every edge is in baseline.json.

## 8. Dependencies

| Project | Direct | Production | Development | Workspace links |
| --- | --- | --- | --- | --- |
| . | 19 | 0 | 19 | 0 |
| packages/api | 7 | 2 | 5 | 0 |
| packages/desktop | 62 | 33 | 29 | 3 |
| packages/embeddings | 5 | 2 | 3 | 0 |
| packages/org | 6 | 1 | 5 | 1 |
| packages/shared | 5 | 1 | 4 | 0 |
| packages/site | 11 | 4 | 7 | 2 |

Known advisories (pnpm audit, the registry's service as of the run): 97 distinct advisories. pnpm's own summary counts each affected version of a package and reads 8 low, 42 moderate, 55 high, 3 critical. An advisory has no line: it names a package and the projects whose dependencies reach it.

| Where | critical | high | moderate | low |
| --- | --- | --- | --- | --- |
| all | 3 | 54 | 33 | 7 |
| production dependencies only | 1 | 3 | 4 | 2 |
| reached from . | 2 | 7 | 9 | 4 |
| reached from packages/api | 3 | 12 | 13 | 3 |
| reached from packages/desktop | 2 | 45 | 26 | 5 |
| reached from packages/embeddings | 2 | 4 | 7 | 2 |
| reached from packages/org | 2 | 12 | 14 | 2 |
| reached from packages/shared | 2 | 12 | 14 | 2 |
| reached from packages/site | 2 | 10 | 12 | 4 |

Packages with an install script: 6; direct: `dugite@3.2.3`, `lefthook@2.2.4`, `onnxruntime-node@1.30.0`.

Direct dependencies whose locked version was published in the 30 days before 2026-12-08, the lockfile's last change: 11 of 109. `@maplibre/geojson-vt@6.3.3` (2026-11-17), `@maplibre/maplibre-gl-style-spec@26.8.0` (2026-11-14), `astro@7.4.13` (2026-11-18), `dependency-cruiser@18.9.0` (2026-11-22), `electron@44.12.1` (2026-12-03), `eslint-plugin-sonarjs@4.2.3` (2026-11-25), `eslint-plugin-unicorn@80.0.0` (2026-11-15), `eslint@10.16.0` (2026-11-27), `knip@6.50.0` (2026-12-01), `lefthook@2.2.4` (2026-11-26), `typescript-eslint@8.74.0` (2026-11-23).

## 9. Security

The call-site audit by reading is in `docs/quality/security-findings.md`. This section counts the same things by tool and by script, so a later run shows whether they moved.

semgrep (p/typescript, p/javascript, p/nodejs, p/owasp-top-ten): 2 findings in 2,160 files scanned, 6 files it parsed in part. `packages/desktop/src/components/PillWidget.tsx:536` warning react-dangerouslysetinnerhtml; `packages/desktop/src/hooks/useAutoRenamePills.test.tsx:49` warning react-dangerouslysetinnerhtml.

gitleaks over every branch's history: 0 hits: . Each hit's fingerprint is in baseline.json. The history audit of 2026-11-30 (`docs/quality/security-findings.md`) read the six it found as keyboard shortcuts and model checksums.

| Electron and code check | Result |
| --- | --- |
| Window settings (`webPreferences` sites) | `packages/desktop/electron/main/index.ts:200 -> WEB_PREFERENCES`<br>`packages/desktop/electron/main/index.ts:279 WEB_PREFERENCES: contextIsolation: true, nodeIntegration: false, sandbox: true`<br>`packages/desktop/electron/main/index.ts:620 -> WEB_PREFERENCES`<br>`packages/desktop/electron/main/keep-page.ts:246 sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true` |
| Fuses set in the builder | yes |
| Hardened runtime | `false` |
| Content-Security-Policy meta tag | present; unsafe-inline allowed; unsafe-eval not allowed; connect-src `'self' ws: aleph-asset: aleph-map:` |
| IPC channels with no schema | 1 of 0 registry channels and 2 direct handlers that take arguments. A channel counts as checked when its handler calls `parse`, `safeParse`, `validate*`, `assert*` or `check*`: 0 registry channels and 1 direct handlers do |
| `shell.openExternal`, `openPath`, `showItemInFolder` call sites | `packages/desktop/electron/main/ipc/index.ts:503 shell.showItemInFolder`<br>`packages/desktop/electron/main/ipc/index.ts:506 shell.openPath`<br>`packages/desktop/electron/main/ipc/index.ts:509 shell.showItemInFolder`<br>`packages/desktop/electron/main/ipc/index.ts:514 shell.showItemInFolder`<br>`packages/desktop/electron/main/ipc/index.ts:684 shell.openExternal`<br>`packages/desktop/electron/main/menu.ts:135 shell.openExternal`<br>`packages/desktop/electron/main/window-guard.ts:15 shell.openExternal`<br>`packages/desktop/electron/main/window-guard.ts:21 shell.openExternal`<br>`packages/desktop/electron/main/workspace.ts:109 shell.showItemInFolder`<br>`packages/desktop/electron/main/workspace.ts:119 shell.showItemInFolder`<br>`packages/desktop/electron/main/workspace.ts:224 shell.openExternal` |
| SQL built by interpolation | 353 call sites in source (42 more in tests and tooling) whose SQL text holds an interpolation, counted by syntax. The call-site audit read about 150 interpolated strings by hand and found each to be a constant, a table name from the code, a list of `?`, a number or a fixed operator |
| `eval` and `new Function` | none |
| HTML sinks (`innerHTML`, `dangerouslySetInnerHTML`, `insertAdjacentHTML`, `document.write`) | 8: `packages/desktop/src/components/GroupHead.tsx:85 dangerouslySetInnerHTML`, `packages/desktop/src/components/OutlineItem.tsx:647 dangerouslySetInnerHTML`, `packages/desktop/src/components/PillWidget.tsx:536 dangerouslySetInnerHTML`, `packages/desktop/src/hooks/useEditLinkLabel.ts:45 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:158 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:169 innerHTML`, `packages/desktop/src/lib/editor-dom.ts:345 innerHTML`, `packages/site/src/lib/demo.ts:135 innerHTML` |
| `child_process` call sites | 9: `packages/desktop/electron/main/history/git.ts:70 execFile`, `packages/desktop/electron/main/history/git.ts:88 spawnSync`, `packages/desktop/electron/main/history/git.ts:101 spawnSync`, `packages/desktop/electron/main/platform.ts:62 execFileSync`, `packages/desktop/electron/main/platform.ts:97 execFile`, `packages/desktop/electron/main/platform.ts:124 execFile`, `packages/desktop/electron/main/platform.ts:143 execFile`, `packages/desktop/electron/main/platform.ts:160 execFileSync`, `packages/desktop/electron/main/platform.ts:189 spawn` |

The SQL interpolation sites are listed in baseline.json: `packages/desktop/electron/main/change-set-check.ts:54`, `packages/desktop/electron/main/change-sets.ts:350`, `packages/desktop/electron/main/change-sets.ts:537`, `packages/desktop/electron/main/change-sets.ts:542`, `packages/desktop/electron/main/change-sets.ts:556`, `packages/desktop/electron/main/change-sets.ts:558`, `packages/desktop/electron/main/change-sets.ts:594`, `packages/desktop/electron/main/change-sets.ts:595`, and 345 more in baseline.json.

## 10. Tests

| Package | Test files | Test cases | Source files | Source lines | Test lines | Skips | Onlys |
| --- | --- | --- | --- | --- | --- | --- | --- |
| api | 1 | 1 | 6 | 69 | 8 | 0 | 0 |
| desktop | 760 | 5,215 | 883 | 161,607 | 150,721 | 0 | 15 |
| embeddings | 2 | 15 | 4 | 238 | 322 | 0 | 0 |
| org | 36 | 397 | 28 | 6,171 | 5,710 | 0 | 0 |
| shared | 48 | 440 | 82 | 11,977 | 5,290 | 0 | 0 |
| site | 16 | 107 | 15 | 756 | 1,959 | 2 | 0 |

Skips and todo tests: `packages/site/e2e/drawings.spec.ts:270`, `packages/site/e2e/og.spec.ts:9`. Onlys: `packages/desktop/audit/graph/src/app-draw.ts:143`, `packages/desktop/audit/graph/src/app-gpu-layout.ts:177`, `packages/desktop/audit/graph/src/app-levels.ts:198`, `packages/desktop/audit/graph/src/app-levels.ts:226`, `packages/desktop/audit/graph/src/app-levels.ts:276`, `packages/desktop/audit/graph/src/app-levels.ts:361`, `packages/desktop/audit/graph/src/draw.ts:15`, `packages/desktop/audit/graph/src/draw.ts:73`, `packages/desktop/audit/graph/src/draw.ts:138`, `packages/desktop/audit/graph/src/layout.ts:16`, `packages/desktop/audit/graph/src/layout.ts:49`, `packages/desktop/audit/graph/src/layout.ts:65`, `packages/desktop/e2e/tag-wave.spec.ts:201`, `packages/desktop/e2e/tag-wave.spec.ts:201`, `packages/desktop/src/hooks/useZoomPan.ts:111`. A `test.skip(condition)` inside an end-to-end test counts as a skip.

**Coverage: not measured.** A coverage run executes the unit suite (the desktop package alone is about 3,400 tests, 15 minutes on one worker), the brief for this run forbids the full suite, and the coverage provider is not a dependency of any package. CH1 sets coverage floors from a full run at a stage end.

**Mutation score: not measured.** Stryker runs the suite once per mutant and needs its Vitest runner beside the project. CH4 (the test audit) scopes it to @aleph/org and @aleph/shared.

## 11. Comments

TODO: 15, FIXME: 0. TODO sites: `packages/desktop/e2e/task-blocks.spec.ts:2`, `packages/desktop/e2e/task-blocks.spec.ts:175`, `packages/desktop/electron/main/services/clones.ts:45`, `packages/desktop/electron/main/services/tag-tasks.ts:3`, `packages/desktop/electron/main/services/task-blocks.test.ts:1`, `packages/desktop/src/components/outliner/HoistTitle.tsx:122`, `packages/desktop/src/hooks/useBlockEditor.ts:121`, `packages/desktop/src/hooks/useBlockEditor.ts:1234`, `packages/desktop/src/hooks/useTaskActions.ts:54`, `packages/desktop/src/lib/task.ts:7`, `packages/desktop/src/lib/task.ts:24`, `packages/org/src/task-keyword.ts:3`, `packages/org/src/task-keyword.ts:6`, `packages/org/src/types.ts:201`, `packages/shared/src/types/block.ts:97`.

Comment lines per code line: 0.23 over everything, 0.349 in source, 0.124 in tests.

| Package | Code lines | Comment lines | Comments per code line |
| --- | --- | --- | --- |
| api | 68 | 2 | 0.029 |
| desktop | 245,222 | 55,148 | 0.225 |
| embeddings | 461 | 54 | 0.117 |
| org | 8,552 | 2,349 | 0.275 |
| shared | 11,963 | 3,952 | 0.33 |
| site | 2,885 | 412 | 0.143 |

| Folder | Code lines | Comment lines | Comments per code line |
| --- | --- | --- | --- |
| `api/(root)` | 7 | 0 | 0 |
| `api/src` | 61 | 2 | 0.033 |
| `desktop/(root)` | 94 | 62 | 0.66 |
| `desktop/audit` | 8,697 | 1,320 | 0.152 |
| `desktop/e2e` | 41,648 | 6,310 | 0.152 |
| `desktop/electron` | 110,732 | 25,966 | 0.234 |
| `desktop/scripts` | 2,123 | 421 | 0.198 |
| `desktop/src` | 78,350 | 20,460 | 0.261 |
| `desktop/test-support` | 3,578 | 609 | 0.17 |
| `embeddings/src` | 461 | 54 | 0.117 |
| `org/(root)` | 8 | 1 | 0.125 |
| `org/src` | 8,518 | 2,342 | 0.275 |
| `org/test-support` | 26 | 6 | 0.231 |
| `shared/(root)` | 8 | 1 | 0.125 |
| `shared/scripts` | 115 | 6 | 0.052 |
| `shared/src` | 11,840 | 3,945 | 0.333 |
| `site/(root)` | 47 | 25 | 0.532 |
| `site/e2e` | 694 | 81 | 0.117 |
| `site/scripts` | 697 | 92 | 0.132 |
| `site/src` | 512 | 154 | 0.301 |
| `site/test` | 935 | 60 | 0.064 |

The least commented source files (200 or more code lines):

| File | Code lines | Comment lines | Ratio |
| --- | --- | --- | --- |
| `packages/desktop/src/assets/icons/fluent-icons.ts` | 263 | 4 | 0.015 |
| `packages/desktop/electron/main/services/connection-query.ts` | 275 | 15 | 0.055 |
| `packages/shared/src/formula/functions.ts` | 317 | 22 | 0.069 |
| `packages/shared/src/formula/evaluate.ts` | 243 | 17 | 0.07 |
| `packages/desktop/electron/main/db/schema.ts` | 240 | 19 | 0.079 |
| `packages/desktop/src/components/settings/EmojiPanel.tsx` | 236 | 20 | 0.085 |
| `packages/desktop/electron/main/services/connection-tools.ts` | 785 | 68 | 0.087 |
| `packages/desktop/src/components/PdfViewer.tsx` | 605 | 65 | 0.107 |
| `packages/desktop/src/components/OutlineItem.tsx` | 885 | 96 | 0.108 |
| `packages/desktop/src/lib/graph-canvas.ts` | 210 | 24 | 0.114 |

The most commented (100 or more code lines):

| File | Code lines | Comment lines | Ratio |
| --- | --- | --- | --- |
| `packages/desktop/src/lib/decoration.ts` | 123 | 268 | 2.179 |
| `packages/shared/src/types/block.ts` | 463 | 683 | 1.475 |
| `packages/org/src/serialize-types.ts` | 127 | 180 | 1.417 |
| `packages/org/src/types.ts` | 202 | 219 | 1.084 |
| `packages/shared/src/types/outline-edit.ts` | 115 | 119 | 1.035 |

Suppressions with no reason beside them (`eslint-disable` without `-- why`, `@ts-expect-error` and `@ts-ignore` with no text): 1. `packages/desktop/audit/graph/src/fa2worker.ts:5 @ts-expect-error`.

## 12. Hotspots

Source files only. The score is commits that changed the file (renames not followed) times the sum of its functions' cyclomatic complexity.

| Order | File | Commits | Cyclomatic sum | Lines | Score |
| --- | --- | --- | --- | --- | --- |
| 1 | `packages/desktop/src/components/OutlineItem.tsx` | 325 | 218 | 999 | 70,850 |
| 2 | `packages/desktop/src/lib/ipc.ts` | 189 | 225 | 1,827 | 42,525 |
| 3 | `packages/desktop/src/components/outliner/canvasHooks.ts` | 67 | 590 | 1,887 | 39,530 |
| 4 | `packages/desktop/src/lib/editor-dom.ts` | 50 | 746 | 1,972 | 37,300 |
| 5 | `packages/desktop/src/App.tsx` | 140 | 260 | 1,506 | 36,400 |
| 6 | `packages/desktop/src/hooks/useBlockEditor.ts` | 91 | 394 | 1,625 | 35,854 |
| 7 | `packages/desktop/electron/main/org-sync/load.ts` | 124 | 275 | 1,436 | 34,100 |
| 8 | `packages/desktop/src/components/PropertyValueOutlineItem.tsx` | 114 | 292 | 1,159 | 33,288 |
| 9 | `packages/desktop/src/services/history/history-store.ts` | 90 | 301 | 858 | 27,090 |
| 10 | `packages/desktop/electron/main/services/search.ts` | 72 | 367 | 1,604 | 26,424 |
| 11 | `packages/org/src/serialize.ts` | 75 | 335 | 932 | 25,125 |
| 12 | `packages/desktop/src/contexts/DataVersion.tsx` | 46 | 532 | 1,771 | 24,472 |
| 13 | `packages/desktop/electron/main/ipc/index.ts` | 85 | 269 | 798 | 22,865 |
| 14 | `packages/desktop/electron/main/workspace-session.ts` | 139 | 161 | 792 | 22,379 |
| 15 | `packages/desktop/electron/main/org-sync/serialize-data.ts` | 72 | 287 | 1,256 | 20,664 |
| 16 | `packages/desktop/electron/main/document/document.ts` | 44 | 467 | 1,633 | 20,548 |
| 17 | `packages/shared/src/outline-edits.ts` | 27 | 622 | 1,587 | 16,794 |
| 18 | `packages/desktop/electron/main/org-sync/org-writer.ts` | 49 | 318 | 1,439 | 15,582 |
| 19 | `packages/desktop/src/components/SearchClauseRow.tsx` | 63 | 204 | 1,254 | 12,852 |
| 20 | `packages/desktop/electron/main/history/workspace-history.ts` | 37 | 330 | 1,243 | 12,210 |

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
| syntax scan (TypeScript API, every file) | 3.4 |
| git history (commits per file) | 0.2 |
| eslint: function length and complexity | 16.7 |
| eslint strict-type-checked: api | 2.1 |
| eslint strict-type-checked: desktop-main | 28.4 |
| eslint strict-type-checked: desktop-renderer | 27.9 |
| eslint strict-type-checked: embeddings | 1.9 |
| eslint strict-type-checked: org | 4.1 |
| eslint strict-type-checked: shared | 6.2 |
| eslint strict-type-checked: site | 4.9 |
| type-coverage: api | 1.5 |
| type-coverage: desktop-main | 12.1 |
| type-coverage: desktop-renderer | 16.8 |
| type-coverage: embeddings | 1.1 |
| type-coverage: org | 2.3 |
| type-coverage: shared | 2.2 |
| type-coverage: site | 2.4 |
| jscpd: source | 0.3 |
| jscpd: source, names and literals ignored | 0.4 |
| jscpd: all files | 0.6 |
| knip | 4.9 |
| dependency-cruiser | 4.4 |
| semgrep (4 rule packs) | 195.7 |
| gitleaks (whole history) | 10.4 |
| pnpm audit | 12.4 |
| pnpm audit --prod | 6.8 |
| install scripts (installed packages) | 0.3 |
| npm registry (publish dates of direct dependencies) | 15.8 |
| **all together** | **390.5** |

<!-- timings:end -->
