# A1 org spec — test-inventory

> Generated 2026-09-11 from `src-tauri/src/org/mod.rs`. Reference for the
> TypeScript port in `packages/org`. **Area**: org/mod.rs test inventory — all 48 `#[cf

## Overview

`packages/desktop/src-tauri/src/org/mod.rs` (3234 lines) is the whole org-file layer: `parse()` (org text → `Vec<OrgBlock>`), `load_into_sqlite()` (blocks → SQLite tables), `serialize()`/`write_block_mem()` (SQLite → org text), plus pure helpers (`format_org_timestamp`, `parse_created_value`, `slugify_property_name`, `build_property_slug_index`, `property_drawer_key`, `resolve_drawer_key`, `walk_link`, `flatten_org_label`, `parse_org_link`, `parse_sole_placement_heading`, `extract_inline_links`, `parse_property_values`, `index_to_key`, `parse_heading_tags`). There are exactly 48 tests across 8 `#[cfg(test)] mod` blocks. THIRTY are pure-function tests with zero SQLite involvement — `timestamp_tests` (5), `drawer_key_tests` (4), `slugify_tests` (5), `parse_org_link_tests` (6), `flatten_org_label_tests` (5), `index_to_key_tests` (2), `parser_format_tests` (3, they call `parse()` only and inspect the returned `OrgBlock` structs) — and these port directly to `packages/org`. The remaining EIGHTEEN live in `mod roundtrip_tests` (lines 2445–3234); every one of them calls `fresh_db()` which does `tempfile::tempdir()` + `crate::db::init_db(dir.path())`, i.e. a real on-disk SQLite built by the actual migrations pipeline, then drives `load_into_sqlite(&conn, …)` and `serialize(&conn)`. Those must live wherever a real DB and the `crate::commands::blocks::sync_tag_template` dependency exist (main-process package), not in a pure `packages/org`. A CRITICAL lexical fact for porting: every multi-line fixture is a Rust string literal using trailing `\` line-continuations, which swallow the newline AND all following leading whitespace — so the visually-indented fixture lines in the Rust source have NO indentation in the actual string. Every fixture below is given already de-escaped, exactly as the bytes the function sees.

## Rules

### R1. [TIMESTAMPS · pure] round_trip_org_timestamp — format_org_timestamp then parse_created_value is lossless for an org inactive timestamp

**Rust**: `mod timestamp_tests, fn round_trip_org_timestamp, lines 1604-1611`

INPUT (verbatim): `let ms = 1748736000000_i64;` then `let formatted = format_org_timestamp(ms);`.
EXPECTED (verbatim): `assert_eq!(formatted, "[2025-06-01 Sun 00:00]");` and `assert_eq!(parse_created_value(&formatted), Some(ms));` i.e. Some(1748736000000).
FUNCTIONS: format_org_timestamp (line ~1420), parse_created_value (line ~1432).
SQLITE: no — pure.
Format string used by the impl: `dt.format("[%Y-%m-%d %a %H:%M]")` over a `DateTime<Utc>` built from `Utc.timestamp_millis_opt(epoch_ms).single()`, falling back to epoch 0 when out of range.

**Why it matters**: Every `:CREATED:` drawer line in the org file is produced by this. A wrong day-of-week abbreviation or a local-timezone slip rewrites `:CREATED:` on every block on every save, producing a file-wide diff and destroying idempotence.

### R2. [TIMESTAMPS · pure] parses_legacy_epoch_ms — a bare epoch-ms string, with or without surrounding whitespace, parses to that integer

**Rust**: `mod timestamp_tests, fn parses_legacy_epoch_ms, lines 1613-1617`

INPUT + EXPECTED (verbatim, two assertions):
`assert_eq!(parse_created_value("1748736000000"), Some(1748736000000));`
`assert_eq!(parse_created_value("  1748736000000 "), Some(1748736000000));`
(note the second input literally has two leading spaces and one trailing space).
FUNCTION: parse_created_value. Path taken: not bracket-wrapped, RFC3339 fails, falls through to `s.parse::<i64>().ok()` after `raw.trim()`.
SQLITE: no — pure.

**Why it matters**: Files written by the v3 writer store `:CREATED: 1748736000000`. Losing this branch resets every legacy block's created_at to `now`, which reorders property definitions (they are ordered by `b.created_at ASC` in the serializer) and rewrites the whole Properties section.

### R3. [TIMESTAMPS · pure] parses_iso_8601 — an RFC3339/ISO-8601 Z-suffixed string parses to epoch ms

**Rust**: `mod timestamp_tests, fn parses_iso_8601, lines 1619-1623`

INPUT (verbatim): `parse_created_value("2025-06-01T00:00:00Z")`.
EXPECTED (verbatim): `Some(1748736000000)`.
FUNCTION: parse_created_value, second branch `DateTime::parse_from_rfc3339(s)` then `.with_timezone(&Utc).timestamp_millis()`.
SQLITE: no — pure.

**Why it matters**: Defensive branch for files hand-edited or written by an intermediate build. Dropping it makes those blocks look brand-new on load.

### R4. [TIMESTAMPS · pure] parses_org_timestamp_without_time — a date-only org timestamp falls to midnight UTC

**Rust**: `mod timestamp_tests, fn parses_org_timestamp_without_time, lines 1625-1630`

INPUT (verbatim): `parse_created_value("[2025-06-01 Sun]")`.
EXPECTED (verbatim): `Some(1748736000000)`.
FUNCTION: parse_created_value, bracket branch, `[date, _dow]` arm → `NaiveDate::parse_from_str(date, "%Y-%m-%d")` then `.and_hms_opt(0,0,0).and_utc().timestamp_millis()`.
SQLITE: no — pure.
Note the impl splits the stripped inner text on whitespace and matches only the 3-token `[date, dow, time]` and 2-token `[date, dow]` shapes; any other arity falls through.

**Why it matters**: Emacs/org-mode itself writes date-only inactive timestamps. Failing them sends created_at to `now` and shuffles ordering.

### R5. [TIMESTAMPS · pure] rejects_garbage — non-date text and an empty bracket pair both return None

**Rust**: `mod timestamp_tests, fn rejects_garbage, lines 1632-1636`

INPUT + EXPECTED (verbatim, two assertions):
`assert_eq!(parse_created_value("not a date"), None);`
`assert_eq!(parse_created_value("[]"), None);`
FUNCTION: parse_created_value. For `"[]"`: strip_prefix('[')+strip_suffix(']') yields "", split_whitespace yields an empty slice which matches no arm; RFC3339 fails; `"[]".parse::<i64>()` fails → None.
SQLITE: no — pure.

**Why it matters**: A garbage value must yield None so the caller substitutes `now` rather than an absurd epoch (e.g. parsing partially and landing on 1970 or year 20250).

### R6. [DRAWER KEYS · pure] unique_name_writes_plain_slug — a non-colliding property name serializes as its bare slug

**Rust**: `mod drawer_key_tests, fn unique_name_writes_plain_slug, lines 1648-1654; helper `def` at 1644-1646`

HELPER (verbatim): `fn def(id: &str, name: &str) -> (String, String, String, i64, i64) { (id.to_string(), name.to_string(), "text".to_string(), 1, 0) }` — the 5-tuple is (id, name, type, multi, created_at).
INPUT (verbatim):
```
let defs = vec![def("aaaaaaaa-...", "Role")];
let idx = build_property_slug_index(&defs);
let key = property_drawer_key("aaaaaaaa-...", "Role", &idx);
```
Note the id string is literally `aaaaaaaa-...` (three real dot characters), not a UUID.
EXPECTED (verbatim): `assert_eq!(key, "role");`
FUNCTIONS: build_property_slug_index (line ~1759), property_drawer_key (line ~1775).
SQLITE: no — pure.

**Why it matters**: This is the human-readable drawer key the whole v4 format rests on. Regressing to `prop@uuid` makes the org file unreadable and breaks the CLAUDE.md format contract.

### R7. [DRAWER KEYS · pure] colliding_names_get_shortid_suffix — two defs slugging to the same string each get `slug@<first 8 chars of id>`

**Rust**: `mod drawer_key_tests, fn colliding_names_get_shortid_suffix, lines 1656-1667`

INPUT (verbatim):
```
let defs = vec![
    def("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "role"),
    def("11111111-2222-3333-4444-555555555555", "Role"),
];
let idx = build_property_slug_index(&defs);
let k1 = property_drawer_key("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "role", &idx);
let k2 = property_drawer_key("11111111-2222-3333-4444-555555555555", "Role", &idx);
```
EXPECTED (verbatim):
`assert_eq!(k1, "role@aaaaaaaa");`
`assert_eq!(k2, "role@11111111");`
MECHANISM: `build_property_slug_index` maps slug → Vec<id>; `property_drawer_key` sees `ids.len() > 1` and emits `format!("{}@{}", slug, &prop_def_id[..8.min(len)])`.
SQLITE: no — pure.

**Why it matters**: Without disambiguation two different properties write the same `:role:` key and the loader silently merges/loses one user's values.

### R8. [DRAWER KEYS · pure] unmappable_name_falls_back_to_legacy_form — a name that slugs to nothing emits `prop@<FULL id>`

**Rust**: `mod drawer_key_tests, fn unmappable_name_falls_back_to_legacy_form, lines 1669-1675`

INPUT (verbatim):
```
let defs = vec![def("aaaaaaaa-...", "日付")];
let idx = build_property_slug_index(&defs);
let key = property_drawer_key("aaaaaaaa-...", "日付", &idx);
```
EXPECTED (verbatim): `assert_eq!(key, "prop@aaaaaaaa-...");`
CRITICAL: the fallback uses the FULL id (`format!("prop@{}", prop_def_id)`), not the 8-char prefix used by the collision form.
SQLITE: no — pure.

**Why it matters**: CJK/emoji/symbol-only property names must still round-trip. Emitting an empty or truncated key drops the property entirely on reload.

### R9. [DRAWER KEYS · pure] resolve_handles_all_three_forms — the reader accepts plain slug (only when unique), `slug@prefix`, and legacy `prop@uuid`; rejects ambiguous and unknown

**Rust**: `mod drawer_key_tests, fn resolve_handles_all_three_forms, lines 1677-1712`

INPUT SETUP (verbatim):
```
let defs = vec![
    def("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "role"),
    def("11111111-2222-3333-4444-555555555555", "Role"),
    def("99999999-0000-0000-0000-000000000000", "country"),
];
let idx = build_property_slug_index(&defs);
let ids: HashSet<String> = defs.iter().map(|d| d.0.clone()).collect();
```
EXPECTED (verbatim, six assertions in order):
```
assert_eq!(resolve_drawer_key("country", &ids, &idx).as_deref(), Some("99999999-0000-0000-0000-000000000000"));
assert_eq!(resolve_drawer_key("role", &ids, &idx), None);
assert_eq!(resolve_drawer_key("role@aaaaaaaa", &ids, &idx).as_deref(), Some("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"));
assert_eq!(resolve_drawer_key("prop@99999999-0000-0000-0000-000000000000", &ids, &idx).as_deref(), Some("99999999-0000-0000-0000-000000000000"));
assert_eq!(resolve_drawer_key("nonexistent", &ids, &idx), None);
assert_eq!(resolve_drawer_key("prop@deadbeef-...", &ids, &idx), None);
```
RESOLUTION ORDER in the impl (line ~1801): (1) `strip_prefix("prop@")` — if the remainder is in `prop_def_ids` return it, otherwise return None IMMEDIATELY (no fall-through); (2) `rsplit_once('@')` — look up `slug` in slug_to_ids, return the first id that `starts_with(id_prefix)`, else return None immediately; (3) plain key lookup in slug_to_ids, accepted ONLY if exactly one id.
SQLITE: no — pure.

**Why it matters**: This is the read side of the format contract. Accepting an ambiguous plain slug attributes a value to the wrong property definition; failing a valid form drops the value to 'adhoc' and detaches it from its tag schema.

### R10. [SLUGIFY · pure] simple_lowercase_names_pass_through — already-clean names are unchanged

**Rust**: `mod slugify_tests, fn simple_lowercase_names_pass_through, lines 1718-1722`

INPUT + EXPECTED (verbatim):
`assert_eq!(slugify_property_name("role").as_deref(), Some("role"));`
`assert_eq!(slugify_property_name("org").as_deref(), Some("org"));`
FUNCTION: slugify_property_name (line ~1575).
SQLITE: no — pure.

**Why it matters**: The common case; any mangling here renames every drawer key in the file.

### R11. [SLUGIFY · pure] spaces_become_underscores — whitespace runs collapse to a single underscore and the result lowercases

**Rust**: `mod slugify_tests, fn spaces_become_underscores, lines 1724-1730`

INPUT + EXPECTED (verbatim):
`assert_eq!(slugify_property_name("Date of Birth").as_deref(), Some("date_of_birth"));`
SQLITE: no — pure.

**Why it matters**: Org drawer keys cannot contain spaces; a space would terminate the key and corrupt the drawer line.

### R12. [SLUGIFY · pure] punctuation_collapses — ASCII punctuation behaves as a separator, and trailing separators are trimmed

**Rust**: `mod slugify_tests, fn punctuation_collapses, lines 1732-1742`

INPUT + EXPECTED (verbatim, two assertions):
`assert_eq!(slugify_property_name("Phone #").as_deref(), Some("phone"));`
`assert_eq!(slugify_property_name("foo / bar").as_deref(), Some("foo_bar"));`
MECHANISM (impl, lines 1575-1598): iterate `name.trim().chars()`, lowercase each via `to_ascii_lowercase`. If `is_ascii_alphanumeric() || c == '-'` push it and clear `prev_underscore`. Else if `c == '_' || c.is_whitespace() || c.is_ascii_punctuation() || !c.is_ascii()` push `'_'` ONLY when `!prev_underscore && !out.is_empty()` (so leading separators are dropped entirely and runs collapse). Finally `while out.ends_with('_') { out.pop(); }`. Empty → None.
"Phone #" → trim → "Phone #" → p,h,o,n,e then space→'_' then '#' suppressed (prev_underscore) → "phone_" → trailing pop → "phone".
"foo / bar" → "foo" + space→'_' + '/' suppressed + space suppressed + "bar" → "foo_bar".
SQLITE: no — pure.

**Why it matters**: Getting the run-collapsing or the trailing trim wrong changes the key ("phone_" vs "phone"), so the next load can't resolve it and the property silently becomes ad-hoc.

### R13. [SLUGIFY · pure] empty_or_unmappable_returns_none — empty, whitespace-only, and fully non-ASCII names return None

**Rust**: `mod slugify_tests, fn empty_or_unmappable_returns_none, lines 1744-1749`

INPUT + EXPECTED (verbatim, three assertions):
`assert_eq!(slugify_property_name(""), None);`
`assert_eq!(slugify_property_name("   "), None);`
`assert_eq!(slugify_property_name("日付"), None);`
For "日付": both chars are non-ASCII so they take the separator branch, but `out.is_empty()` is true at each step so nothing is pushed → out is empty → None.
SQLITE: no — pure.

**Why it matters**: None is the signal that triggers the `prop@<uuid>` legacy fallback in property_drawer_key. Returning Some("") would emit `::` and destroy the drawer.

### R14. [SLUGIFY · pure] hyphens_preserved — '-' is a legal slug character and survives

**Rust**: `mod slugify_tests, fn hyphens_preserved, lines 1751-1757`

INPUT + EXPECTED (verbatim):
`assert_eq!(slugify_property_name("end-date").as_deref(), Some("end-date"));`
Note the asymmetry: '-' is kept as-is while '_' is treated as a separator (which still yields '_' in the output, so `_` is effectively idempotent).
SQLITE: no — pure.

**Why it matters**: If '-' were collapsed to '_', `end-date` and `end_date` would become the same slug and collide, forcing spurious `@shortid` suffixes into the file.

### R15. [LINK WALKING · pure] pure_link_is_accepted — a string that is exactly one `[[id:UUID][label]]` parses into (uuid, label), including non-ASCII labels

**Rust**: `mod parse_org_link_tests, fn pure_link_is_accepted, lines 1979-1984`

INPUT (verbatim): `parse_org_link("[[id:abc-123][Tomás Ribeiro]]").unwrap()`.
EXPECTED (verbatim): `assert_eq!(r.0, "abc-123");` and `assert_eq!(r.1, "Tomás Ribeiro");`
FUNCTIONS: parse_org_link (line ~1899), which delegates to walk_link (line ~1838) and flatten_org_label (line ~1873).
SQLITE: no — pure.

**Why it matters**: This is the clone-link / tag-schema-binding detector. Failing it turns a placement heading into a junk content block named `[[id:…][…]]`.

### R16. [LINK WALKING · pure] surrounding_whitespace_is_trimmed — leading/trailing whitespace around the link is ignored

**Rust**: `mod parse_org_link_tests, fn surrounding_whitespace_is_trimmed, lines 1986-1990`

INPUT (verbatim): `parse_org_link("  [[id:abc-123][L]]  ").unwrap()` — exactly two leading and two trailing spaces.
EXPECTED (verbatim): `assert_eq!(r.0, "abc-123");` (only the uuid is asserted).
MECHANISM: `let s = s.trim();` is the first statement in parse_org_link.
SQLITE: no — pure.

**Why it matters**: Org headings routinely carry trailing whitespace; without the trim, a clone link becomes a content block.

### R17. [LINK WALKING · pure] trailing_prose_is_rejected — a link followed by any non-whitespace text is NOT a sole link

**Rust**: `mod parse_org_link_tests, fn trailing_prose_is_rejected, lines 1992-1999`

INPUT + EXPECTED (verbatim): `assert!(parse_org_link("[[id:abc-123][Name]] sent me a recording").is_none());`
Comment in source records the regression: a heading `***** [[id:UUID][Name]] sent me a recording` must NOT be treated as a clone-link placement of UUID.
MECHANISM: after walk_link returns label_end, `let trail = label_end + 2; if !s[trail..].trim().is_empty() { return None; }`.
SQLITE: no — pure.

**Why it matters**: Treating this as a clone destroys real user content: the block's prose is discarded and a duplicate placement of the linked block appears in its place.

### R18. [LINK WALKING · pure] missing_outer_close_is_rejected — an unbalanced link (one closing bracket) returns None

**Rust**: `mod parse_org_link_tests, fn missing_outer_close_is_rejected, lines 2001-2005`

INPUT + EXPECTED (verbatim): `assert!(parse_org_link("[[id:abc-123][Name]").is_none());`
MECHANISM: walk_link scans for a `]]` pair at depth 1; only a single `]` exists so the loop exits with None.
SQLITE: no — pure.

**Why it matters**: Malformed links must degrade to plain content rather than silently producing a placement with a truncated label.

### R19. [LINK WALKING · pure] non_link_returns_none — plain text and the empty string return None

**Rust**: `mod parse_org_link_tests, fn non_link_returns_none, lines 2007-2011`

INPUT + EXPECTED (verbatim, two assertions):
`assert!(parse_org_link("plain heading").is_none());`
`assert!(parse_org_link("").is_none());`
MECHANISM: walk_link's first check `if !bytes[start..].starts_with(b"[[id:") { return None; }` — note that for the empty string `bytes[0..]` is a valid empty slice, so this must not panic on index 0.
SQLITE: no — pure.

**Why it matters**: The empty-string case is a genuine panic risk in a naive port (indexing bytes[0] on an empty slice).

### R20. [LINK WALKING · pure] nested_label_is_flattened — a link whose label itself contains a link parses, with the label recursively flattened

**Rust**: `mod parse_org_link_tests, fn nested_label_is_flattened, lines 2013-2023`

INPUT (verbatim): `parse_org_link("[[id:outer-1][1:1 with [[id:inner-2][Bruno Dutra]]]]").expect("nested label should parse as a clone-link")`.
EXPECTED (verbatim): `assert_eq!(r.0, "outer-1");` and `assert_eq!(r.1, "1:1 with Bruno Dutra");`
MECHANISM: walk_link keeps a `depth` counter, incrementing on every further `[[id:` (advancing j by 5) and decrementing on `]]`, so it matches the OUTERMOST `]]`. parse_org_link then runs flatten_org_label over the raw label.
Note the literal ends in FOUR `]` characters: `]]` closes the inner link and `]]` closes the outer.
SQLITE: no — pure.

**Why it matters**: Without depth tracking the parser stops at the inner `]]`, sees trailing `]]` as prose, rejects the link, and pollutes the DB with a junk block named after the raw link text.

### R21. [FLATTEN · pure] plain_text_is_unchanged — text with no links passes through byte-for-byte

**Rust**: `mod flatten_org_label_tests, fn plain_text_is_unchanged, lines 2030-2033`

INPUT + EXPECTED (verbatim): `assert_eq!(flatten_org_label("hello world"), "hello world");`
FUNCTION: flatten_org_label (line ~1873), a pub(crate) fn using an inner recursive `walk(bytes, out)`.
SQLITE: no — pure.

**Why it matters**: Flatten runs over every clone-link label at serialize time; corrupting plain text would corrupt every heading.

### R22. [FLATTEN · pure] single_link_collapses_to_label — one link becomes just its label

**Rust**: `mod flatten_org_label_tests, fn single_link_collapses_to_label, lines 2035-2038`

INPUT + EXPECTED (verbatim): `assert_eq!(flatten_org_label("[[id:abc][Bruno]]"), "Bruno");`
SQLITE: no — pure.

**Why it matters**: The serializer writes `*** [[id:UUID][<flattened label>]]` for clone placements; an unflattened label would nest links inside links and the file would grow on every save.

### R23. [FLATTEN · pure] nested_links_recurse — links inside labels are flattened recursively

**Rust**: `mod flatten_org_label_tests, fn nested_links_recurse, lines 2040-2044`

INPUT (verbatim): `let s = "[[id:outer][1:1 with [[id:inner][Bruno]]]]";`
EXPECTED (verbatim): `assert_eq!(flatten_org_label(s), "1:1 with Bruno");`
SQLITE: no — pure.

**Why it matters**: This is the exact shape that caused unbounded org-file growth: each save wrapped the previous label in another link layer.

### R24. [FLATTEN · pure] surrounding_text_is_preserved — text before and after a link is kept verbatim

**Rust**: `mod flatten_org_label_tests, fn surrounding_text_is_preserved, lines 2046-2050`

INPUT (verbatim): `let s = "before [[id:abc][mid]] after";`
EXPECTED (verbatim): `assert_eq!(flatten_org_label(s), "before mid after");`
MECHANISM: the walker tracks `text_start`, flushes `bytes[text_start..i]` before recursing into the label, resumes at `label_end + 2`, and flushes the tail if `text_start < bytes.len()`.
SQLITE: no — pure.

**Why it matters**: Dropping surrounding prose would silently truncate block content that merely mentions another block.

### R25. [FLATTEN · pure] unbalanced_input_is_returned_verbatim — a malformed link yields the original string unchanged

**Rust**: `mod flatten_org_label_tests, fn unbalanced_input_is_returned_verbatim, lines 2052-2058`

INPUT (verbatim): `let s = "[[id:abc][unclosed";`
EXPECTED (verbatim): `assert_eq!(flatten_org_label(s), s);` i.e. the exact string `[[id:abc][unclosed`.
MECHANISM: walk_link returns None so the `i += 1` branch runs to the end, text_start stays 0, and the whole input is flushed.
Source comment: "We never want to silently corrupt content if the parse fails — emit the original characters so the user can spot the issue."
SQLITE: no — pure.

**Why it matters**: Explicit no-data-loss guarantee. A port that returns "" or a partial slice silently deletes user text.

### R26. [INDEX_TO_KEY · pure] boundaries — the fractional-indexing key format at every prefix rollover

**Rust**: `mod index_to_key_tests, fn boundaries, lines 2142-2152`

INPUT + EXPECTED (verbatim, eight assertions in order):
```
assert_eq!(index_to_key(0), "a0");
assert_eq!(index_to_key(9), "a9");
assert_eq!(index_to_key(10), "b00");
assert_eq!(index_to_key(15), "b05");
assert_eq!(index_to_key(109), "b99");
assert_eq!(index_to_key(110), "c000");
assert_eq!(index_to_key(1109), "c999");
assert_eq!(index_to_key(1110), "d0000");
```
ALGORITHM (pub fn index_to_key, line ~2113): `remaining = n; prefix_idx = 0; loop { digit_count = prefix_idx + 1; slot_count = 10^digit_count; if remaining < slot_count { return format!("{}{:0width$}", (b'a' + prefix_idx) as char, remaining, width = digit_count) } remaining -= slot_count; prefix_idx += 1; assert!(prefix_idx <= 25) }`.
So 'a' covers indices 0..9 (10 slots, 1 digit), 'b' covers 10..109 (100 slots, 2 digits, printed as remaining-10 zero-padded), 'c' covers 110..1109 (1000 slots, 3 digits), 'd' starts at 1110 (4 digits).
SQLITE: no — pure.

**Why it matters**: These keys are the `placements.position` values and must match the JS `fractional-indexing` npm package's digit set "0123456789". The old `b0`..`b9` shape was rejected by the JS library and `generateKeyBetween` failed, making reordering impossible.

### R27. [INDEX_TO_KEY · pure] strictly_sorted — keys are strictly lexicographically increasing for n in 0..1500

**Rust**: `mod index_to_key_tests, fn strictly_sorted, lines 2154-2162`

INPUT + EXPECTED (verbatim):
```
let mut prev = index_to_key(0);
for n in 1..1500 {
    let k = index_to_key(n);
    assert!(prev < k, "expected {} < {} at n={}", prev, k, n);
    prev = k;
}
```
Range is exclusive of 1500, so n runs 1..=1499 — this crosses the a→b, b→c and c→d boundaries.
Comparison is plain string ordering.
SQLITE: no — pure.

**Why it matters**: Sibling order in the outline is `ORDER BY position ASC` as a STRING. Any n where the key sorts backwards reorders the user's outline on the next load.

### R28. [PARSER FORMAT · pure] parses_v4_named_keys_and_org_timestamp — v4 file: heading tags, named drawer keys in document order, org-timestamp CREATED

**Rust**: `mod parser_format_tests, fn parses_v4_named_keys_and_org_timestamp, lines 2373-2402`

INPUT FIXTURE (verbatim, after Rust `\` continuations are resolved — NO leading indentation on any line, trailing newline present):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: [2025-06-01 Sun 12:00]
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:CREATED: [2025-06-01 Sun 12:00]
:END:
*** Marta Chen  :person:
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000100000001
:CREATED: [2025-06-01 Sun 12:00]
:role: [[id:9a000000-0000-4000-a000-100000000101][Software Engineer]]
:company: [[id:c2000000-0000-4000-a000-000000000001][Acme Corp]]
:END:
```
Note: `*** Marta Chen  :person:` has EXACTLY TWO spaces before `:person:`.
EXPECTED (verbatim):
```
let marta = blocks.iter().find(|b| b.content == "Marta Chen").expect("Marta parsed");
assert_eq!(marta.tags, vec!["person".to_string()]);
let keys: Vec<&str> = marta.properties.iter().map(|(k, _)| k.as_str()).collect();
assert_eq!(keys, vec!["role", "company"]);
assert_eq!(marta.created_at, Some(1748779200000));
```
1748779200000 = 2025-06-01T12:00:00Z.
FUNCTIONS: parse (line ~2228), parse_heading_tags (line ~2165), parse_created_value.
SQLITE: no — calls parse() only.

**Why it matters**: Establishes that `content` has the tag suffix stripped, that drawer keys are captured VERBATIM and IN ORDER (resolution to property defs happens later), and that the org timestamp lands on UTC midday not local midday.

### R29. [PARSER FORMAT · pure] parses_legacy_v3_format — epoch-ms CREATED and legacy `prop@uuid` drawer keys parse unchanged

**Rust**: `mod parser_format_tests, fn parses_legacy_v3_format, lines 2404-2422`

INPUT FIXTURE (verbatim, de-escaped):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: 1748736000000
:END:
*** Old block
:PROPERTIES:
:ID: deadbeef-dead-beef-dead-beefdeadbeef
:CREATED: 1748736000000
:prop@aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee: [[id:9a000000-0000-4000-a000-100000000101][Old Value]]
:END:
```
Note the level jump: `* Root` (1) directly to `*** Old block` (3), with no level-2 heading.
EXPECTED (verbatim):
```
let old = blocks.iter().find(|b| b.content == "Old block").expect("legacy block parsed");
assert_eq!(old.created_at, Some(1748736000000));
let keys: Vec<&str> = old.properties.iter().map(|(k, _)| k.as_str()).collect();
assert_eq!(keys, vec!["prop@aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"]);
```
FUNCTION: parse.
SQLITE: no.

**Why it matters**: Proves the drawer-key scanner splits on the FIRST ':' after the leading ':' — a key containing '@' and hyphens must survive intact, otherwise every legacy property value is orphaned.

### R30. [PARSER FORMAT · pure] ignores_reserved_keys_in_user_properties — RESERVED_KEYS never appear in `OrgBlock.properties`

**Rust**: `mod parser_format_tests, fn ignores_reserved_keys_in_user_properties, lines 2424-2440`

INPUT FIXTURE (verbatim, de-escaped):
```
* X
:PROPERTIES:
:ID: aaa
:CREATED: 1
:TYPE: text
:MULTI: true
:role: bar
:END:
```
EXPECTED (verbatim):
```
let keys: Vec<&str> = blocks[0].properties.iter().map(|(k, _)| k.as_str()).collect();
assert_eq!(keys, vec!["role"]);
```
RESERVED_KEYS const (line ~75, verbatim): `&["ID", "CREATED", "SCHEMA_KEYS", "SCHEMA", "TYPE", "MULTI", "KIND", "QUERY", "TEMPLATE_TAG", "TEMPLATE_SOURCE"]`.
In the impl these are each matched by an explicit `strip_prefix` arm BEFORE the generic `t.starts_with(':')` arm, and the generic arm additionally re-checks `!RESERVED_KEYS.contains(&key)`.
SQLITE: no.

**Why it matters**: If `:TYPE:` or `:MULTI:` leaked into user properties, every property-definition block would gain bogus ad-hoc properties named TYPE/MULTI, and the serializer would write them back, growing the file every save.

### R31. [ROUND-TRIP · SQLITE] plain_block_gets_no_property_drawer — a block with no links/tags/props/kind gets NO `:PROPERTIES:` drawer

**Rust**: `mod roundtrip_tests, fn plain_block_gets_no_property_drawer, lines 2478-2493`

SETUP: `let (conn, _dir) = fresh_db();` where `fn fresh_db() -> (Connection, TempDir) { let dir = tempfile::tempdir().expect("tempdir"); let conn = db::init_db(dir.path()).expect("init_db"); (conn, dir) }` (lines 2450-2454).
HEADER const (lines 2456-2463, verbatim de-escaped, note NO :CREATED: lines):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
```
INPUT FIXTURE (verbatim): `format!("{HEADER}*** A plain block\n")` → HEADER above followed by the single line `*** A plain block` and a newline.
EXPECTED (verbatim):
```
assert!(output.contains("*** A plain block"), ...);
let lib = library_section(&output);
let after = lib.split("*** A plain block\n").nth(1).expect("post-heading slice");
let next_line = after.lines().next().unwrap_or("");
assert!(!next_line.contains(":PROPERTIES:"), ...);
```
HELPER `library_section` (lines 2465-2476, verbatim): finds `"** Library"`, takes the slice from there, then `match after[1..].find("\n* ") { Some(rel) => &after[..rel + 1], None => after }`.
FUNCTIONS: load_into_sqlite, serialize/write_block_mem.
SQLITE: YES — real init_db in a tempdir.

**Why it matters**: This is CLAUDE.md serialization rule #1/#2. Handing every block an :ID: makes the org file unreadable and defeats the lazy-ID design.

### R32. [ROUND-TRIP · SQLITE] tagged_block_keeps_id_and_tag — a tagged block retains its :ID: drawer and its `:tag:` suffix

**Rust**: `mod roundtrip_tests, fn tagged_block_keeps_id_and_tag, lines 2495-2510`

INPUT FIXTURE (verbatim, de-escaped; id = `b1000000-0000-4000-a000-000100000001`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
*** Marta Chen  :person:
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000100000001
:CREATED: [2025-06-01 Sun 12:00]
:END:
```
EXPECTED (verbatim):
```
assert!(output.contains(&format!(":ID: {id}")), "tagged block lost ID:\n{output}");
assert!(output.contains(":person:"), "tag missing:\n{output}");
```
Serializer tag suffix shape: `format!("  :{}:", t.join(":"))` appended to the heading line.
SQLITE: YES.

**Why it matters**: `has_tags` is one of the drawer conditions. Losing the ID on a tagged block breaks tag-schema property attachment on the next load.

### R33. [ROUND-TRIP · SQLITE] linked_block_keeps_id_so_inline_link_resolves — a block referenced by an inline `[[id:…]]` keeps its drawer, and the inline link survives

**Rust**: `mod roundtrip_tests, fn linked_block_keeps_id_so_inline_link_resolves, lines 2512-2537`

INPUT FIXTURE (verbatim, de-escaped; target = `b1000000-0000-4000-a000-000100000002`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
*** Target
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000100000002
:CREATED: [2025-06-01 Sun 12:00]
:END:
*** See [[id:b1000000-0000-4000-a000-000100000002][Target]] for details
```
Note the second heading has TRAILING PROSE (" for details") so parse_org_link rejects it as a sole link and it becomes a real content block.
EXPECTED (verbatim):
```
assert!(output.contains(&format!(":ID: {target}")), "linked target lost ID:\n{output}");
assert!(output.contains(&format!("[[id:{target}][Target]]")), "inline link missing:\n{output}");
```
SQLITE: YES.

**Why it matters**: Exercises the `is_linked` drawer condition, which is computed in `load_serialize_data` step 4 by scanning all block content for the needle `"[[id:"`. Dropping the target's ID makes every pill in the app click through to a blank page.

### R34. [ROUND-TRIP · SQLITE] sibling_order_is_preserved — three plain siblings come back in input order

**Rust**: `mod roundtrip_tests, fn sibling_order_is_preserved, lines 2539-2556`

INPUT FIXTURE (verbatim, de-escaped): HEADER followed by
```
*** alpha
*** beta
*** gamma
```
EXPECTED (verbatim):
```
let alpha = output.find("*** alpha").expect("alpha");
let beta = output.find("*** beta").expect("beta");
let gamma = output.find("*** gamma").expect("gamma");
assert!(alpha < beta && beta < gamma, "sibling order broken:\n{output}");
```
MECHANISM: load assigns `index_to_key(idx)` per parent from a `sibling_index` HashMap; serialize reads `ORDER BY p.parent_id, p.position ASC`.
SQLITE: YES.

**Why it matters**: Document order IS sibling order in the org contract. Scrambled order on save silently reorders the user's whole outline.

### R35. [ROUND-TRIP · SQLITE] parent_child_nesting_is_preserved — child headings stay one star deeper, and a later sibling returns to the parent's depth

**Rust**: `mod roundtrip_tests, fn parent_child_nesting_is_preserved, lines 2558-2584`

INPUT FIXTURE (verbatim, de-escaped): HEADER followed by
```
*** parent
**** child-a
**** child-b
*** sibling
```
EXPECTED (verbatim):
```
assert!(output.contains("**** child-a"), ...);
assert!(output.contains("**** child-b"), ...);
let parent_pos = output.find("*** parent").expect("parent");
let child_a_pos = output.find("**** child-a").expect("child-a");
let sibling_pos = output.find("*** sibling").expect("sibling");
assert!(parent_pos < child_a_pos && child_a_pos < sibling_pos, "nesting order broken:\n{output}");
```
Beware: `output.find("*** parent")` matches a substring, and `"**** child-a"` contains `"*** "`-like prefixes — use the same substring semantics when porting.
SQLITE: YES.

**Why it matters**: Heading nesting encodes parent/child. Getting the parent_stack pop condition (`while parent_stack.last().map_or(false, |(l, _)| *l >= block.level) { pop }`) wrong reparents whole subtrees.

### R36. [ROUND-TRIP · SQLITE] wrapper_with_children_round_trips — a heading whose content is a sole link but which HAS local children keeps its own :ID: drawer, keeps its children, and is byte-idempotent

**Rust**: `mod roundtrip_tests, fn wrapper_with_children_round_trips, lines 2586-2636`

INPUT FIXTURE (verbatim, de-escaped; canonical = `b1000000-0000-4000-a000-000100000010`, wrapper = `b1000000-0000-4000-a000-000100000011`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
*** Marta Chen
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000100000010
:CREATED: [2025-06-01 Sun 12:00]
:END:
*** [[id:b1000000-0000-4000-a000-000100000010][Marta Chen]]
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000100000011
:CREATED: [2025-06-01 Sun 12:00]
:END:
**** said hello
```
EXPECTED (verbatim):
```
assert!(first.contains(&format!(":ID: {wrapper}")), "wrapper lost ID drawer:\n{first}");
let wrapper_pos = first.find(&format!(":ID: {wrapper}")).expect("wrapper drawer present");
let child_pos = first.find("**** said hello").expect("child present");
assert!(child_pos > wrapper_pos, "child not under wrapper in serialize order:\n{first}");
// then: load_into_sqlite(&conn, &first); let second = serialize(&conn);
assert_eq!(first, second, "wrapper round-trip is not idempotent — children would drift\nfirst:\n{first}\nsecond:\n{second}");
```
MECHANISM: the serializer's `is_wrapper = has_local_children && parse_org_link(content).is_some()` forces `needs_drawer`.
SQLITE: YES.

**Why it matters**: Without the drawer, the parser's no-drawer sole-link branch treats the heading as a bare placement of the canonical block and SILENTLY DISCARDS the wrapper's children on the next load — permanent data loss.

### R37. [ROUND-TRIP · SQLITE] reference_placement_persists_via_ref_link_form — `[[ref:UUID][label]]` parses to `placements.is_reference = 1` and re-serializes as `ref:`; `[[id:…]]` stays is_reference = 0

**Rust**: `mod roundtrip_tests, fn reference_placement_persists_via_ref_link_form, lines 2638-2703`

INPUT FIXTURE (verbatim, de-escaped; canonical = `b1000000-0000-4000-a000-000100000020`, host_a = `…021`, host_b = `…022`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
*** Marta Chen
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000100000020
:CREATED: [2025-06-01 Sun 12:00]
:END:
*** Host A
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000100000021
:CREATED: [2025-06-01 Sun 12:00]
:END:
**** [[ref:b1000000-0000-4000-a000-000100000020][Marta Chen]]
*** Host B
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000100000022
:CREATED: [2025-06-01 Sun 12:00]
:END:
**** [[id:b1000000-0000-4000-a000-000100000020][Marta Chen]]
```
EXPECTED (verbatim):
```
let ref_count: i64 = conn.query_row("SELECT COUNT(*) FROM placements WHERE block_id = ?1 AND is_reference = 1", [canonical], |row| row.get(0)).expect("count");
assert_eq!(ref_count, 1, "exactly one reference placement expected");
let id_count: i64 = conn.query_row("SELECT COUNT(*) FROM placements WHERE block_id = ?1 AND is_reference = 0", [canonical], |row| row.get(0)).expect("count");
assert!(id_count >= 1, "expected categorization placements");
let first = serialize(&conn).expect("serialize");
assert!(first.contains(&format!("[[ref:{canonical}]")), "ref form missing from output:\n{first}");
load_into_sqlite(&conn, &first).expect("reload");
let second = serialize(&conn).expect("re-serialize");
assert_eq!(first, second, "ref-form round-trip drifted:\n{first}\n---\n{second}");
```
Source comment on id_count notes it "could be 2 or 3 depending on how the load path arranges placements" — hence the `>= 1` rather than an exact value.
FUNCTIONS: parse_sole_placement_heading (line ~1930), load_into_sqlite placement branch, write_block_mem's `scheme = if reference_placements.contains(&(block_id, parent_id)) { "ref" } else { "id" }`.
SQLITE: YES.

**Why it matters**: `is_reference` is the only thing distinguishing an @mention/drag clone from a tag categorization clone. Without the `ref:` form the column defaults to 0 on every reload and the reify-on-child-add rule misfires.

### R38. [ROUND-TRIP · SQLITE] roundtrip_is_idempotent — the killer test: serialize → load → serialize is byte-identical for a mixed file

**Rust**: `mod roundtrip_tests, fn roundtrip_is_idempotent, lines 2705-2728`

INPUT FIXTURE (verbatim, de-escaped; id = `b1000000-0000-4000-a000-000100000001`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
*** Marta Chen  :person:
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000100000001
:CREATED: [2025-06-01 Sun 12:00]
:END:
*** plain note
*** another plain note
**** child of plain
```
EXPECTED (verbatim):
```
load_into_sqlite(&conn, &input).expect("first load");
let first = serialize(&conn).expect("first serialize");
load_into_sqlite(&conn, &first).expect("second load");
let second = serialize(&conn).expect("second serialize");
assert_eq!(first, second, "serialize is not idempotent — file would drift on save");
```
Note it compares `first` vs `second`, NOT `input` vs `first` — the first serialize is allowed to normalize the input.
SQLITE: YES.

**Why it matters**: Non-idempotence means every save produces a spurious diff and the file grows or reorders forever. This is the regression class the whole harness exists for.

### R39. [ROUND-TRIP · SQLITE] tag_template_children_round_trip — a tag block under the Tags anchor keeps its template children across two full cycles

**Rust**: `mod roundtrip_tests, fn tag_template_children_round_trip, lines 2730-2764`

INPUT FIXTURE (verbatim, de-escaped; tag_block = `b1000000-0000-4000-a000-0000000000a1`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:END:
*** album
:PROPERTIES:
:ID: b1000000-0000-4000-a000-0000000000a1
:END:
**** Tracklist
**** Liner notes
```
EXPECTED (verbatim):
```
assert!(first.contains("*** album"), "tag heading missing:\n{first}");
assert!(first.contains("**** Tracklist"), "template child missing:\n{first}");
assert!(first.contains("**** Liner notes"), "template child missing:\n{first}");
// reload first, serialize again as `second`
assert!(second.contains("**** Tracklist"), "template child lost on reload:\n{second}");
assert!(second.contains("**** Liner notes"), "template child lost on reload:\n{second}");
```
MECHANISM: write_block_mem's TAGS_BLOCK_ID branch walks `data.children[TAGS]`, emits `*** <tag name>` at level+1, an optional `:PROPERTIES:/:SCHEMA: …/:END:` drawer, then recurses into each template child at level+2 (skipping any child that is itself a property-definition id).
SQLITE: YES.

**Why it matters**: Tag templates are what `add_tag` deep-copies onto newly tagged blocks. The regression guarded here is a writer that synthesized the Tags section purely from `tag_props` and dropped every real child, wiping the user's defaults on every reload.

### R40. [ROUND-TRIP · SQLITE] template_tag_round_trips — `:TEMPLATE_TAG:` is written into the drawer and read back into `blocks.template_tag`; setup is DIRECT SQL, not org text

**Rust**: `mod roundtrip_tests, fn template_tag_round_trips, lines 2766-2828`

INPUT — this test does NOT parse org text. It inserts rows directly (verbatim; id = `b1000000-0000-4000-a000-0000000000a3`, src_id = `b1000000-0000-4000-a000-0000000000a4`, now = `1_700_000_000_000`):
```
conn.execute("INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, 'src', NULL, ?2, ?2)", rusqlite::params![src_id, now]).expect("src insert");
conn.execute("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES ('ps1', ?1, '00000000-0000-0000-0000-000000000002', 'a1', ?2)", rusqlite::params![src_id, now]).expect("src placement");
conn.execute("INSERT INTO blocks (id, content, type, kind, template_tag, template_source_id, created_at, updated_at) VALUES (?1, 'Tracklist', NULL, NULL, 'album', ?2, ?3, ?3)", rusqlite::params![id, src_id, now]).expect("insert");
conn.execute("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES ('p1', ?1, '00000000-0000-0000-0000-000000000002', 'a0', ?2)", rusqlite::params![id, now]).expect("placement");
```
EXPECTED (verbatim):
```
let serialized = serialize(&conn).expect("serialize");
assert!(serialized.contains(":TEMPLATE_TAG: album"), ":TEMPLATE_TAG: missing in serialized output:\n{serialized}");
load_into_sqlite(&conn, &serialized).expect("reload");
let loaded: Option<String> = conn.query_row("SELECT template_tag FROM blocks WHERE id = ?1", [id], |row| row.get(0)).expect("query");
assert_eq!(loaded.as_deref(), Some("album"), "template_tag lost on reload");
```
CRITICAL (from the source comment): the orphan-self-heal in load_into_sqlite runs `UPDATE blocks SET template_tag = NULL WHERE template_tag IS NOT NULL AND template_source_id IS NULL`, so BOTH `template_tag` AND `template_source_id` must be seeded or the assertion is vacuous. That is why `src_id` exists and is placed under Library ('a1') alongside the copy ('a0').
SQLITE: YES — and it depends on schema columns `kind`, `template_tag`, `template_source_id` existing.

**Why it matters**: `template_tag` drives the tinted-bullet UI affordance and the cascade-on-template-delete rule. Without round-trip, template-sourced bullets revert to plain on every reload; without the paired source id, the self-heal nulls the field immediately.

### R41. [ROUND-TRIP · SQLITE] user_file_legacy_format_loads_schema — the real workspace.org shape (Properties anchor at …005, Tags at …004, sole-link schema bindings) populates tag_properties

**Rust**: `mod roundtrip_tests, fn user_file_legacy_format_loads_schema, lines 2830-2872`

INPUT FIXTURE (verbatim, de-escaped — this one does NOT use HEADER, it spells out Root/Library itself; prop_a = `a1000000-0000-4000-a000-000000000001`, prop_b = `a1000000-0000-4000-a000-000000000002`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:END:
*** author
:PROPERTIES:
:ID: a1000000-0000-4000-a000-000000000001
:TYPE: text
:MULTI: true
:END:
*** year
:PROPERTIES:
:ID: a1000000-0000-4000-a000-000000000002
:TYPE: number
:MULTI: false
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:END:
*** book
**** [[id:a1000000-0000-4000-a000-000000000001][author]]
**** [[id:a1000000-0000-4000-a000-000000000002][year]]
```
(Note: in the source, the `:PROPERTIES:` / `:ID: …` / `:END:` triples for Root/Library/Properties/Tags are written on ONE Rust source line each, e.g. `":PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000001\n:END:\n"` — the de-escaped bytes are exactly as shown above.)
EXPECTED (verbatim):
```
let count: i64 = conn.query_row("SELECT COUNT(*) FROM tag_properties WHERE tag = 'book'", [], |r| r.get(0)).expect("query");
assert_eq!(count, 2, "user-format schema bindings not loaded; tag_properties:\n{}", <dump of all tag/property_id rows formatted as "  {tag} -> {property_id}\n">);
```
FUNCTIONS: load_property_definitions (line ~1268), load_tag_properties (line ~1340, the `block.level == tags_level + 2` + parse_org_link branch).
SQLITE: YES.

**Why it matters**: This is the user's actual on-disk format. Failing it means every tag loses its property schema on open and the tag-schema panel comes up empty.

### R42. [ROUND-TRIP · SQLITE] legacy_sole_link_tag_schema_loads — pre-Stage-2 sole-link schema children populate tag_properties and do NOT become placement clones

**Rust**: `mod roundtrip_tests, fn legacy_sole_link_tag_schema_loads, lines 2874-2929`

INPUT FIXTURE (verbatim, de-escaped; tag_block = `b1000000-0000-4000-a000-0000000000b1`, prop_def = `c1000000-0000-4000-a000-0000000000c1`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000003
:END:
*** rating
:PROPERTIES:
:ID: c1000000-0000-4000-a000-0000000000c1
:TYPE: number
:MULTI: false
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:END:
*** album
:PROPERTIES:
:ID: b1000000-0000-4000-a000-0000000000b1
:END:
**** [[id:c1000000-0000-4000-a000-0000000000c1][rating]]
```
NOTE THE DELIBERATE ODDITY: the `** Properties` heading carries `:ID: …0003` (the DAYS anchor id), NOT `…0005`. Because of that, `load_property_definitions` matches NEITHER its anchor-id check nor its legacy `level == 1 && content == "Properties" && id.is_none()` check, so `rating` is NOT inserted into `property_definitions`. The tag binding still lands because `load_tag_properties` resolves the sole link via `parse_org_link` and inserts into `tag_properties` directly.
EXPECTED (verbatim):
```
let bound: i64 = conn.query_row("SELECT COUNT(*) FROM tag_properties WHERE tag = 'album' AND property_id = ?1", rusqlite::params![prop_def], |row| row.get(0)).expect("query");
assert_eq!(bound, 1, "legacy sole-link schema not loaded into tag_properties");
let placement_count: i64 = conn.query_row("SELECT COUNT(*) FROM placements WHERE parent_id = ?1 AND block_id = ?2", rusqlite::params![tag_block, prop_def], |row| row.get(0)).expect("query");
assert_eq!(placement_count, 0, "legacy schema link became a placement clone");
```
MECHANISM for the zero-placement half: in load_into_sqlite, `tags_subtree_level` is set when the Tags anchor id is seen; inside that subtree, a drawer-less heading whose content is a sole placement link is `continue`d with no block and no placement.
SQLITE: YES.

**Why it matters**: Both halves matter: losing the binding empties the tag schema; creating the placement renders a bogus 'rating' row as template content under every album tag in the UI.

### R43. [ROUND-TRIP · SQLITE] legacy_sole_link_schema_survives_round_trip — sole-link bindings are forward-migrated to a `:SCHEMA:` drawer on save and re-read on load

**Rust**: `mod roundtrip_tests, fn legacy_sole_link_schema_survives_round_trip, lines 2931-2973`

INPUT FIXTURE (verbatim, de-escaped; prop_def = `c1000000-0000-4000-a000-0000000000c2`). Same shape as the previous test but the `*** album` tag heading has NO drawer at all:
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000003
:END:
*** rating
:PROPERTIES:
:ID: c1000000-0000-4000-a000-0000000000c2
:TYPE: number
:MULTI: false
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:END:
*** album
**** [[id:c1000000-0000-4000-a000-0000000000c2][rating]]
```
(Again `** Properties` uses `:ID: …0003`, so property_definitions stays empty; the serializer's Tags branch reads `tag_props` which JOINs `tag_properties` to `blocks`, not to `property_definitions`, so it still emits the SCHEMA line.)
EXPECTED (verbatim):
```
load_into_sqlite(&conn, &input).expect("first load");
let first = serialize(&conn).expect("first serialize");
assert!(first.contains(&format!(":SCHEMA: {prop_def}")), "schema dropped on first save:\n{first}");
load_into_sqlite(&conn, &first).expect("second load");
let bound: i64 = conn.query_row("SELECT COUNT(*) FROM tag_properties WHERE tag = 'album' AND property_id = ?1", rusqlite::params![prop_def], |row| row.get(0)).expect("query");
assert_eq!(bound, 1, "schema lost on reload from new format");
```
SERIALIZER SHAPE for a tag block with bindings (write_block_mem TAGS branch): the heading line, then `:PROPERTIES:`, then `:SCHEMA: <ids joined by a single space>`, then `:END:` — NO `:ID:` and NO `:CREATED:` line in this drawer.
SQLITE: YES.

**Why it matters**: This is the exact user-reported scenario: an old file opened by a new build. If the forward migration drops the binding, the user's tag schemas vanish the first time the app saves.

### R44. [ROUND-TRIP · SQLITE] tag_schema_drawer_round_trips — the Stage-2 `:SCHEMA:` drawer on a tag block loads into tag_properties and re-serializes

**Rust**: `mod roundtrip_tests, fn tag_schema_drawer_round_trips, lines 2975-3029`

INPUT FIXTURE (verbatim, de-escaped; tag_block = `b1000000-0000-4000-a000-0000000000a2`, prop_def = `c1000000-0000-4000-a000-0000000000c1`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000003
:END:
*** rating
:PROPERTIES:
:ID: c1000000-0000-4000-a000-0000000000c1
:TYPE: number
:MULTI: false
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:END:
*** album
:PROPERTIES:
:ID: b1000000-0000-4000-a000-0000000000a2
:SCHEMA: c1000000-0000-4000-a000-0000000000c1
:END:
```
EXPECTED (verbatim):
```
let bound: i64 = conn.query_row("SELECT COUNT(*) FROM tag_properties WHERE tag = 'album' AND property_id = ?1", rusqlite::params![prop_def], |row| row.get(0)).expect("query");
assert_eq!(bound, 1, "schema binding not loaded into tag_properties");
let output = serialize(&conn).expect("serialize");
assert!(output.contains(&format!(":SCHEMA: {prop_def}")), ":SCHEMA: drawer missing in serialized output:\n{output}");
```
PARSER: `:SCHEMA:` is split on `split_whitespace()` into `schema_ids` (a space-separated list of property-def UUIDs); `:SCHEMA_KEYS:` (the older format) is split on ',' instead. `load_tag_properties` prefers `schema_ids` and `continue`s, only falling back to `schema_keys` when schema_ids is empty.
SQLITE: YES.

**Why it matters**: The `:SCHEMA:` drawer replaced sole-link children precisely so a tag block could host real template content. Confusing the two separators (space vs comma) silently produces one garbage binding instead of N.

### R45. [ROUND-TRIP · SQLITE] multi_ref_property_roundtrip_preserves_position_and_labels — repeated `:role:` drawer lines merge into one property with ordered ref values, and re-serialize as one line per value, idempotently

**Rust**: `mod roundtrip_tests, fn multi_ref_property_roundtrip_preserves_position_and_labels, lines 3031-3091`

INPUT FIXTURE (verbatim, de-escaped; prop_def = `c1000000-0000-4000-a000-000000000401`, target_x = `b1000000-0000-4000-a000-000000000401`, target_y = `b1000000-0000-4000-a000-000000000402`, owner = `b1000000-0000-4000-a000-000000000403`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
*** Senior Engineer
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000000000401
:END:
*** Product Manager
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000000000402
:END:
*** Alex  :person:
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000000000403
:role: [[id:b1000000-0000-4000-a000-000000000401][Senior Engineer]]
:role: [[id:b1000000-0000-4000-a000-000000000402][Product Manager]]
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:END:
*** role
:PROPERTIES:
:ID: c1000000-0000-4000-a000-000000000401
:TYPE: text
:MULTI: true
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:END:
*** person
**** [[id:c1000000-0000-4000-a000-000000000401][role]]
```
(Properties anchor here is the CORRECT `…0005`, so `role` IS registered in property_definitions and the drawer key `role` resolves by slug.)
EXPECTED (verbatim):
```
// SELECT bpv.value, bpv.ref_block_id, bpv.position FROM block_property_values bpv JOIN block_properties bp ON bp.id = bpv.property_id WHERE bp.block_id = ?1 ORDER BY bpv.position ASC
assert_eq!(rows.len(), 2, "expected 2 values, got {rows:?}");
assert_eq!(rows[0], ("Senior Engineer".to_string(), Some(target_x.to_string()), 0));
assert_eq!(rows[1], ("Product Manager".to_string(), Some(target_y.to_string()), 1));
let first = serialize(&conn).expect("serialize");
let role_lines = first.matches(":role:").count();
assert_eq!(role_lines, 2, "expected two :role: lines, got {role_lines}:\n{first}");
assert!(first.contains(&format!(":role: [[id:{target_x}][Senior Engineer]]")));
assert!(first.contains(&format!(":role: [[id:{target_y}][Product Manager]]")));
load_into_sqlite(&conn, &first).expect("second load");
let second = serialize(&conn).expect("second serialize");
assert_eq!(first, second, "serialize is not idempotent:\nfirst:\n{first}\nsecond:\n{second}");
```
MECHANISM: load_into_sqlite groups repeated drawer keys via a `key_index: HashMap<String, usize>` into `grouped: Vec<(String, Vec<(String, Option<String>)>)>`, dedups identical (label, ref_id) pairs with a HashSet, and writes `position = pos` from `parsed_values.iter().enumerate()`.
SQLITE: YES.

**Why it matters**: A UNIQUE constraint on (property_id, position) silently drops later values if repeated drawer lines aren't merged before enumeration — the user loses every value after the first.

### R46. [ROUND-TRIP · SQLITE] multi_text_property_with_spaces_roundtrip — free-text multi-values containing spaces survive load, and each emits its own drawer line wrapped as an auto-created block link

**Rust**: `mod roundtrip_tests, fn multi_text_property_with_spaces_roundtrip, lines 3093-3145`

INPUT FIXTURE (verbatim, de-escaped; prop_def = `c1000000-0000-4000-a000-000000000411`, owner = `b1000000-0000-4000-a000-000000000411`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
*** Ship the migration  :task:
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000000000411
:status: In Progress
:status: On Hold
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:END:
*** status
:PROPERTIES:
:ID: c1000000-0000-4000-a000-000000000411
:TYPE: text
:MULTI: true
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:END:
*** task
**** [[id:c1000000-0000-4000-a000-000000000411][status]]
```
EXPECTED (verbatim):
```
// SELECT bpv.value, bpv.position ... ORDER BY bpv.position ASC
assert_eq!(values, vec![("In Progress".to_string(), 0), ("On Hold".to_string(), 1)], "free-text multi-values with spaces did not survive load");
let out = serialize(&conn).expect("serialize");
let status_lines = out.matches(":status:").count();
assert_eq!(status_lines, 2, "expected two :status: lines, got {status_lines}:\n{out}");
assert!(out.contains("][In Progress]]"), "label 'In Progress' missing:\n{out}");
assert!(out.contains("][On Hold]]"), "label 'On Hold' missing:\n{out}");
```
CRITICAL SEMANTIC (from the source comment): free-text values get a BACKING BLOCK auto-created under Library by load_into_sqlite (`INSERT INTO blocks … VALUES (new_uuid, val, …)` plus a placement under LIBRARY_BLOCK_ID at position `format!("z{}", &new_block_id[..4])`), so the serialized form is `[[id:<generated uuid>][In Progress]]`, NOT raw text. The assertions therefore only check the `][label]]` tail, since the uuid is nondeterministic.
SQLITE: YES.

**Why it matters**: This is why the one-line-per-value migration happened: the old space-joined shape made `parse_property_values`'s fallback branch swallow "In Progress On Hold" as a single token. Also note the auto-block creation means the output is NOT textually equal to the input — a naive 'input == output' port assertion will fail.

### R47. [ROUND-TRIP · SQLITE] legacy_space_joined_refs_still_parse — the pre-migration single-line multi-ref shape loads with correct order and is forward-migrated to multi-line on save

**Rust**: `mod roundtrip_tests, fn legacy_space_joined_refs_still_parse, lines 3147-3202`

INPUT FIXTURE (verbatim, de-escaped; prop_def = `c1000000-0000-4000-a000-000000000421`, target_x = `b1000000-0000-4000-a000-000000000421`, target_y = `b1000000-0000-4000-a000-000000000422`, owner = `b1000000-0000-4000-a000-000000000423`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
*** Senior
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000000000421
:END:
*** PM
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000000000422
:END:
*** Jane  :person:
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000000000423
:role: [[id:b1000000-0000-4000-a000-000000000421][Senior]] [[id:b1000000-0000-4000-a000-000000000422][PM]]
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:END:
*** role
:PROPERTIES:
:ID: c1000000-0000-4000-a000-000000000421
:TYPE: text
:MULTI: true
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:END:
*** person
**** [[id:c1000000-0000-4000-a000-000000000421][role]]
```
NOTE: the two links on the `:role:` line are separated by EXACTLY ONE SPACE.
EXPECTED (verbatim):
```
assert_eq!(rows.len(), 2, "legacy space-joined refs lost on load: {rows:?}");
assert_eq!(rows[0], ("Senior".to_string(), Some(target_x.to_string()), 0));
assert_eq!(rows[1], ("PM".to_string(), Some(target_y.to_string()), 1));
let out = serialize(&conn).expect("serialize");
let role_lines = out.matches(":role:").count();
assert_eq!(role_lines, 2, "forward migration didn't rewrite to multi-line:\n{out}");
```
MECHANISM: `parse_property_values` (line ~2079) loops while `s` is non-empty; when `s.starts_with("[[id:")` it computes `consumed_len = 5 + bracket + 1 + 1 + end + 1 + 1` (prefix + uuid + ']' + '[' + label + ']' + ']'), pushes (label, Some(uuid)), then `s = s[consumed_len..].trim_start()` and continues. Anything that is not a well-formed leading link becomes a single (whole-remaining-string, None) entry and the loop breaks.
SQLITE: YES.

**Why it matters**: Files written before the migration must still load in order. Getting `consumed_len` off by one desynchronizes the scanner and produces one garbage value containing the rest of the line.

### R48. [ROUND-TRIP · SQLITE] single_value_property_still_emits_one_line — a single-valued property produces exactly one drawer line, unchanged from pre-migration output

**Rust**: `mod roundtrip_tests, fn single_value_property_still_emits_one_line, lines 3204-3233`

INPUT FIXTURE (verbatim, de-escaped; prop_def = `c1000000-0000-4000-a000-000000000431`, owner = `b1000000-0000-4000-a000-000000000431`):
```
* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:END:
*** Tidy desk  :task:
:PROPERTIES:
:ID: b1000000-0000-4000-a000-000000000431
:priority: high
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:END:
*** priority
:PROPERTIES:
:ID: c1000000-0000-4000-a000-000000000431
:TYPE: text
:MULTI: false
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:END:
*** task
**** [[id:c1000000-0000-4000-a000-000000000431][priority]]
```
EXPECTED (verbatim):
```
let out = serialize(&conn).expect("serialize");
let priority_lines = out.matches(":priority:").count();
assert_eq!(priority_lines, 1, "single-value property emitted {priority_lines} drawer lines:\n{out}");
assert!(out.contains("][high]]"), "value label 'high' missing:\n{out}");
```
Again the free-text value `high` gets an auto-created backing block, so the serialized line is `:priority: [[id:<generated uuid>][high]]` — hence the tail-only assertion.
SQLITE: YES.

**Why it matters**: Guards against the multi-line migration accidentally duplicating single values (e.g. emitting one line per block_properties row rather than per block_property_values row), which would double every property on every save.


## Data shapes

### OrgBlock

```ts
interface OrgBlock {
  level: number;              // star count, 1-based
  content: string;            // heading text with the tag suffix stripped
  id: string | null;          // from :ID:
  tags: string[];             // from the `  :a:b:` heading suffix
  createdAt: number | null;   // epoch ms, from :CREATED:
  properties: Array<[string, string]>; // user drawer keys, IN DOCUMENT ORDER, duplicates preserved
  schemaKeys: string[];       // :SCHEMA_KEYS: split on ','
  schemaIds: string[];        // :SCHEMA: split on whitespace
  propType: string | null;    // :TYPE:
  propMulti: boolean | null;  // :MULTI: — true iff the trimmed value === "true"
  kind: string | null;        // :KIND:, null when empty after trim
  queryJson: string | null;   // :QUERY:, null when empty after trim
  templateTag: string | null; // :TEMPLATE_TAG:
  templateSourceId: string | null; // :TEMPLATE_SOURCE:
}
```

Defined at lines 2192-2226. `properties` is a Vec of pairs, NOT a map — repeated keys are kept and merged later in load_into_sqlite. Reserved keys (ID, CREATED, SCHEMA_KEYS, SCHEMA, TYPE, MULTI, KIND, QUERY, TEMPLATE_TAG, TEMPLATE_SOURCE) never appear in it. Only `parser_format_tests` inspects this type directly.

### PropertyDefTuple

```ts
type PropertyDefTuple = [
  id: string,
  name: string,      // the property block's content
  type: string,      // 'text' | 'number' | ...
  multi: number,     // i64: 1 or 0
  createdAt: number  // i64 epoch ms
];
```

The 5-tuple `(String, String, String, i64, i64)` used by build_property_slug_index and property_drawer_key. The drawer_key_tests helper builds it as `(id, name, "text", 1, 0)`. Loaded by the serializer as `SELECT pd.id, b.content, pd.type, pd.multi, b.created_at FROM property_definitions pd JOIN blocks b ON b.id = pd.id ORDER BY b.created_at ASC` — the ORDER BY is what makes Properties-section output stable.

### SlugIndex

```ts
type SlugIndex = Map<string /* slug */, string[] /* property def ids, in prop_defs order */>;
```

Built by build_property_slug_index; property names that slugify to None get NO entry at all (they always fall back to prop@<uuid> regardless of collisions). `.length > 1` is the collision signal.

### WalkLinkResult

```ts
type WalkLinkResult = [idSearchStart: number, labelStart: number, labelEnd: number] | null;
```

walk_link returns BYTE offsets: idSearchStart = start+5 (just past `[[id:`), labelStart = index of the first label byte, labelEnd = index of the outermost closing `]]`. The uuid slice is bytes[idSearchStart .. labelStart-2]; the label slice is bytes[labelStart .. labelEnd]; the position after the link is labelEnd + 2. Only the `[[id:` prefix is accepted.

### ParseOrgLinkResult / ParseSolePlacementResult

```ts
type ParseOrgLinkResult = [uuid: string, flattenedLabel: string] | null;
type ParseSolePlacementResult = [uuid: string, flattenedLabel: string, isReference: boolean] | null;
```

parse_org_link handles `[[id:…]]` only. parse_sole_placement_heading tries parse_org_link first (isReference=false) and, on failure, hand-walks a `[[ref:` form (prefix length 6, depth tracking against BOTH `[[id:` and `[[ref:`) returning isReference=true.

### PropertyValuePair

```ts
type PropertyValuePair = [displayText: string, refBlockId: string | null];
```

Return element of parse_property_values. Consecutive well-formed `[[id:uuid][label]]` tokens each yield [label, uuid]; the first non-link remainder yields [wholeRemainingString, null] and the scan stops.

### SerializeData

```ts
interface SerializeData {
  blocks: Map<string, [content: string, createdAt: number]>;
  tags: Map<string, string[]>;                 // sorted by tag ASC
  children: Map<string /* parentId */, string[]>; // ordered by position ASC
  linkedIds: Set<string>;                      // from `[[id:` scan of all content + all ref_block_ids
  clonedCanonical: Map<string /* blockId */, string /* canonical parentId */>; // only blocks with >1 placement; canonical = lowest rowid
  referencePlacements: Set<string /* `${blockId}|${parentId}` */>;
  blockProps: Map<string, Array<[serializedKey: string, renderedValue: string]>>; // ONE entry per value
  propDefs: PropertyDefTuple[];
  tagProps: Array<[tag: string, props: Array<[propId: string, propName: string]>]>;
  blockKinds: Map<string, string>;
  blockSearchQueries: Map<string, string>;
  templateTags: Map<string, string>;
  templateSources: Map<string, string>;
  isTemplateSource: Set<string>;
}
```

Lines 745-800. The drawer condition in write_block_mem is `needs_drawer = isAnchor || isLinked || isCloned || hasTags || hasProps || hasKind || isWrapper || hasTemplateTag || hasTemplateSource || isATemplateSource`. Drawer body order is fixed: :ID:, :CREATED:, [:KIND: then :QUERY: when kind==='search'], :TEMPLATE_TAG:, :TEMPLATE_SOURCE:, then each prop line, then :END:.

### Anchor ID constants

```ts
const ROOT_BLOCK_ID       = '00000000-0000-0000-0000-000000000001';
const LIBRARY_BLOCK_ID    = '00000000-0000-0000-0000-000000000002';
const DAYS_BLOCK_ID       = '00000000-0000-0000-0000-000000000003';
const TAGS_BLOCK_ID       = '00000000-0000-0000-0000-000000000004';
const PROPERTIES_BLOCK_ID = '00000000-0000-0000-0000-000000000005';
const FAVORITES_BLOCK_ID  = '00000000-0000-0000-0000-000000000006';
const ANCHOR_IDS = [ROOT, LIBRARY, DAYS, TAGS, PROPERTIES, FAVORITES];
const RESERVED_KEYS = ['ID','CREATED','SCHEMA_KEYS','SCHEMA','TYPE','MULTI','KIND','QUERY','TEMPLATE_TAG','TEMPLATE_SOURCE'];
```

Lines 65-76. Three roundtrip tests deliberately write `** Properties` with :ID: …0003 (DAYS), which makes load_property_definitions skip it — reproduce that exactly or those tests' assertions change meaning.


## Traps

- Rust `\`-continuation strings: every multi-line fixture in this file is written as `"* Root\n\` with the next source line indented for readability. The backslash swallows the newline AND all leading whitespace on the following line, so the ACTUAL string has NO indentation. Transcribing the Rust source visually into a TS template literal will produce leading spaces on every line and break the parser (a drawer line must start at column 0).

- The `HEADER` const used by 15 of the 18 roundtrip tests contains NO `:CREATED:` lines — only `:ID:` for Root and Library. Three roundtrip tests (`user_file_legacy_format_loads_schema`, and the two that spell Root/Library out themselves) write the drawer triples on a single Rust source line as `":PROPERTIES:\n:ID: …\n:END:\n"`; the resulting bytes are identical to HEADER's shape.

- Heading tags need EXACTLY the `  :` (two spaces then colon) sentinel — `parse_heading_tags` does `text.rfind("  :")`. Fixtures like `*** Marta Chen  :person:` and `*** Alex  :person:` and `*** Ship the migration  :task:` all rely on two spaces. One space means no tags parsed and the tag becomes part of the content.

- `property_drawer_key`'s collision form uses an 8-CHARACTER id prefix (`role@aaaaaaaa`) but the unmappable-name fallback uses the FULL id (`prop@aaaaaaaa-...`). Using the prefix in both places breaks `unmappable_name_falls_back_to_legacy_form`.

- `resolve_drawer_key` does NOT fall through: a key starting with `prop@` whose remainder is not a known id returns None immediately rather than trying the slug branches. Same for the `slug@prefix` branch. Only a key with no '@' reaches the plain-slug lookup, and that lookup accepts the match only when exactly one id maps to that slug.

- `slugify_property_name` treats `_` as a SEPARATOR (not an alnum), suppresses a separator when `out.is_empty()` (so leading punctuation vanishes entirely rather than producing a leading `_`), collapses runs via `prev_underscore`, and pops ALL trailing `_` at the end. `"Phone #"` → `"phone"` not `"phone_"`. `-` is preserved verbatim and is NOT collapsed.

- `index_to_key` is NOT plain base-10 with a letter prefix. Prefix 'a' holds only 10 slots (indices 0-9, one digit), 'b' holds 100 (10-109, two digits, printed as n-10), 'c' holds 1000 (110-1109), 'd' starts at 1110. Implementing it as `letter + n.toString().padStart(...)` gives `b10` for n=10 instead of `b00` and breaks lexicographic ordering.

- `walk_link` accepts ONLY the `[[id:` prefix. The `[[ref:` form is hand-walked separately inside `parse_sole_placement_heading` (prefix length 6), and that walker must increment depth for BOTH `[[id:` (+5) and `[[ref:` (+6). A shared generic walker that accepts either prefix would make `parse_org_link` wrongly accept a bare `[[ref:…]]` as an id link, which changes `is_reference` on reload.

- `flatten_org_label` on unbalanced input returns the ORIGINAL string byte-for-byte, never a partial or empty result. Same for `parse_org_link`, which returns None rather than a best-effort parse.

- `parse_org_link` rejects trailing prose but ACCEPTS trailing whitespace (it trims first, then checks `s[labelEnd+2..].trim().is_empty()`). `linked_block_keeps_id_so_inline_link_resolves` depends on the rejection (its second heading has ` for details`); `surrounding_whitespace_is_trimmed` depends on the acceptance.

- Three roundtrip tests (`legacy_sole_link_tag_schema_loads`, `legacy_sole_link_schema_survives_round_trip`, `tag_schema_drawer_round_trips`) write `** Properties` with `:ID: 00000000-0000-0000-0000-000000000003` — the DAYS anchor id, not PROPERTIES (…0005). Consequently `load_property_definitions` enters NEITHER its anchor-id branch nor its legacy `level==1 && content=="Properties" && id.is_none()` branch, and `property_definitions` stays EMPTY in those tests. The tag bindings still land because `load_tag_properties` and the serializer's tag_props query go through `tag_properties JOIN blocks`, never through `property_definitions`. Do not 'fix' the id when porting or the tests stop testing what they were written for.

- Free-text property values get an AUTO-CREATED backing block under Library on load (new uuid, content = the value, placement position `z` + first 4 chars of the new uuid). So the serialized output for `:status: In Progress` is `:status: [[id:<random uuid>][In Progress]]`, not raw text. That is why `multi_text_property_with_spaces_roundtrip` and `single_value_property_still_emits_one_line` assert only on the `][label]]` tail. Any assertion comparing the serialized value to the input text will fail, and any snapshot test over these fixtures is nondeterministic.

- `roundtrip_is_idempotent` and the other idempotence checks compare `first` vs `second` (two successive serializes), never `input` vs `first`. The first serialize legitimately normalizes the file (drops drawers from plain blocks, rewrites space-joined values to multi-line, adds `:CREATED:` where missing).

- `load_into_sqlite` calls `crate::commands::blocks::sync_tag_template(conn, &tag, now)` for every distinct tag near the end of the load. That is a hard cross-module dependency, so the 18 roundtrip tests cannot be ported to a standalone `packages/org` — they need the package that owns the block commands and a migrated database.

- `fresh_db()` uses `db::init_db(dir.path())` — the real migrations pipeline on a real temp directory, not an in-memory `:memory:` connection. The schema it builds includes `trash`, `block_search_queries`, `blocks_fts`, and the `kind` / `template_tag` / `template_source_id` columns on `blocks`; `template_tag_round_trips` inserts into those columns directly and will fail loudly against a hand-written minimal schema.

- Repeated drawer keys must be merged BEFORE positions are assigned. `load_into_sqlite` builds `grouped: Vec<(key, Vec<pair>)>` via a `key_index` map, then dedups identical (label, refId) pairs, then enumerates for `position`. Assigning positions per drawer line instead collides on the (property_id, position) UNIQUE constraint and silently drops values 2..n.

- The serializer emits ONE drawer line per `block_property_values` row (not per `block_properties` row), and it skips a property entirely when its value list is empty. `single_value_property_still_emits_one_line` catches a port that iterates the wrong table.

- A tag block's `:SCHEMA:` drawer written by the serializer contains ONLY `:SCHEMA: <space-joined ids>` between `:PROPERTIES:` and `:END:` — no `:ID:` and no `:CREATED:`. Meanwhile `:SCHEMA:` is split on whitespace but the legacy `:SCHEMA_KEYS:` is split on ','. Mixing the separators produces one garbage binding instead of N.

- `parse_created_value("[]")` must be None. The bracket-strip yields an empty inner string whose whitespace split matches no arm, RFC3339 fails, and `"[]".parse::<i64>()` fails. A port that returns 0 or NaN-as-0 here stamps every such block with epoch 1970.

- In `load_into_sqlite`, inside the Tags subtree a drawer-less heading whose content is a sole placement link is `continue`d with NO block row and NO placement row (it is legacy schema, handled by `load_tag_properties`). Outside the Tags subtree the same shape creates a PLACEMENT (clone link) but still no block. `legacy_sole_link_tag_schema_loads` asserts exactly this asymmetry with `placement_count == 0`.
