# Security findings

CH0's security audit (`docs/plans/code-health.md`, CH0 step 1). Each finding
has a severity and, where it needs work, a backlog item. A finding of data
loss or code execution in what ships is filed critical.

## Done so far (2026-11-30)

### Secrets in the git history

gitleaks 8.30.1 (`gitleaks git . --redact`), every branch, 2,393 commits, 1.6 s.
Six hits, all false positives, none a secret:

| Commit | File | What it matched |
|---|---|---|
| 0d49ff7b | `packages/desktop/src/App.tsx:100` | a keyboard shortcut, `keys: 'Ctrl+Shift+Tab'` |
| 0d49ff7b | `packages/desktop/src/lib/action-catalog.ts:69` | a keyboard shortcut |
| a5467955 | `packages/desktop/src/lib/action-catalog.ts:20`, `:21` | keyboard shortcuts, `Mod+Shift+ArrowUp` and `…Down` |
| abb2de56 | `packages/desktop/scripts/fetch-model.mjs:26`, `:27` | SHA-256 checksums of the search model's tokenizer files |

The rule that matched them (`generic-api-key`) reads any `key`-named string
of high entropy. CH1's gitleaks gate allows these by fingerprint
(`.gitleaksignore`), so a new hit stands out.

### Known vulnerabilities in dependencies

`pnpm audit`, 1,122 dependencies. Of 88 advisories, 13 are in production
dependencies, and none of those is in the desktop app:

| Where | Critical | High | Moderate | Low | Ships to users today |
|---|---|---|---|---|---|
| `packages/desktop` (what the app bundles) | 0 | 0 | 0 | 0 | yes |
| `packages/api` (the published graph's server) | 1 | 4 | 5 | 1 | no: not deployed until phase 3 |
| `packages/site` (the website's build) | 0 | 1 | 0 | 1 | no: build time only |
| development tools (ESLint 9, Vitest 3, electron-builder, Babel, Turbo) | 2 | 31 | 34 | 8 | no |

- **`packages/api`**, the critical: `proxy-addr` 2.0.7 under Express 4.22.1,
  IP spoofing through an IPv4-mapped IPv6 trust subnet. The highs:
  `path-to-regexp` 0.1.12 and `body-parser` 1.20.4 under Express, `ws` 8.19.0
  under `@supabase/supabase-js`, `zod` 3.25.76. Severity for Aleph: none
  today, since the server runs nowhere; it must be clear before the server is
  deployed. Backlog: the item filed 2026-11-30 under Tests & tooling, phase 3.
- **Development tools**, the two criticals: `tinypool` 1.1.1 under Vitest
  3.2.7, prototype pollution in a worker's options leading to code execution;
  exploitable only by code that already runs in the test process. Most of the
  rest clear with ESLint 10 (CH1's first step) and Vitest 4.1.11 or later.
  CH1's step 8 (`pnpm audit` and osv-scanner as a gate) starts from these
  counts; noted under its item.
- The desktop app's own runtime, Electron, is checked by the Electron part
  below.

## Still to audit (CH0 step 1, the opus run)

The Electron settings and fuses; every IPC handler and whether its payload is
validated; the preload bridge's channel allow-list; every
`shell.openExternal`; every path joined from a file's content; every SQL
string built by interpolation; every place org or web text reaches the DOM as
HTML; `.env.example` and the fixtures.
