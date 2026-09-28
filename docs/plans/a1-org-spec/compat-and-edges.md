# A1 org spec — packages-desktop-src-tauri-src

> Generated 2026-09-11 from `src-tauri/src/org/mod.rs`. Reference for the
> TypeScript port in `packages/org`. **Area**: packages/desktop/src-tauri/src/org/mod.r

## Overview

The module is a two-way bridge: `parse()` turns `.org` text into a flat `Vec<OrgBlock>`, `load_into_sqlite()` folds that flat list into a tree plus five satellite tables, and `serialize()`/`write_block_mem()` walks SQLite back out to text. The parse side is deliberately permissive — it accepts four generations of on-disk format simultaneously and never returns an error, only silently drops what it can't interpret. The write side is strictly canonical: it always emits the v4 shape (named slug drawer keys, org inactive timestamps, `:SCHEMA:` drawer on tag blocks, one drawer line per property value), so a load+save cycle is the migration. That means **every legacy read branch is a one-shot upgrade path — if the TypeScript port misses one, the first save after the port permanently destroys the data that branch was carrying**, because the writer will not re-emit what the reader didn't understand. Verifying the header's compat claims against the code: legacy `prop@uuid` keys — TRUE, handled in `resolve_drawer_key` (1802); ISO 8601 and epoch-ms `:CREATED:` — TRUE, in `parse_created_value` (1543); old top-level `* Properties` / `* Tags` sections — TRUE but weaker than claimed (detected only as level==1 + exact content match + `id.is_none()`, at 1372, 1412, and 223 in the third pass); old SCHEMA_KEYS — TRUE, comma-separated, in `load_tag_properties` (1444) with name-based property-def resolution and auto-creation of missing defs. The header does NOT mention two further live legacy forms that the code also handles: pre-Stage-2 sole-link tag-schema children (`**** [[id:prop][name]]` under a tag block, 1500-1512, plus the suppression at 254-259 that stops them becoming placement clones) and space-joined multi-value drawer lines (`:role: [[id:X][A]] [[id:Y][B]]`, handled by the loop in `parse_property_values` at 2085). Both are present in the user's actual files. The grep survey found: `workspace.org` and `ACME.org.bak.org` are fully legacy (51 and 433 `prop@uuid` keys, 64 and 236 bare epoch-ms `:CREATED:` values, sole-link tag schema, and 32 space-joined multi-ref lines in the .bak); `ACME.org.bak2.org` and `ACME.org.pre-schema-recover.bak` are mid-generation (org timestamps, but still sole-link tag schema in bak2 and 28 space-joined lines each); current `ACME.org` is pure v4 with one `:SCHEMA:` drawer. No file anywhere uses ISO 8601 `:CREATED:`, `:SCHEMA_KEYS:`, or a top-level `* Properties`/`* Tags` — those three branches are purely defensive. Conversely, several non-compat edge cases ARE live: 8 empty headings (`*** ` with only a trailing space), 16 empty-label links (`[[id:uuid][]]`), 14 duplicated `:ID:` values in `ACME.org.bak.org`, one `:PROPERTIES:` drawer carrying `:SCHEMA:` but no `:ID:`, 5 ad-hoc drawer keys with no backing property definition, and 40 multibyte link labels.

## Rules

### R1. Heading detection accepts a bare run of stars with no space and no content

**Rust**: `parse, lines 2249-2252 (`let stars = t.bytes().take_while(|&b| b == b'*').count(); if stars == t.len() || t.as_bytes().get(stars) == Some(&b' ')`)`

Each line is first `trim_end()`ed (not `trim()`ed) into `t`. A line is a heading if either (a) it is entirely stars (`stars == t.len()`), or (b) the byte immediately after the star run is a space. Because of the `trim_end()`, `"*** "` (three stars, one trailing space) collapses to `"***"` and hits branch (a), producing a heading at level 3 with EMPTY content. A line like `**bold**` is NOT a heading (byte after the star run is `b`). Leading whitespace is never stripped, so an indented `  *** Foo` is not a heading either — it falls through to the drawer branches and is discarded.

**Why it matters**: `ACME.org` contains 8 such trailing-space empty headings (lines 2336, 2977, 3160, 3507, 3508, 3577, 4017, 4088) and `ACME.org.bak2.org` contains 5. A TypeScript port using the obvious `/^(\*+)\s+(.*)$/` will not match them. Each missed heading is silently deleted AND, worse, every descendant of it reparents to the nearest preceding surviving heading, so an entire subtree of user content silently jumps to a different parent on the very first load.

### R2. `parse_created_value` accepts four input shapes and returns None for everything else

**Rust**: `parse_created_value, lines 1543-1577`

Input is `raw.trim()`ed first. (1) If it strips as `[...]`, the inside is split on whitespace: exactly 3 tokens → `[date, dow, time]`, parsed as `%Y-%m-%d %H:%M` in UTC (the day-of-week token is discarded, never validated — `[2025-06-01 Xyz 12:00]` parses fine); exactly 2 tokens → `[date, dow]`, parsed as `%Y-%m-%d` then `.and_hms_opt(0,0,0)` → midnight UTC. Any other token count falls through. (2) If the bracket form did not return, `DateTime::parse_from_rfc3339(s)` is tried on the WHOLE trimmed string (so ISO 8601 with any offset works, converted to UTC). (3) Finally `s.parse::<i64>()` — a bare epoch-ms integer. Note this last branch accepts a leading `-` and any i64, with no range sanity check. Returns `None` for `"not a date"` and for `"[]"`. Timestamps are always interpreted and emitted in UTC — no local-timezone handling anywhere.

**Why it matters**: `workspace.org` (64 lines) and `ACME.org.bak.org` (236 lines) store `:CREATED:` as bare epoch ms. If the port only parses the bracket form, `block.created_at` becomes `None`, which `load_into_sqlite` (line 296) silently replaces with `now` — every block in those files gets today's creation date, and `prop_defs` are then re-ordered by `created_at` in `load_serialize_data` (line 930), reshuffling the entire Properties anchor. If the port uses `new Date(...)` without forcing UTC, every timestamp shifts by the machine's offset and round-trips stop being idempotent (dates drift one line per save).

### R3. `format_org_timestamp` always writes `[YYYY-MM-DD Www HH:MM]` in UTC, falling back to epoch 0 for unrepresentable values

**Rust**: `format_org_timestamp, lines 1531-1541`

`Utc.timestamp_millis_opt(epoch_ms).single()` — on ambiguity/out-of-range it `unwrap_or_else` to `timestamp_millis_opt(0)`, i.e. `[1970-01-01 Thu 00:00]`. Format string is `[%Y-%m-%d %a %H:%M]`; `%a` is the English three-letter abbreviation (Mon..Sun), and seconds are dropped entirely. Because seconds are dropped, a round-trip through the org file truncates `created_at` to minute precision — this is the intended lossy step and the reason `roundtrip_is_idempotent` passes.

**Why it matters**: A port using a locale-aware day name (`toLocaleDateString`) emits e.g. `Dom` or `Sun.` instead of `Sun`. The reader tolerates that (the dow token is discarded), so nothing breaks on reload, but every save rewrites 419 lines in ACME.org and the file diffs become unreadable. A port that keeps seconds breaks idempotence outright: parse drops them, the next save writes a different value, and the file churns forever.

### R4. `resolve_drawer_key` tries exactly three forms, in a fixed order, with early returns that prevent fallthrough

**Rust**: `resolve_drawer_key, lines 1802-1830`

(1) If the key starts with `prop@`, the remainder must be a key in `prop_def_ids` — if it is, return it; **if not, return None immediately** (no attempt to treat `prop@x` as a slug). (2) Otherwise, `key.rsplit_once('@')` — note RSPLIT, so `a@b@c` splits into slug `a@b` and prefix `c`. If the slug is in `slug_to_ids`, scan its ids in vector order and return the first whose id `starts_with(id_prefix)` — a prefix match, not an equality check, so a 1-char suffix can resolve. **If the key contained an `@` at all, return None on failure** — it never falls through to the plain-slug branch. (3) Plain slug: look up `slug_to_ids`; accept ONLY if exactly one id maps to that slug. Ambiguity (two property defs sharing a slug) resolves to None, not to an arbitrary pick. Unresolved keys are not an error: the caller (line 371-380) sets `property_id = NULL`, `source = "adhoc"`, and uses the raw key verbatim as the display key.

**Why it matters**: `workspace.org` has 51 `prop@uuid` drawer lines and `ACME.org.bak.org` has 433. Miss branch (1) and every one of those property values detaches from its definition: it becomes an ad-hoc property whose key is literally the string `prop@a1000000-…`, which the writer then emits verbatim (see the ad-hoc-key rule below), permanently baking the UUID into the file as a user-visible property name and severing the tag→property binding. Getting the `rsplit_once` direction wrong breaks any property whose name slugs to something containing `@`.

### R5. `slugify_property_name` is ASCII-only and returns None for names that produce an empty slug

**Rust**: `slugify_property_name, lines 1579-1603`

Iterates `name.trim().chars()`. Each char is `to_ascii_lowercase()`d (a no-op on non-ASCII). Kept verbatim: `[a-z0-9]` and `-`. Collapsed to a single `_`: literal `_`, any whitespace, any ASCII punctuation, and **any non-ASCII char**. The underscore is only pushed when `!prev_underscore && !out.is_empty()`, so leading separators produce nothing. Trailing `_` are popped in a `while` loop. Empty result → `None`. Consequences: `"Date of Birth"` → `date_of_birth`, `"Phone #"` → `phone` (trailing `_` popped), `"foo / bar"` → `foo_bar` (the space-slash-space run collapses to ONE underscore, not three), `"end-date"` → `end-date`, `"日付"` → `None`, `"Label A"` → `label_a`.

**Why it matters**: `ACME.org` has a property literally named `Label A` whose drawer key is `:label_a:` (8 occurrences). A port that collapses each separator char to its own underscore yields `label__a` (or `foo___bar`), which `resolve_drawer_key`'s plain-slug lookup then fails to match — those 8 values silently become ad-hoc and detach from the `Label A` definition, disappearing from the tag's property panel. Getting the non-ASCII rule wrong (JS `toLowerCase()` handles Unicode) turns `日付` into a slug instead of `None`, which changes the drawer key from `prop@<uuid>` to something else and orphans the values.

### R6. `property_drawer_key` picks between three output forms using a collision index built over ALL property definitions

**Rust**: `property_drawer_key 1776-1795, build_property_slug_index 1763-1773`

`build_property_slug_index` maps slug → list of def ids, skipping defs whose name doesn't slug. Then: name doesn't slug → `prop@<full uuid>`; slug collides (list length > 1) → `<slug>@<first 8 chars of the def id>` using `&id[..8.min(len)]`; otherwise → the bare slug. Collision is global across the whole Properties anchor, not per-tag — adding a second property named `Role` retroactively changes the drawer key of the existing `role` on every block in the file. The 8-char prefix is a byte slice; it is only safe because def ids are UUIDs.

**Why it matters**: If the port doesn't rebuild the collision index before writing, two same-named properties both serialize as `:role:`, and on the next load `resolve_drawer_key`'s plain-slug branch sees an ambiguous slug and returns None for BOTH — every value of both properties silently becomes ad-hoc and detaches from its definition, across the entire file, in one save.

### R7. `walk_link` is a depth-counting state machine over raw bytes that only recognises the `[[id:` prefix

**Rust**: `walk_link, lines 1839-1871`

Precondition: `bytes[start..]` must start with `[[id:` (5 bytes), else None. `id_search_start = start + 5`. The UUID ends at the FIRST `]` at or after `id_search_start` (via `.iter().position()`); if there is none, None. The byte right after that `]` must be `[`, else None — so `[[id:x]]` (no label bracket) is rejected. `label_start = id_end_abs + 2`. Then `depth = 1`, `j = label_start`, loop while `j < len`: if `bytes[j..]` starts with `[[id:` → `depth += 1; j += 5`; else if `bytes[j] == ']' && bytes[j+1] == ']'` → if `depth == 1` return `(id_search_start, label_start, j)`, else `depth -= 1; j += 2`; else `j += 1`. Falling off the end returns None (unbalanced). Critical asymmetries: the depth counter only increments on `[[id:` — a bare `[[` or a `[[ref:` inside a label does NOT increment, and a lone `]` does not decrement. Returned values are BYTE offsets: `(uuid_start, label_start, label_end_exclusive)`; the caller reconstructs the uuid as `bytes[id_search_start..label_start - 2]` and the consumed length as `label_end + 2`.

**Why it matters**: This is the only balanced-bracket walker; `parse_org_link`, `flatten_org_label` and (indirectly) every clone-link heading depend on it. A regex-based port (`/\[\[id:([^\]]+)\]\[(.*?)\]\]/`) is non-equivalent on nested links: it stops at the INNER `]]`, so `[[id:outer][1:1 with [[id:inner][Bruno]]]]` parses as a link to `outer` with label `1:1 with [[id:inner][Bruno`, and the trailing `]]` becomes stray prose — which makes `parse_org_link` reject the heading as non-sole-link, turning a clone placement into a brand-new duplicate block with garbage content. The module's own test `nested_label_is_flattened` exists because this happened.

### R8. `flatten_org_label` recursively collapses links to labels and returns the input verbatim on any failure

**Rust**: `flatten_org_label, lines 1874-1898`

Inner `walk` scans byte-by-byte. On finding `[[id:` at `i`, it calls `walk_link`; if that succeeds it flushes `bytes[text_start..i]` to the output, RECURSES into the label slice `bytes[label_start..label_end]` (so nested links flatten too), then sets `i = label_end + 2` and `text_start = i`. If `walk_link` fails (unbalanced), the `[[id:` is NOT skipped — `i += 1` and the characters are emitted literally as part of the surrounding text. After the loop the tail `bytes[text_start..]` is flushed. Finally `String::from_utf8(out).unwrap_or_else(|_| s.to_string())` — an invalid-UTF-8 result silently yields the ORIGINAL string, never an error. Surrounding text is preserved: `"before [[id:abc][mid]] after"` → `"before mid after"`. Unbalanced `"[[id:abc][unclosed"` → returned unchanged.

**Why it matters**: This is the `[[` writer-side label sanitizer (line 977 and 1149/1158): clone-link headings and property ref values are written as `[[id:UUID][flatten_org_label(content)]]`. If the port emits a raw label containing `]]`, the next parse mis-terminates the link and the block content after that point is lost. If the port throws on unbalanced input instead of returning verbatim, a single hand-edited malformed link in the org file aborts the whole load.

### R9. `parse_org_link` requires a PURE link — anything after the closing `]]` rejects it

**Rust**: `parse_org_link, lines 1909-1921`

`s.trim()` first. `walk_link(bytes, 0)` — so the link must start at offset 0 of the trimmed string. After the outermost `]]`, `s[trail..].trim()` must be empty. UUID = `bytes[id_search_start..label_start - 2]`, label = `flatten_org_label(bytes[label_start..label_end])`. Empty label is accepted (`label_start == label_end`). Returns `(uuid, flattened_label)`. Both `str::from_utf8(...).ok()?` calls silently return None on invalid UTF-8 rather than erroring.

**Why it matters**: The pure-link requirement is the ONLY thing distinguishing a clone placement from a content block that mentions another block. A heading `***** [[id:UUID][Name]] sent me a recording` must stay a real block. A port that accepts a leading link with trailing prose converts that heading into a placement of `UUID` and **deletes the block along with its content and all its children** (the clone-link branch at 263-289 `continue`s without pushing onto the parent stack, so children reparent upward too).

### R10. `parse_sole_placement_heading` handles `[[id:` via parse_org_link and `[[ref:` via a duplicated hand-rolled walker with different depth arithmetic

**Rust**: `parse_sole_placement_heading, lines 1926-1972`

Tries `parse_org_link` first → `(uuid, label, is_reference=false)`. Otherwise requires the trimmed string to start with `[[ref:` (6 bytes), `id_search_start = 6`, same first-`]`-then-must-be-`[` logic, `label_start = id_end_abs + 2`. Its depth loop differs from `walk_link`: it increments on EITHER `[[id:` or `[[ref:`, advancing 6 for `ref` and 5 for `id`. On `depth == 1` at a `]]` it checks `trimmed[trail..].trim().is_empty()` (pure-link requirement) before returning `(uuid, flatten_org_label(raw_label), true)`. Note the label is flattened with `flatten_org_label`, which only understands `[[id:` — a nested `[[ref:` inside a label survives as literal text.

**Why it matters**: The `ref:` vs `id:` distinction is how `placements.is_reference` survives a reload; `ACME.org` has 16 live `[[ref:` headings. Miss it and every @mention/drag clone silently downgrades to a categorization clone (`is_reference = 0`) on first load, and the reify-on-child-add rule misbehaves. Reusing one walker for both prefixes is fine ONLY if the prefix length is chosen per-match as here — a fixed `+= 5` on a `[[ref:` would land mid-token and lose the depth count.

### R11. `extract_inline_links` is a DIFFERENT, non-nesting, non-balanced scanner than walk_link

**Rust**: `extract_inline_links, lines 2062-2081`

Loops on `rest.find("[[id:")`. uuid = up to the first `]` after the prefix (`break` out of the whole loop if absent). The next char must be `[`, else `rest = after_uuid; continue` (skips this candidate, does NOT advance past the `[[id:` — it advances to just after the uuid's `]`). Label = up to the FIRST `]` in the label part (`break` if absent) — **no depth counting**. Then `rest = &label_part[close_label + 1..]`. Consequences on a nested link `[[id:outer][1:1 with [[id:inner][Bruno]]]]`: the first match yields `(outer, "1:1 with [[id:inner")` — the label is the raw text up to the inner link's uuid-closing bracket — and scanning resumes AFTER that bracket, so the inner link's `[Bruno]]]]` tail is scanned next and `[[id:` is not found, yielding only one pair. Nested labels are therefore NOT flattened here; they are truncated. This function is only used by the resurrection pass (line 546) where labels are stub content, so the truncation is tolerated, not correct.

**Why it matters**: The port must reproduce the LOOSE behaviour here, not substitute the strict walker. Resurrection creates a Library block for every uuid this returns; using `walk_link` semantics instead would return the outer uuid with a clean label but would ALSO surface the inner uuid on the recursion — changing which stubs get created and which get a Library placement. Over-resurrecting puts phantom entries in the user's Library; under-resurrecting makes existing pills click through to a blank page.

### R12. `parse_property_values` splits one drawer line into (label, ref_id) pairs, consuming links left-to-right and dumping the remainder as a single text value

**Rust**: `parse_property_values, lines 2083-2120`

`raw.trim()`, then loop while non-empty. If the string starts with `[[id:`: find the first `]` (uuid), require `[` next, find the first `]` in the label part. `consumed_len = 5 + bracket + 1 + 1 + end + 1 + 1` (prefix + uuid + `]` + `[` + label + `]` + `]`). Push `(label, Some(uuid))`, then `s = s[consumed_len..].trim_start()` and continue — this is what makes the legacy space-joined form `:role: [[id:X][A]] [[id:Y][B]]` yield two values. If the `[[id:` shape is malformed at any step, push `(whole remaining string, None)` and BREAK. If the string does not start with `[[id:`, push `(whole string, None)` and BREAK. So free text is never tokenized — `"In Progress"` stays one value, and text followed by a link (`"foo [[id:X][A]]"`) yields ONE value whose text is the entire raw string, link markup included. Empty labels are accepted: `[[id:uuid][]]` → `("", Some(uuid))`.

**Why it matters**: `ACME.org.bak.org` has 32 space-joined multi-ref lines and both bak2 and pre-schema-recover have 28 each. Miss the loop and only the first value of each multi-value property survives — the rest are silently deleted on the next save, since the writer re-emits from `block_property_values`. Also: `ACME.org` has 16 `[[id:uuid][]]` empty-label values (e.g. `:country:` at lines 249/299/336). A port that treats an empty label as a parse failure would push the raw `[[id:…][]]` markup as the value TEXT, and the writer would then double-wrap it into `[[id:new-uuid][[[id:old][]]]]` — corrupting the file irreversibly on one save.

### R13. Multiple drawer lines with the same key are merged into one property before parsing; identical (label, ref_id) pairs are then deduplicated

**Rust**: `load_into_sqlite, lines 342-395`

A `key_index: HashMap<String, usize>` groups `block.properties` entries by key in FIRST-SEEN order, `extend`ing each subsequent line's parsed values onto the first occurrence's vector. Then a `HashSet<(String, Option<String>)>` filter keeps only the first occurrence of each identical pair — so `:role: [[id:Y][L]]` twice collapses to one value, but `:role: L` and `:role: [[id:Y][L]]` are distinct pairs and both survive. Positions are then assigned by enumerate index (0, 1, 2…) AFTER dedup.

**Why it matters**: Without the merge, a UNIQUE constraint on (property_id, position) silently drops every value after the first — the comment at 348-350 says so explicitly. Without the dedup, historical corruption (`:prop@X: [[id:Y][L]] [[id:Y][L]]`, written by older builds) resurfaces as visible duplicate chips in the property panel, and the duplicates multiply on each save.

### R14. Every property value without a `ref_block_id` gets a freshly-created backing block placed under Library

**Rust**: `load_into_sqlite, lines 414-443`

For each `(val, ref_id)` at position `pos`: if `ref_id` is None, a new UUID block is INSERTed with `content = val` and a placement under LIBRARY_BLOCK_ID at position `format!("z{}", &new_block_id[..4])`. The value row then always carries a non-null `ref_block_id`. This is why the test `multi_text_property_with_spaces_roundtrip` asserts the output is `[[id:UUID][In Progress]]` rather than raw text — plain-text property values are a one-way door: after one load+save they are links.

**Why it matters**: This is the single most destructive rule to get wrong in a port, because it MUTATES the file on a pure read. A port that skips it leaves `ref_block_id` NULL, the writer's `None` branch (line 979) emits the raw value, and the property panel renders nothing (the UI expects an outline item per value). A port that runs it with a different position scheme spams the Library. Note also the position `z<4 hex chars>` is NOT a valid fractional index for the JS `fractional-indexing` library (prefix `z` implies 26 digits) and is not collision-free — this is pre-existing debt the port should not faithfully replicate without flagging it.

### R15. Ad-hoc property keys (unresolvable to a definition) are written back VERBATIM, unslugified

**Rust**: `load_serialize_data 6b, lines 957-966 (`None => key`); parse's reserved-key filter, lines 2390-2399`

When `block_properties.property_id` is NULL, the serialized drawer key is the stored `key` column exactly as-is, with no slugify and no validation. On the read side, the generic drawer branch takes `t.strip_prefix(':')` then `rest.find(':')` — the key is everything up to the FIRST subsequent colon, and the line is kept only if the key is non-empty and not in `RESERVED_KEYS` (an exact, case-SENSITIVE match).

**Why it matters**: `ACME.org` has 5 live ad-hoc keys with no backing definition (`:test-prop:` L589, `:file:` L2860, `:date:` L2861, `:due:` L2882, `:what-more:` L2941). Because the writer is verbatim, an ad-hoc key containing a space or colon would emit a drawer line the reader re-parses differently (key truncated at the first colon, or key containing a space), and an ad-hoc key literally named `ID` or `CREATED` would emit `:ID: <value>` INSIDE the block's own drawer — silently overwriting the block's identity on the next load and detaching every inline link pointing at it. The port must reproduce the verbatim write (to not churn these 5 lines) while being aware this is an unguarded corruption path.

### R16. RESERVED_KEYS filtering is case-sensitive and applies only to the generic drawer branch

**Rust**: `RESERVED_KEYS const line 77; parse lines 2352-2399`

`RESERVED_KEYS = [ID, CREATED, SCHEMA_KEYS, SCHEMA, TYPE, MULTI, KIND, QUERY, TEMPLATE_TAG, TEMPLATE_SOURCE]`. The parser checks the specific prefixes (`:ID:`, `:CREATED:`, `:SCHEMA_KEYS:`, `:SCHEMA:`, `:TYPE:`, `:MULTI:`, `:KIND:`, `:QUERY:`, `:TEMPLATE_TAG:`, `:TEMPLATE_SOURCE:`) in an if/else-if chain FIRST, all case-sensitive and all uppercase. Only if none match does it fall to the generic `starts_with(':')` branch, which re-checks `RESERVED_KEYS.contains(&key)` — redundant in practice but load-bearing for keys like `ID` reaching the generic branch via a differently-shaped line. Because `slugify_property_name` lowercases, a user property named `Type`, `Kind` or `Query` serializes as `:type:` / `:kind:` / `:query:`, which does NOT match any uppercase prefix and does NOT match the case-sensitive RESERVED_KEYS check — so it round-trips correctly as a user property. The collision is only dangerous through the verbatim ad-hoc path above.

**Why it matters**: A port that lowercases both sides of the reserved-key comparison would silently DELETE every value of a user property named `Type`, `Kind`, `Status`→no, `Query`, `Multi`, or `Created` — the drawer line is dropped at parse and never re-emitted. Conversely a port that forgets the check entirely would ingest `:TYPE: text` on a property definition as a user property named `TYPE`, producing a phantom property chip on every property definition block.

### R17. `parse_heading_tags` splits trailing `  :tag1:tag2:` only on a two-space-colon boundary, with a Unicode-alphanumeric character class

**Rust**: `parse_heading_tags, lines 2165-2188`

`text.trim_end()`, then `rfind("  :")` (TWO spaces then colon) — the LAST such occurrence. The candidate slice starts at `idx + 2` (i.e. at the colon). It must start with `:`, end with `:`, and be longer than 2 chars. The inner string (colons stripped from both ends) is `split(':')`; each token is kept only if non-empty and every char satisfies `c.is_alphanumeric() || c == '_' || c == '-'` — `is_alphanumeric` is the UNICODE predicate, so `reunião`, `Ficções` and CJK tag names are valid. If the filtered tag list is empty, the whole thing is treated as content (no split). Content is `text[..idx].trim_end()`. The writer emits `format!("  :{}:", t.join(":"))` with tags sorted ASC by the SQL `ORDER BY block_id, tag ASC`.

**Why it matters**: `workspace.org` has three headings tagged `:reunião:` (lines 214, 333, 340). A port using `/[A-Za-z0-9_-]+/` or `\w` (ASCII-only in most JS regex modes without `u`) rejects `reunião` → the tag list is empty → the whole `  :reunião:` string stays in the heading CONTENT, so the block loses its tag (and with it its tag-derived properties and its Library citizenship backfill) while gaining visible `:reunião:` junk in its title. Using single-space matching instead of `"  :"` would mis-split any heading containing a time like `10:30` preceded by a space.

### R18. Legacy top-level `* Properties` / `* Tags` sections are recognised only by exact content at level 1 with no :ID:

**Rust**: `load_property_definitions 1372-1376, load_tag_properties 1412-1417, third-pass skip 222-229`

Three independent checks, all identical in shape: `block.level == 1 && block.content == "Properties" (or "Tags") && block.id.is_none()`. Exact string, case-sensitive, no trimming beyond what parse already did, no tag suffix allowed. The modern path finds the anchors by well-known ID (`…005` / `…004`) at ANY nesting level. In the third pass, a matched legacy section sets `skip_children_level = Some(1)` so its children are not materialised as ordinary blocks.

**Why it matters**: NOT LIVE in any of the five files checked — all of them place the anchors at level 2 (`** Tags`, `** Properties`) with the well-known IDs, so this branch is purely defensive. A port may implement it cheaply; omitting it risks only a hypothetical very-old file. But the ID-based anchor detection it sits next to is absolutely live and must work at any level.

### R19. `load_tag_properties` reads three generations of tag→property binding, in priority order, and auto-creates missing property definitions for the oldest one

**Rust**: `load_tag_properties, lines 1400-1512`

Section entry is by anchor ID `…004` or legacy `* Tags`; `tags_level` is recorded and the section exits at the first block with `level <= tags_level`. At `level == tags_level + 1` (a tag block): `current_tag = block.content`, `position = 0`, then (a) if `schema_ids` (from the `:SCHEMA:` drawer, space-separated UUIDs) is non-empty, insert each and `continue`; (b) else if `schema_keys` (from `:SCHEMA_KEYS:`, COMMA-separated names) is non-empty, resolve each name to a property def by `SELECT pd.id … WHERE b.content = ?` and — on failure — silently CREATE a new block + Library-less placement under the Properties anchor at position `format!("a{}", position)` + a `property_definitions` row with type `text`, multi `1`; also mirror into the legacy `tag_schemas` table if it exists. At `level == tags_level + 2`: if the heading parses as a pure `[[id:…][…]]` link, insert `(tag, uuid, position)` — this is the pre-Stage-2 sole-link form. Tag names are matched by CONTENT STRING, not id, throughout.

**Why it matters**: The sole-link form (c) is LIVE and pervasive: `workspace.org` has ~40 such bindings, `ACME.org.bak.org` and `ACME.org.bak2.org` have ~70 and ~100. Miss it and every tag loses its entire property schema on load; the writer then emits no `:SCHEMA:` drawer, so the bindings are gone from disk on the next save — which is visibly what happened to produce `ACME.org.pre-schema-recover.bak` (its Tags section has bare tag names and zero bindings) and why today's `ACME.org` has only ONE `:SCHEMA:` line left. The `:SCHEMA_KEYS:` branch (b) is NOT live in any file, but its auto-creation fallback is the pattern to copy if implemented. Note the `position` in the `format!("a{}", position)` is a raw counter, so position 10+ yields `a10` which sorts before `a2` — pre-existing ordering debt.

### R20. Pre-Stage-2 sole-link schema children are suppressed from the block tree, not just read twice

**Rust**: `load_into_sqlite, lines 197-259 (tags_subtree_level tracking) and 254-259`

When a block's id equals TAGS_BLOCK_ID, `tags_subtree_level = Some(block.level)`; it clears when a later block has `level <= that`. While inside that subtree, any block with `id.is_none()` whose content is a sole placement heading is `continue`d — no block row, no placement. Everything else under Tags parses normally (tag blocks now host real template children). Note the Properties anchor is handled oppositely: `is_special_anchor` sets `skip_children_level` AFTER the anchor itself is written (line 449), so ALL its children are skipped in the third pass and only `load_property_definitions` materialises them.

**Why it matters**: Without the suppression, `workspace.org`'s 40 `**** [[id:prop][name]]` lines each become a placement clone of a property-definition block under the tag block — which renders in the UI as bogus 'template content' on every tag, and the writer's `prop_def_ids.contains` skip at line 1294 only partially cleans it up. The test `legacy_sole_link_tag_schema_loads` asserts `placement_count == 0` for exactly this.

### R21. Lazy IDs: a heading with no :ID: gets a fresh random UUID on every single load

**Rust**: `load_into_sqlite, lines 291-294`

`block.id.clone().unwrap_or_else(|| uuid::Uuid::new_v4().to_string())`. Combined with the writer's `needs_drawer` predicate (lines 1180-1235: anchor OR linked OR cloned OR has tags OR has props OR has kind OR is_wrapper OR has template_tag OR has template_source OR is_a_template_source), this means plain blocks deliberately have unstable identity across loads. The parse side accepts a `:PROPERTIES:` drawer that contains NO `:ID:` at all — `ACME.org` line 3699 is exactly this (a `:SCHEMA:`-only drawer on the `album` tag block).

**Why it matters**: This is the core design rule from CLAUDE.md. A port that assigns and persists IDs 'for safety' makes the org file unreadable and triples its size. A port that treats a drawer without `:ID:` as malformed loses the `album` tag's `:SCHEMA:` binding — the last surviving schema in the live file.

### R22. Duplicate :ID: values are silently merged by UPSERT, and duplicate (block_id, parent_id) placements are collapsed at end of load

**Rust**: `INSERT … ON CONFLICT(id) DO UPDATE, lines 297-308; placement dedup, lines 722-729`

Two headings sharing an `:ID:` produce one block row whose content/kind/template fields come from the LAST occurrence (`excluded.*`), while `created_at` is NOT overwritten (it is only in the INSERT column list, not the DO UPDATE SET). Each occurrence still inserts its own placement, so the block legitimately appears under two parents. At the end, placements are deduped by `(block_id, parent_id)` keeping `MIN(rowid)` — so two headings with the same ID under the SAME parent collapse to one, while under different parents both survive and the block becomes a clone.

**Why it matters**: `ACME.org.bak.org` contains 14 duplicated `:ID:` values (b10000…09, …0b, …0c, f20000…06, and f50000…01 through …0a). A port that keys blocks by a Map without last-write-wins semantics, or that throws on duplicate primary key, cannot load that file at all. A port that skips the placement dedup makes the block render twice in the outline with duplicate React keys — the comment at 715-721 says this is exactly the observed symptom.

### R23. Content before the first heading, and any line inside a drawer that isn't recognised, is silently discarded

> **Changed 2026-09-26 (O6, `docs/plans/o6-block-notes.md`)**: a non-heading line under a heading, outside its drawer, is now the block's note and round-trips. Content before the first heading, and unrecognised lines inside a drawer, are still discarded as described below.

> **Changed 2026-09-28 (`docs/plans/emacs-org-file.md`, changes 1–3)**: content before the first heading is the file's preamble, kept in `org_preamble` and written back first. An indented `:PROPERTIES:` directly under the heading (or its planning line) opens the drawer, and its lines are read without the indent; one anywhere else is note text. `:END:` closes only the property drawer, so another drawer's `:END:` stays in the note. `SCHEDULED:` and `DEADLINE:` on the planning line are kept in `blocks.planning` and written after `CLOSED:`.

**Rust**: `parse, lines 2237-2404 (`has_block` guard) and the drawer if/else chain`

`has_block` starts false; the first push only happens when a second heading is seen, and the final push at 2402 is guarded by `has_block`. So any prologue (`#+TITLE:`, file-local variables, free text) before the first `*` heading is read and thrown away. Inside a drawer, a line that starts with `:` but has no second `:` is dropped; a line that doesn't start with `:` is dropped. `:PROPERTIES:` and `:END:` are matched by EXACT equality on the trim_end'ed line — an indented drawer marker (Emacs's own default in some configs) is not recognised, which silently turns the whole drawer into discarded text and strips the block's ID, tags, and properties. A missing `:END:` leaves `in_props = true` until the next heading resets it, so every subsequent non-heading line is interpreted as a drawer entry until then.

**Why it matters**: None of the five real files has a prologue or an indented drawer (verified: 0 non-heading non-drawer lines, 0 indented drawer markers in all of them), so this is not currently destroying data — but it means the org file is NOT safe to hand-edit in Emacs with default drawer indentation, and a port must reproduce the exact-equality behaviour or round-trips will differ. A missing `:END:` is self-limiting (the next heading resets `in_props`), so the blast radius is one block's drawer.

### R24. A sole-link heading at level 1 (no parent) is discarded entirely

**Rust**: `load_into_sqlite, lines 263-289`

The clone-link branch only inserts a placement `if let Some(pid) = parent_id`. At level 1, `parent_id` is `None` (line 242), so the heading produces nothing at all — no block, no placement — and then `continue`s without pushing onto the parent stack, so any children of that heading reparent to whatever was last on the stack.

**Why it matters**: Not live (no level-1 sole-link headings in any file), but a port must match the `continue`: pushing the clone onto the parent stack instead would capture the following siblings as children of a block that doesn't exist in the tree.

### R25. The wrapper rule: a heading whose content is a pure link BUT which has local children must carry an :ID: drawer

**Rust**: `write_block_mem, lines 1187-1194 (`is_wrapper`) and the reader's branch at 263`

`is_wrapper = has_local_children && parse_org_link(content).is_some()`. It is one of the ten `needs_drawer` disjuncts. On the read side the drawer is what routes the heading away from the sole-link placement branch (which is gated on `block.id.is_none()`) into the real-block branch, so its children attach to it rather than being discarded.

**Why it matters**: Drop `is_wrapper` from the writer and the next load silently deletes every child of every such wrapper — the test `wrapper_with_children_round_trips` asserts both the drawer and the child ordering, and asserts byte-identical idempotence on the second pass.

### R26. Empty calendar subtrees are pruned on serialize, by depth, with five escape hatches

**Rust**: `is_empty_calendar_subtree 1095-1115; depth threading in write_block_mem 1128-1132 and 1313-1321`

`calendar_depth` is `Some(1)` for children of DAYS_BLOCK_ID, incremented while `d < 3`, and `None` thereafter (so a day's children are ordinary content). A node at depth 1..=3 is skipped entirely if `is_empty_calendar_subtree` returns true: that returns false (keep) if the id is in `linked_ids`, or in `cloned_canonical`, or has any tag, or has any property; returns true (drop) if it has no children at all; at depth >= 3 returns `children.is_empty()`; otherwise recurses on all children with depth+1.

**Why it matters**: Not a compat branch but a silent deletion path. A port that prunes too eagerly (e.g. ignoring the `linked_ids` check) deletes a day node that an inline pill points at, and the resurrection pass then recreates it as a Library citizen — the day silently migrates out of the calendar into the Library on one save.

### R27. Canonical placement selection drives which copy gets full content and which becomes a link

**Rust**: `load_serialize_data step 7, lines 997-1020; write_block_mem 1137-1161`

All non-trashed placements with a non-null parent are read `ORDER BY rowid ASC` and grouped by block. Only blocks with more than one placement enter `cloned_canonical`, mapped to the FIRST parent in rowid order. At write time, if the current `parent_id` differs from the canonical parent and the block is not an anchor, a single `<stars> [[id|ref:UUID][flattened label]]` line is emitted and the recursion STOPS (children are not written under the non-canonical placement). The `ref` form is chosen iff `(block_id, parent_id)` is in `reference_placements` (`is_reference = 1`).

**Why it matters**: Rowid order is insertion order, which on a fresh load is document order in the file — so the port must preserve insertion order of placements or the canonical copy moves, relocating a block's full content (and all its children) to a different place in the file on every save. Emitting full content at every placement (the pre-fix behaviour described at 988-996) bloats the file geometrically across saves for nested clones.

### R28. Eleven distinct post-load repair passes mutate the database after parsing, several of them destructive

**Rust**: `load_into_sqlite, lines 454-729`

In order: (1) 457 — DELETE from trash any id that appeared as a heading (the org file overrides the trash record). (2) 471 — NULL out `template_tag` where `template_source_id IS NULL` (orphan template self-heal). (3) 486 — INSERT INTO trash every block with a `template_tag`, empty content, exactly one placement, no live children, and no inbound property-value reference. (4) 519 — call `sync_tag_template` for every distinct tag (broadcasts template subtrees onto tagged blocks; this is the one place the loader calls OUT of the module). (5) 538-599 — resurrect stubs for uuids mentioned in `[[id:` inline links (with a Library placement, UNLESS the uuid is in the pre-load `trashed_set`) and for property-value `ref_block_id`s (never with a Library placement). (6) 606 — DELETE from trash anything still referenced by a property value. (7) 616 — DELETE from trash anything with no matching block. (8) 623-648 — bulk-insert empty `block_properties` rows for every (tagged block × tag property) pair that lacks one. (9) 662-713 — backfill a Library placement for every tagged non-anchor non-trashed block that lacks one. (10) 722 — collapse duplicate (block_id, parent_id) placements. (11) 736-744 — rebuild the `blocks_fts` index if the table exists.

**Why it matters**: Pass (3) DELETES user-visible blocks during what looks like a read. Pass (5)'s `trashed_set` snapshot (taken at line 112, BEFORE the trash table is modified) is what stops pill-resurrection from un-deleting Library entries — the comment at 107-111 records that as a shipped bug. Pass (9) is the only thing that makes a heading tagged by hand in Emacs reachable from the Library. A port that implements the parse but skips these passes produces a database that looks right on first load and then diverges: orphan pills click through to blank pages, tagged blocks vanish from the Library, and empty template ghosts accumulate on every tagged block.

### R29. Every error in the load path that is not a schema violation is swallowed

**Rust**: `throughout: .unwrap_or(0) at 143/569/700/741, .filter_map(|r| r.ok()) at 115/160/169/186/515/636/690/934/1007/1035, .unwrap_or(prop_id) at 409-413, .unwrap_or_else(|_| …) at 1533/1897/2123-ish, let _ = conn.execute at 1467/1473/1479`

Table-existence probes default to 0 (feature absent). Every `query_map` iteration drops individual failed rows via `filter_map(.ok())` rather than propagating. The `block_properties` id re-read at 409 falls back to the freshly-generated uuid if the SELECT fails, which can silently orphan the value rows that follow. The SCHEMA_KEYS auto-create path uses `let _ = conn.execute(...)` three times, ignoring failures entirely. `flatten_org_label` returns the input on invalid UTF-8. `format_org_timestamp` returns epoch 0 on an unrepresentable timestamp. `parse_created_value` returns None on garbage, which becomes `now`. `sync()` (84-90) is the only place that converts errors to strings, and it writes to `path.with_extension("org.tmp")` then renames — note `with_extension` REPLACES the existing extension, so `ACME.org` → `ACME.org.tmp` (correct here) but a workspace file named `notes.backup.org` would tmp to `notes.backup.org.tmp` and a file with no extension would gain one.

**Why it matters**: The port must decide these deliberately rather than inheriting exceptions. If the TS port throws where Rust swallows, one malformed row aborts the entire load and the user sees an empty workspace — but their org file is intact, so it is recoverable. If the port swallows where Rust propagates (the `?` on the outer `conn.execute` calls), a failed write inside the transaction goes unnoticed and COMMIT persists a half-loaded state, which the next `sync()` then writes back over the good org file. That is the unrecoverable direction, and it is the one to guard.

### R30. `index_to_key` uses a bucketed decimal fractional-index format that must match the JS `fractional-indexing` package

**Rust**: `index_to_key, lines 2122-2145`

Prefix letter advances `a`,`b`,`c`… with digit count 1,2,3…; bucket sizes are 10, 100, 1000… and are consumed cumulatively. So 0→`a0`, 9→`a9`, 10→`b00`, 15→`b05`, 109→`b99`, 110→`c000`, 1109→`c999`, 1110→`d0000`. Asserts (panics) if the prefix index would exceed 25. The keys are strictly lexicographically sorted across the whole range — the test `strictly_sorted` checks 0..1500. The comment at 2129-2131 records that an earlier implementation emitted `b0`..`b9` which the JS library rejects as malformed.

**Why it matters**: Sibling order in the outline is `ORDER BY position`. Emit `b0` instead of `b00` and the JS `generateKeyBetween` throws when the user next tries to insert a block between two siblings — the insert silently fails or the new block lands at the wrong index. The two ad-hoc position formats elsewhere in this module (`z<4 hex>` at 428/580 and `a{position}` at 1477) already violate the format and are latent bugs the port should flag rather than faithfully clone.


## Data shapes

### OrgBlock

```ts
interface OrgBlock {
  level: number;              // count of leading '*', 1-based
  content: string;            // heading text with the tag suffix already stripped
  id: string | null;          // from :ID:, null when the drawer omits it or there is no drawer
  tags: string[];             // from the trailing '  :a:b:' suffix, in file order
  createdAt: number | null;   // epoch ms from parse_created_value, null on garbage/absent
  properties: Array<[string, string]>; // raw drawer key/value pairs, RESERVED_KEYS excluded, duplicates preserved in file order
  schemaKeys: string[];       // :SCHEMA_KEYS: comma-separated property NAMES (legacy)
  schemaIds: string[];        // :SCHEMA: whitespace-separated property-def UUIDs (current)
  propType: string | null;    // :TYPE:, property definitions only
  propMulti: boolean | null;  // :MULTI:, strict equality with the literal "true"
  kind: string | null;        // :KIND:, empty string coerced to null
  queryJson: string | null;   // :QUERY:, raw JSON string, never parsed here
  templateTag: string | null; // :TEMPLATE_TAG:
  templateSourceId: string | null; // :TEMPLATE_SOURCE:
}
```

`properties` MUST be an ordered list of pairs, not a map — repeated drawer keys are the current multi-value encoding and load_into_sqlite relies on seeing every line. A Record<string,string> silently keeps only the last value of each key.

### WalkLinkResult

```ts
// walk_link(bytes: Uint8Array, start: number): [uuidStart, labelStart, labelEnd] | null
type WalkLinkResult = [number, number, number] | null;
// uuid  = bytes.slice(uuidStart, labelStart - 2)
// label = bytes.slice(labelStart, labelEnd)
// next  = labelEnd + 2
```

All three numbers are BYTE offsets into the UTF-8 encoding, not UTF-16 code-unit offsets. In TypeScript, operate on a Uint8Array from TextEncoder (or prove every slice boundary is ASCII) — JS string indices are UTF-16 and will land mid-character on the 40 multibyte labels in ACME.org.

### ParsedPropertyValue

```ts
type ParsedPropertyValue = [displayText: string, refBlockId: string | null];
// parse_property_values(raw: string): ParsedPropertyValue[]
```

displayText may be the empty string (16 live `[[id:uuid][]]` cases in ACME.org). refBlockId is null only for free text, and load_into_sqlite then manufactures a backing block so the stored row always has one.

### PropertyDefTuple

```ts
type PropertyDef = [id: string, name: string, type: string, multi: 0 | 1, createdAt: number];
```

Ordered by `blocks.created_at ASC` in load_serialize_data — this ordering is what fixes the Properties anchor's child order in the output file, so any created_at drift reshuffles the whole section.

### SerializeData

```ts
interface SerializeData {
  blocks: Map<string, [content: string, createdAt: number]>;
  tags: Map<string, string[]>;              // sorted ASC by SQL
  children: Map<string, string[]>;          // parent -> child ids in position order
  linkedIds: Set<string>;                   // from [[id: scans + every non-null ref_block_id
  clonedCanonical: Map<string, string>;     // blockId -> canonical parentId, only for >1 placement
  referencePlacements: Set<string>;         // "blockId\0parentId" for is_reference = 1
  blockProps: Map<string, Array<[key: string, renderedValue: string]>>;
  propDefs: PropertyDef[];
  tagProps: Array<[tag: string, props: Array<[id: string, name: string]>]>;
  blockKinds: Map<string, string>;
  blockSearchQueries: Map<string, string>;
  templateTags: Map<string, string>;
  templateSources: Map<string, string>;
  isTemplateSource: Set<string>;            // targets of any template_source_id
}
```

`referencePlacements` is a HashSet<(String,String)> in Rust; a JS Set of objects will not work — key it with a delimiter that cannot occur in a UUID. `isTemplateSource` exists only to force a drawer (and therefore a stable :ID:) on blocks that other blocks point at; omitting it gives those blocks a fresh UUID each load and breaks the cascade-on-template-delete lookup.


## Traps

- Heading regex. `/^(\*+) (.*)$/` misses the 8 live headings in ACME.org that are `*** ` (stars + trailing space only). The Rust does `trim_end()` FIRST, then accepts `stars == t.len()` as a valid empty-content heading. Missing them deletes the heading and silently reparents its entire subtree.

- Byte vs UTF-16 offsets in walk_link. The function returns byte offsets and the module documents that this is safe only because the sentinels are ASCII. ACME.org has 40 multibyte link labels (`Reunião sobre coisas`, `Reflexão sobre as critiques`, `Bruno`). A JS port using String.indexOf/slice will produce offsets that disagree with the Rust for any label containing a non-ASCII char before a bracket — corrupting the label on flatten and breaking the pure-link check.

- Using one link parser for everything. There are THREE deliberately different scanners: `walk_link` (depth-counting, `[[id:` only), the `[[ref:` walker inside `parse_sole_placement_heading` (counts both prefixes, advances 6 vs 5), and `extract_inline_links` (no depth counting at all, truncates nested labels, and on a missing `[` advances past the uuid rather than past the prefix). Unifying them changes which blocks get resurrected and which headings are treated as clones.

- Treating the pure-link requirement as optional. `parse_org_link` rejects anything with trailing prose. A heading `***** [[id:UUID][Marta]] sent me a recording` is CONTENT. Accept it as a placement and the heading, its text, and all its children are deleted in one load — the module carries a regression test named after this exact bug.

- Space-joined multi-value drawer lines. `parse_property_values` LOOPS, consuming one `[[id:…][…]]` at a time and `trim_start`ing between them. 32 lines in ACME.org.bak.org and 28 each in the other two backups use this form. A port that parses only the first link drops every value after the first, and the writer (which re-emits from the database) makes the loss permanent on the next save.

- Repeated drawer keys. Org allows `:role:` twice and the current writer emits one line per value. A port that reads the drawer into a Record/Map keeps only the last value. The Rust explicitly groups by key across lines (lines 342-364) precisely to avoid a UNIQUE(property_id, position) violation silently dropping the rest.

- `prop@uuid` keys. 51 in workspace.org, 433 in ACME.org.bak.org. `resolve_drawer_key` checks this prefix FIRST and returns None immediately if the uuid is unknown — it never falls through to slug matching. Miss it and those 484 values become ad-hoc properties whose visible name is a raw UUID.

- Bare epoch-ms `:CREATED:`. 64 lines in workspace.org, 236 in ACME.org.bak.org, zero ISO 8601 anywhere. Miss the integer branch and every block in those files silently gets today's date (via the `unwrap_or(now)` at line 296), which also reshuffles the Properties anchor since prop_defs are ordered by created_at.

- Pre-Stage-2 sole-link tag schema (`**** [[id:prop][name]]` under a tag block). NOT mentioned in the module header, but live in workspace.org (~40), ACME.org.bak.org (~70) and ACME.org.bak2.org (~100). It requires TWO cooperating pieces: `load_tag_properties` must read it at `tags_level + 2`, AND the third pass must suppress it (lines 254-259) so it doesn't become a placement clone. Implement only the first and the UI fills with junk template rows; implement only the second and every tag loses its schema. The file `ACME.org.pre-schema-recover.bak` is the forensic record of this going wrong once already — its Tags section is bare tag names with zero bindings, and today's ACME.org has exactly one `:SCHEMA:` line left out of ~17 tags.

- Drawers with no `:ID:`. ACME.org line 3699 is a `:PROPERTIES:` drawer containing only `:SCHEMA:`. A port that requires `:ID:` inside a drawer, or that treats a drawer without one as malformed, loses the last surviving tag schema in the live file.

- Duplicate `:ID:` values. ACME.org.bak.org has 14. The Rust merges them by UPSERT (last content wins, created_at preserved from the first INSERT) and keeps one placement per distinct parent, deduping same-parent duplicates at the very end by MIN(rowid). A Map keyed by id without last-write-wins, or a hard failure on duplicate primary key, cannot load that file.

- Slug separator collapsing. Consecutive separators collapse to ONE underscore, and trailing underscores are popped. `"Label A"` → `label_a` (8 live lines in ACME.org), `"foo / bar"` → `foo_bar`, `"Phone #"` → `phone`. Per-char replacement gives `foo___bar` and `phone_`, which then fail the plain-slug lookup and silently detach those values from their definitions.

- Non-ASCII in slugify vs non-ASCII in tags. These go opposite ways. `slugify_property_name` treats every non-ASCII char as a separator and returns None if nothing ASCII survives (`日付` → None → `prop@uuid` drawer key). `parse_heading_tags` uses the UNICODE `is_alphanumeric`, so `reunião` IS a valid tag — three live headings in workspace.org depend on it. Applying the same character class to both loses one or the other.

- RESERVED_KEYS is case-SENSITIVE and the drawer-prefix checks are all uppercase. Because slugify lowercases, a user property named `Type` serializes as `:type:` and correctly round-trips as a user property. A port that lowercases both sides of the comparison silently deletes every value of any property named Type, Kind, Query, Multi, Schema, or Created.

- Ad-hoc keys are written back VERBATIM (load_serialize_data line 964, `None => key`) — not slugified, not validated. ACME.org has 5 live ones (`test-prop`, `file`, `date`, `due`, `what-more`). The port must keep the verbatim write to avoid churning those lines, while knowing that an ad-hoc key named `ID` would emit `:ID: value` inside the block's own drawer and destroy the block's identity on the next load.

- The load path MUTATES. `load_into_sqlite` is not a pure read: it creates Library blocks for every plain-text property value, trashes empty template ghosts, resurrects stubs for dangling pills, broadcasts tag templates, backfills Library placements for tagged blocks, and untrashes anything a property value still points at. Porting the parser without the eleven repair passes (lines 454-729) yields a database that looks correct on load one and drifts every load after.

- Idempotence is the acceptance test, not an optimisation. Several rules exist only to keep parse→serialize→parse byte-stable: seconds are dropped from timestamps, `is_wrapper` forces a drawer, canonical placement is chosen by rowid, prop_defs are ordered by created_at, tags are ORDER BY tag ASC, and free-text property values are converted to links on the first pass and stay links. Any deviation makes every save rewrite the file, which destroys the user's ability to diff or hand-edit it — and hides real corruption in the noise.

- Position/order-key formats. `index_to_key` must emit `a0`/`b00`/`c000` (letter + N digits, cumulative buckets), matching the JS `fractional-indexing` package; the earlier `b0` shape made `generateKeyBetween` throw. Note two places in this module already violate the format — `format!("z{}", &id[..4])` for auto-created property-value blocks (lines 428, 580) and `format!("a{}", position)` for SCHEMA_KEYS-created defs (line 1477, where position 10 sorts before position 2). Flag these rather than porting them faithfully.

- Error-handling direction. The Rust swallows almost everything on read (`filter_map(.ok())`, `unwrap_or`, `let _ =`) but propagates writes with `?` inside a transaction. Inverting this is the dangerous direction: if the port swallows a failed write, COMMIT persists a half-loaded database and the next `sync()` writes that truncated state back over the good org file. Throwing on a malformed row is survivable (empty workspace, file intact); silently committing a partial load is not.
