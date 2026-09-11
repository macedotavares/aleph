# A1 org spec — write-path

> Generated 2026-09-11 from `src-tauri/src/org/mod.rs`. Reference for the
> TypeScript port in `packages/org`. **Area**: Org write path (SQLite → .org text): `sy

## Overview

The write path is a single-pass, purely-in-memory tree walk. `sync` (lines 84-90) calls `serialize`, writes the resulting `String` to `path.with_extension("org.tmp")`, and `rename`s it over `path`. `serialize` (1082-1087) calls `load_serialize_data` (808-1080) — which issues exactly eight SELECTs and builds a `SerializeData` struct of HashMaps/HashSets — then calls `write_block_mem(ROOT_BLOCK_ID, level=1, out, data, parent_id="", calendar_depth=None)` and returns the accumulated string verbatim. There is no post-processing, no trimming, no pretty-printing, and no file preamble: the first byte of the file is the `*` of the Root heading and the last byte is the `\n` of the final emitted line. `write_block_mem` (1120-1326) is recursive and emits, for each visited block, in this strict order: (1) an optional early-return if the block is an empty calendar subtree; (2) an optional early-return emitting a one-line clone/reference link if this placement is a non-canonical placement of a multi-placed block; (3) the heading line `"*"*level + " " + content + tag_suffix + "\n"`; (4) an optional `:PROPERTIES:`…`:END:` drawer, gated by a ten-way disjunction; (5) either the Properties-anchor special branch (synthesises children from `prop_defs`), or the Tags-anchor special branch (synthesises tag headings + `:SCHEMA:` drawers, then recurses into template children), or the normal child recursion. Every line the writer emits is terminated by `\n` and no line is ever indented — drawer lines start at column 0 regardless of heading depth. The writer never emits a blank line. The tree is reached only from Root: any placement subtree not reachable from `00000000-0000-0000-0000-000000000001` is silently dropped from the file.

## Rules

### R1. Atomic write: serialize to string, write to a sibling `.org.tmp`, rename over the target

**Rust**: `sync, lines 84-90`

`let content = serialize(conn)?; let tmp = path.with_extension("org.tmp"); std::fs::write(&tmp, content)?; std::fs::rename(&tmp, path)?;`. Rust's `Path::with_extension("org.tmp")` REPLACES the final extension, so `/w/ACME.org` → `/w/ACME.org.tmp`; `/w/my.notes.org` → `/w/my.notes.org.tmp` (stem is `my.notes`); a path with no extension `/w/ACME` → `/w/ACME.org.tmp`. Content is written as UTF-8 with no BOM. `fs::write` creates-or-truncates with mode 0o666 & ~umask. There is NO fsync of either the file or the directory. Errors from either step are mapped to `String` via `e.to_string()` and the tmp file is left on disk on a failed rename.

**Why it matters**: A TS port using `fsPromises.writeFile(path + '.tmp')` produces a DIFFERENT tmp name (`ACME.org.tmp` vs `ACME.org.org.tmp` — actually the naive concat gives `ACME.org.tmp` too, but `my.notes.org` diverges). Crash-recovery tooling and any file-watcher ignore-globs keyed on the tmp name break. Writing in place instead of tmp+rename means a crash mid-write destroys the user's only source of truth.

### R2. The serialized output is exactly the recursive walk output — no header, no footer, no trailing blank line

**Rust**: `serialize, lines 1082-1087`

`let mut out = String::new(); write_block_mem(ROOT_BLOCK_ID, 1, &mut out, &data, "", None); Ok(out)`. No `#+TITLE:`, no `#+STARTUP:`, no version comment, no leading newline. The file ends with the `\n` of whatever line was emitted last — exactly one newline, never two, never zero.

**Why it matters**: Any added preamble or normalising trailing-newline logic makes every byte comparison fail on line 1 or the last byte.

### R3. Heading line format: N stars, exactly ONE space, raw content, optional tag suffix, newline

**Rust**: `write_block_mem, lines 1175-1176`

`let stars = "*".repeat(level); out.push_str(&format!("{} {}{}\n", stars, content, tag_suffix));`. Root is level 1 (`*`). Children are level+1. `content` is `blocks.content` written VERBATIM — no escaping, no trimming, no flattening of inline `[[id:…]]` links, no normalisation of internal whitespace. If content is the empty string the line is `"*** \n"` — star run, ONE SPACE, then newline: a trailing space is emitted. If content is empty AND the block has tags the line is `"***   :tag:\n"` (one space + the two-space tag separator = three spaces).

**Why it matters**: Almost every org stringifier and most editors strip trailing whitespace. Emitting `"*** \n"` as `"***\n"` for an empty block breaks byte identity on every empty block in the file (Aleph creates empty blocks routinely — a fresh bullet is content='').

### R4. Heading tags are appended as EXACTLY TWO SPACES then a colon-delimited tag run

**Rust**: `write_block_mem, lines 1169-1173`

`let tag_suffix = match tags { Some(t) if !t.is_empty() => format!("  :{}:", t.join(":")), _ => String::new() };`. Two literal U+0020 characters, then `:`, then tags joined by `:`, then a closing `:`. Unconditional — there is NO column alignment, NO padding to column 77, and the count never varies with content length. Result for tags [person, vip] on content "Marta Chen": `*** Marta Chen  :person:vip:`. The read path `parse_heading_tags` (2165-2186) locates the tag run with `text.rfind("  :")` — it REQUIRES two spaces — and additionally requires the candidate to start with `:`, end with `:`, have length > 2, and yield at least one non-empty tag whose chars are all alphanumeric/`_`/`-`.

**Why it matters**: The independent measurement is confirmed: Aleph writes two spaces and uniorg-stringify collapses to one. Collapsing to one space is not merely a cosmetic diff — Aleph's own parser then fails to find the tag run, so `  :person:` becomes part of the heading CONTENT and every tag in the user's workspace is silently destroyed on the next load.

### R5. Tag order within the suffix is ascending by tag string under SQLite BINARY collation

**Rust**: `load_serialize_data step 2, lines 862-870`

`SELECT block_id, tag FROM block_tags ORDER BY block_id, tag ASC`, pushed into `tags: HashMap<String, Vec<String>>` in row order. BINARY collation = byte-wise UTF-8 comparison, so uppercase sorts before lowercase (`"Person" < "person"`, `"Z" < "a"`) and non-ASCII sorts after all ASCII.

**Why it matters**: JavaScript's `Array.prototype.sort()` default is UTF-16 code-unit order, which agrees for ASCII but diverges from UTF-8 byte order for astral-plane characters; `localeCompare` diverges immediately (it would put "person" before "Person"). Wrong tag order = byte diff on every multi-tagged heading.

### R6. The :PROPERTIES: drawer predicate is a TEN-way disjunction, not the four conditions documented in CLAUDE.md

**Rust**: `write_block_mem, lines 1180-1209`

`needs_drawer = is_anchor || is_linked || is_cloned || has_tags || has_props || has_kind || is_wrapper || has_template_tag || has_template_source || is_a_template_source`. Each term: (1) `is_anchor` — block_id is one of the six ANCHOR_IDS (…0001 Root, …0002 Library, …0003 Days/Calendar, …0004 Tags, …0005 Properties, …0006 Favorites); note Favorites is in ANCHOR_IDS (line 74) even though several other places in the file use a 5-element anchor list. (2) `is_linked` — block_id ∈ `linked_ids`. (3) `is_cloned` — block_id is a key of `cloned_canonical`, i.e. it has more than one non-trashed placement with non-null parent. (4) `has_tags` — block has ≥1 row in block_tags. (5) `has_props` — `block_props[block_id]` exists and is non-empty. (6) `has_kind` — `blocks.kind` is non-null and non-empty. (7) `is_wrapper` — the block has ≥1 entry in `children` AND `parse_org_link(content)` is `Some`, i.e. the trimmed content is exactly one `[[id:UUID][label]]` link with only whitespace after the closing `]]`. (8) `has_template_tag` — `blocks.template_tag` non-null/non-empty. (9) `has_template_source` — `blocks.template_source_id` non-null/non-empty. (10) `is_a_template_source` — block_id appears as some other block's `template_source_id`.

**Why it matters**: CLAUDE.md's four-condition rule is a subset. A port implementing only the documented four drops the drawer (and therefore the stable :ID:) from wrapper blocks, search blocks, template copies, template sources, and clones — each of which loses data on the very next load: wrappers lose their children, search blocks lose their query, template copies lose their cascade pointer, clones duplicate into independent blocks.

### R7. `linked_ids` is the union of inline `[[id:` scan results over ALL non-trashed block contents and ALL non-null `ref_block_id` values

**Rust**: `load_serialize_data steps 4 and 5, lines 887-922`

Step 4 scans, for each non-trashed block's content string: repeatedly `find("[[id:")`, take the slice after the 5-byte needle, `find(']')` in it, insert the bytes between as an id, then resume scanning from that `]` (`search = &rest[end..]`) so nested links are found too. If no `]` is found the scan for that content stops. A self-referencing content counts — a block linking to itself makes itself linked. `[[ref:` is NOT scanned. Step 5 additionally inserts every non-null `ref_block_id` from `block_property_values` — with NO trash filter and NO restriction to reachable properties, so a property value on a trashed block still keeps its target linked.

**Why it matters**: Under-collecting means a target block loses its :ID: and every `[[id:…]]` pill pointing at it resolves to nothing on reload (the resurrection pass then recreates it as a fresh Library stub, duplicating the block). Over-collecting adds spurious drawers and breaks byte identity.

### R8. Drawer body key order is fixed: ID, CREATED, KIND, QUERY, TEMPLATE_TAG, TEMPLATE_SOURCE, then user properties in load order

**Rust**: `write_block_mem, lines 1211-1235`

Exact byte sequence: `":PROPERTIES:\n"`, then `format!(":ID: {}\n", block_id)`, then `format!(":CREATED: {}\n", format_org_timestamp(created_at))`. Then IF kind is present: `format!(":KIND: {}\n", k)` and, only when `k == "search"` AND a row exists in `block_search_queries`, `format!(":QUERY: {}\n", q)` (the raw JSON string, unescaped, on one line). Then IF template_tag present: `format!(":TEMPLATE_TAG: {}\n", t)`. Then IF template_source present: `format!(":TEMPLATE_SOURCE: {}\n", s)`. Then every `(key, value)` in `block_props[block_id]` in vector order as `format!(":{}: {}\n", key, value)`. Then `":END:\n"`. Exactly one space after the key's closing colon in every case; no alignment padding; no indentation. :ID: and :CREATED: are ALWAYS both written whenever the drawer is written — there is no drawer without them.

**Why it matters**: Reordering (e.g. alphabetising drawer keys, or emitting CREATED before ID) is invisible to the parser but fails byte comparison on every drawer in the file. Omitting :CREATED: when created_at is 0 breaks the same way.

### R9. :CREATED: is an org inactive timestamp `[YYYY-MM-DD Ddd HH:MM]` rendered in UTC with an English day abbreviation

**Rust**: `format_org_timestamp, lines 1531-1537`

`Utc.timestamp_millis_opt(epoch_ms).single().unwrap_or(epoch 0)` then `dt.format("[%Y-%m-%d %a %H:%M]")`. Timezone is ALWAYS UTC, never the machine's local zone. `%a` is chrono's English three-letter abbreviation: Mon, Tue, Wed, Thu, Fri, Sat, Sun — capitalised first letter, no locale influence. `%Y` is 4-digit zero-padded, `%m`/`%d`/`%H`/`%M` are 2-digit zero-padded, `%H` is 24-hour. Seconds and sub-seconds are discarded (truncated, not rounded). Example: 1748736000000 → `[2025-06-01 Sun 00:00]`. An out-of-range epoch_ms falls back to epoch 0 → `[1970-01-01 Thu 00:00]`, which is also what a block missing from the `blocks` map yields (created_at defaults to 0 at line 1167).

**Why it matters**: Using local time shifts every timestamp in the file by the UTC offset — a whole-file diff, and a date change for anything created near midnight. Using `toLocaleDateString` for %a yields locale-dependent day names. Rounding instead of truncating seconds shifts the minute on ~half of all blocks.

### R10. Each property VALUE gets its own drawer line; multi-value properties repeat the key

**Rust**: `load_serialize_data step 6b, lines 942-986; emission at write_block_mem 1229-1233`

For each `block_properties` row that has at least one matching `block_property_values` row, the writer pushes ONE `(serialized_key, rendered_value)` pair per value, in `position ASC` order. All of them share the same `serialized_key` string, so the drawer contains N consecutive `:role: …` lines for N values. A `block_properties` row with ZERO value rows contributes nothing at all — the key is not emitted, not even as an empty line. Rendering per value: if `ref_block_id` is non-null → `format!("[[id:{}][{}]]", ref_block_id, flatten_org_label(value))`; otherwise the raw `value` string verbatim. Note the link scheme here is always `id:`, never `ref:`.

**Why it matters**: The pre-2026-05-11 shape joined values with spaces on one line, which is lossy for free-text values containing whitespace ("In Progress" parsed back as two tokens). Re-introducing a join corrupts user data on the next load. Emitting an empty `:key:` line for a value-less property adds a line the Rust never writes.

### R11. The serialized property key is the property definition's slugified NAME, disambiguated on collision

**Rust**: `property_drawer_key 1776-1793, slugify_property_name 1579-1598, build_property_slug_index 1763-1771`

If `block_properties.property_id` is NULL the key used is the raw `block_properties.key` column verbatim (no slugging). Otherwise the name is looked up in `prop_def_names` (falling back to the raw `key` column if the def id is missing from prop_defs), then: (a) if `slugify_property_name(name)` returns None → `format!("prop@{}", prop_def_id)` — the FULL uuid, legacy form; (b) else if the slug index maps that slug to MORE THAN ONE property-def id → `format!("{}@{}", slug, &prop_def_id[..8.min(len)])` — the first 8 BYTES of the id; (c) else the bare slug. The collision suffix is applied to EVERY colliding def, including the first/oldest one. The slug index is built over all `prop_defs` (which are ordered by created_at ASC) and skips defs whose name doesn't slug.

**Why it matters**: A uuid prefix of a different length (e.g. 7 or 12) or applied only to the second colliding def makes the key unresolvable by `resolve_drawer_key` (1802-1829), which matches `slug@prefix` via `id.starts_with(id_prefix)` — the property value silently becomes ad-hoc and detaches from its definition.

### R12. Slugification: lowercase ASCII, keep [a-z0-9-], collapse every other run to a single `_`, no leading `_`, strip trailing `_`, empty → None

**Rust**: `slugify_property_name, lines 1579-1598`

Iterate `name.trim().chars()`. For each char apply `to_ascii_lowercase` (ASCII-only: 'É' stays 'É'). If the result `is_ascii_alphanumeric() || == '-'` → push it and clear the underscore flag. Else if it is `'_'` OR `is_whitespace()` OR `is_ascii_punctuation()` OR `!is_ascii()` → push a single `'_'` but ONLY if the previous char did not already push one AND `out` is non-empty (so leading runs produce nothing — a leading underscore is impossible). Any other char (e.g. an ASCII control character) is dropped entirely without setting the underscore flag. After the loop, pop trailing `'_'` in a `while` loop. Return None if the result is empty. Verified by tests: "Role"→"role", "Date of Birth"→"date_of_birth", "Phone #"→"phone", "foo / bar"→"foo_bar", "end-date"→"end-date", "日付"→None, ""→None, "   "→None.

**Why it matters**: A regex like `/[^a-z0-9-]+/g → '_'` gets the common cases right but diverges on leading punctuation (regex leaves `_foo`, Rust gives `foo`) and on control characters. Every divergence changes a drawer key and detaches property values on reload.

### R13. A non-canonical placement of a multi-placed block emits a single link line and NOTHING else

**Rust**: `write_block_mem, lines 1137-1161`

If `cloned_canonical[block_id]` exists and is != the `parent_id` this call was made with, and block_id is not an anchor: emit `format!("{} [[{}:{}][{}]]\n", stars, scheme, block_id, label)` and RETURN. `label = flatten_org_label(content)` (missing block → ""). `scheme` is `"ref"` when `(block_id, parent_id)` is in `reference_placements`, else `"id"`. No tag suffix, no drawer, and no recursion into children — the children are rendered only under the canonical placement. Anchors are exempt and always render in full.

**Why it matters**: Rendering full content at every placement is exactly the bloat regression the canonical-placement logic exists to prevent: each save duplicates the subtree, and the next load creates independent copies. Getting the `ref:`/`id:` choice wrong collapses the categorization-vs-reference distinction — `is_reference` defaults to 0 on reload and the reify-on-child-add rule misbehaves.

### R14. Canonical placement = the parent of the LOWEST-rowid placement; only blocks with >1 placement are in the map

**Rust**: `load_serialize_data step 7, lines 997-1020`

`SELECT block_id, parent_id FROM placements WHERE block_id NOT IN (SELECT block_id FROM trash) AND parent_id IS NOT NULL ORDER BY rowid ASC`, grouped by block_id preserving row order, then filtered to `parents.len() > 1`, and the canonical is `parents.into_iter().next().unwrap()` — the first, i.e. the earliest-inserted placement. Blocks with exactly one placement are absent from the map entirely (so `is_cloned` is false for them and they render in full at their single placement).

**Why it matters**: Ordering by `created_at` or by `position` instead of `rowid` picks a different canonical parent when timestamps tie, moving the full-content rendering to a different place in the file — a large structural diff, and non-deterministic across runs.

### R15. Children are emitted in `position ASC` order under BINARY collation, with trashed blocks excluded

**Rust**: `load_serialize_data step 3, lines 872-885`

`SELECT p.parent_id, p.block_id FROM placements p WHERE p.block_id NOT IN (SELECT block_id FROM trash) ORDER BY p.parent_id, p.position ASC`, appended into `children: HashMap<parent_id, Vec<block_id>>` in row order. Rows with NULL parent_id are dropped. `position` is a fractional-index TEXT key (`a0`…`a9`, `b00`…`b99`, `c000`…, see `index_to_key` 2122-2136) compared BYTE-WISE, not numerically. A parent whose own block row is trashed is simply never visited.

**Why it matters**: Numeric sorting, or `localeCompare`, reorders siblings (`"b00" < "a9"` numerically-ish reasoning is wrong; byte order gives `a9 < b00` which is the intent). Sibling order is user-visible document order — a wrong sort scrambles the whole outline.

### R16. The Properties anchor's children are SYNTHESISED from `property_definitions`; its real placements are ignored

**Rust**: `write_block_mem, lines 1237-1250; query at load_serialize_data 926-935`

When `block_id == "00000000-0000-0000-0000-000000000005"`, after its own heading and drawer the writer loops over `data.prop_defs` — `SELECT pd.id, b.content, pd.type, pd.multi, b.created_at FROM property_definitions pd JOIN blocks b ON b.id = pd.id ORDER BY b.created_at ASC` (note: NO trash filter on `blocks`, so trashed property definitions still serialize) — and for each emits, at `level+1` stars: `"{child_stars} {name}\n"`, then `":PROPERTIES:\n"`, `":ID: {id}\n"`, `":CREATED: {format_org_timestamp(created_at)}\n"`, `":TYPE: {ptype}\n"`, `":MULTI: {true|false}\n"` (`multi != 0` → literal `true`, else literal `false`), `":END:\n"`. The normal child recursion is SKIPPED for this anchor (it is the `if` arm of an if/else-if/else chain), so no placement under Properties is walked, and property-definition blocks never get tags, kinds, or user properties written.

**Why it matters**: Walking the Properties anchor's placements instead would emit the definitions through the generic path (no :TYPE:/:MULTI:, wrong drawer key order), and property types and multi-flags would be lost on every save.

### R17. The Tags anchor synthesises one heading per tag block, a `:SCHEMA:` drawer, and then recurses into template children

**Rust**: `write_block_mem, lines 1251-1308`

When `block_id == "00000000-0000-0000-0000-000000000004"`, after its own heading and drawer the writer iterates `data.children[TAGS_BLOCK_ID]` in position order. For each tag block: read its content as `tag_name`; if `tag_name.is_empty()` → `continue` (the tag block AND its entire subtree are dropped). Otherwise emit `"{child_stars} {tag_name}\n"` at `level+1` — with NO tag suffix, NO :ID:, NO :CREATED:. Then, if `tag_props` has a non-empty binding list for that tag name, emit `":PROPERTIES:\n"`, `format!(":SCHEMA: {}\n", ids.join(" "))` — property-definition UUIDs only, joined by a SINGLE space, names discarded — and `":END:\n"`. Then for each child of the tag block, skipping any child whose id is a property-definition id (legacy sole-link clones), call `write_block_mem(child, level+2, out, data, tag_block_id, None)`. The generic child recursion is skipped for this anchor.

**Why it matters**: Tag blocks deliberately receive no :ID: — their identity is their name — so a port that writes one produces a permanent diff. Emitting the `:SCHEMA:` ids comma-separated instead of space-separated makes the parser (`:SCHEMA:` handler at line 2312, `split_whitespace`) read them as one malformed id and the tag loses its entire schema. Skipping the template-children recursion wipes the user's per-tag default content on every save.

### R18. `tag_props` grouping: ordered by tag ASC then position ASC, grouped into runs by change-of-tag

**Rust**: `load_serialize_data step 8, lines 1040-1062`

`SELECT tp.tag, tp.property_id, b.content FROM tag_properties tp JOIN blocks b ON b.id = tp.property_id ORDER BY tp.tag ASC, tp.position ASC`. A new group is started whenever the tag differs from the previous row's tag, so the result is a Vec of `(tag, Vec<(property_id, property_name)>)`. The writer converts this to a name-keyed map (later duplicates would overwrite earlier, though the ORDER BY makes duplicates impossible). Tags with no `tag_properties` rows have no entry and therefore no `:SCHEMA:` drawer at all.

**Why it matters**: `position ASC` is the schema's column order as the user arranged it; losing it reorders the tag's property panel and produces a file diff on every save.

### R19. Empty calendar subtrees are pruned entirely from the output

**Rust**: `is_empty_calendar_subtree 1095-1115, invoked at write_block_mem 1128-1132`

`calendar_depth` is `None` outside the calendar, and the children of the Days anchor (`00000000-0000-0000-0000-000000000003`) get `Some(1)` (year); a node at `Some(d)` with `d < 3` gives its children `Some(d+1)`; at `d == 3` (day) children get `None` again (lines 1313-1321). At the TOP of `write_block_mem`, if `calendar_depth` is `Some(d)` with `1 <= d <= 3` and `is_empty_calendar_subtree(block_id, d, data)` is true, the function returns immediately — emitting NOTHING, not even the heading. The predicate returns false (i.e. keep) if ANY of: the block is in `linked_ids`; the block is a key of `cloned_canonical`; the block has ≥1 tag; the block has a non-empty `block_props` entry. Otherwise: if the block has NO entry in `children` → true (prune). If `calendar_depth >= 3` (a day) → `children.is_empty()`. Otherwise → true only if EVERY child is itself `is_empty_calendar_subtree(child, depth+1)`. Note the linked/cloned/tag/prop checks run at every depth, before the depth branch. The Days anchor itself is never pruned (it is visited with `calendar_depth = None`).

**Why it matters**: Without this, merely opening the calendar UI writes a year/month/day skeleton into the file forever, and it accumulates every day the user browses. Getting the depth accounting off by one prunes real user content under a day, or fails to prune months.

### R20. Blocks are looked up by id; a missing block yields empty content and epoch-0 created_at rather than an error

**Rust**: `write_block_mem, lines 1163-1167 and 1139-1143`

`data.blocks.get(block_id).map(|(c,t)| (c.as_str(), *t)).unwrap_or(("", 0))`. So a placement pointing at a block absent from the (non-trashed) blocks map renders as `"*** \n"` with a `:CREATED: [1970-01-01 Thu 00:00]` drawer if any drawer condition fires. In the clone-link branch the same lookup defaults the label to `""`.

**Why it matters**: Throwing on a missing block makes the whole save fail where Rust degrades gracefully; producing `undefined` in the template writes the literal text `undefined` into the user's file.

### R21. `flatten_org_label` collapses nested `[[id:…][…]]` links to their innermost plain text, and is applied ONLY to clone-link labels and property ref values

**Rust**: `flatten_org_label 1870-1898, walk_link 1839-1867; call sites 1147 and 977`

Scan bytes for the literal `[[id:`. `walk_link` requires: the 5-byte prefix; an `]` terminating the id; a `[` IMMEDIATELY after that `]`; then a balanced scan from `label_start` where depth increments on each nested `[[id:` (advancing 5) and decrements on each `]]` (advancing 2), returning the position of the `]]` that brings depth to 1. On success the writer appends the preceding plain text, RECURSES into the label bytes, and resumes after the `]]`. On failure (unbalanced) the scanner advances one byte and the text is emitted verbatim. Invalid UTF-8 in the result falls back to returning the input unchanged. CRITICAL: heading `content` at line 1176 is NOT flattened — inline links are written raw.

**Why it matters**: Flattening heading content destroys every inline pill in the workspace. Not flattening clone labels leaves nested `[[id:` inside a label, which the parser's balanced walk then mis-terminates, corrupting the placement.

### R22. `is_wrapper` is computed with `parse_org_link`, which accepts only the `id:` scheme and requires a pure link

**Rust**: `write_block_mem 1193-1194, parse_org_link 1908-1920`

`has_local_children = data.children.get(block_id).map_or(false, |c| !c.is_empty())` — note this is the block's children across ALL parents, not just this placement. `is_wrapper = has_local_children && parse_org_link(content).is_some()`. `parse_org_link` trims, walks the link from byte 0 (so the content must START with `[[id:`), and requires everything after the closing `]]` to be whitespace-only. A `[[ref:…][…]]` sole-link content is NOT a wrapper.

**Why it matters**: Without the forced drawer, the parser's no-drawer sole-link branch (load_into_sqlite lines 263-289) treats the heading as a mere placement of the target and DISCARDS all of the wrapper's children — silent data loss on the round-trip, which `wrapper_with_children_round_trips` (test at 2587) exists to catch.

### R23. Only the subtree reachable from Root is written; orphans and non-Root roots are dropped

**Rust**: `serialize 1085, write_block_mem child recursion 1309-1324`

The walk starts at `ROOT_BLOCK_ID` with `parent_id = ""`. Placements whose `parent_id` is NULL were already filtered out of `children` (line 880), and any block whose ancestry does not terminate at Root is never visited. There is no cycle guard: a placement cycle causes unbounded recursion.

**Why it matters**: A port that iterates all blocks and reconstructs a forest emits extra top-level trees the Rust never writes. Conversely, a port that adds a cycle guard changes behaviour on corrupt data (Rust would stack-overflow).

### R24. `block_props` is assembled ordered by block_id then `block_properties.created_at ASC`; values within a property by `position ASC`

**Rust**: `load_serialize_data step 6b 943-946, step 5 905-908`

`SELECT bp.block_id, bp.id, bp.key, bp.property_id FROM block_properties bp ORDER BY bp.block_id, bp.created_at ASC` (no trash filter — properties of trashed blocks are loaded but never reached by the walk). `SELECT property_id, value, ref_block_id FROM block_property_values ORDER BY property_id, position ASC` fills `prop_values`. Drawer lines therefore appear in property-creation order, and within one property in explicit position order.

**Why it matters**: Property row order is the order the user sees in the properties panel and the order in the file; any other ordering produces a diff on every property-bearing block.

### R25. Reference placements are identified by a (block_id, parent_id) pair set built with `is_reference = 1`

**Rust**: `load_serialize_data step 7b, lines 1026-1038`

`SELECT block_id, parent_id FROM placements WHERE is_reference = 1 AND parent_id IS NOT NULL AND block_id NOT IN (SELECT block_id FROM trash)` collected into a `HashSet<(String, String)>`. This set is consulted ONLY inside the non-canonical clone-link branch. A block with exactly ONE placement that happens to be a reference placement is not in `cloned_canonical`, so it renders as a full heading and its `is_reference` flag is lost on reload.

**Why it matters**: Replicating the set but consulting it outside the clone branch would emit `[[ref:…]]` where the Rust emits full content, changing the file shape and the parse result.

### R26. No line is ever indented and no blank line is ever emitted

**Rust**: `all push_str call sites, 1158-1305`

Every `out.push_str` in the write path writes either a heading line starting with `*` at column 0, or a drawer line starting with `:` at column 0. Org-mode conventionally indents drawer contents under a heading; Aleph does not. There is no separator line between a block and the next, or between a drawer and the next heading.

**Why it matters**: Adding conventional org indentation or blank-line separation is a whole-file diff, and the parser (`parse`, 2227+) matches `:PROPERTIES:` only after `line.trim_end()` — so leading indentation would actually still parse, making the corruption silent.


## Data shapes

### SerializeData

```ts
interface SerializeData {
  /** block_id -> [content, created_at_epoch_ms]. Non-trashed blocks only. */
  blocks: Map<string, [string, number]>;
  /** block_id -> tags, already sorted ASC by BINARY collation. */
  tags: Map<string, string[]>;
  /** parent_id -> child block_ids in placement `position ASC` (BINARY) order.
   *  NULL-parent placements and trashed blocks excluded. */
  children: Map<string, string[]>;
  /** Ids referenced by any `[[id:` in any non-trashed content, PLUS every
   *  non-null block_property_values.ref_block_id (no trash filter). */
  linkedIds: Set<string>;
  /** block_id -> canonical parent_id. Present ONLY for blocks with >1
   *  non-trashed, non-null-parent placement. Canonical = lowest rowid. */
  clonedCanonical: Map<string, string>;
  /** "block_id parent_id" pairs with placements.is_reference = 1. */
  referencePlacements: Set<string>;
  /** block_id -> [serializedKey, renderedValue][] — ONE entry per VALUE,
   *  so a 3-value property contributes 3 entries sharing one key. */
  blockProps: Map<string, Array<[string, string]>>;
  /** [id, name, type, multi(0|1), created_at] ordered by created_at ASC.
   *  NOT trash-filtered. */
  propDefs: Array<[string, string, string, number, number]>;
  /** [tag, [propertyId, propertyName][]] grouped from ORDER BY tag, position. */
  tagProps: Array<[string, Array<[string, string]>]>;
  /** block_id -> non-empty blocks.kind (e.g. "search"). */
  blockKinds: Map<string, string>;
  /** block_id -> raw query JSON string, only for kind === "search". */
  blockSearchQueries: Map<string, string>;
  /** block_id -> non-empty blocks.template_tag. */
  templateTags: Map<string, string>;
  /** block_id -> non-empty blocks.template_source_id. */
  templateSources: Map<string, string>;
  /** Every value that appears as some block's template_source_id. */
  isTemplateSource: Set<string>;
}
```

Built by exactly eight queries in load_serialize_data (lines 808-1080). Only `blocks`, `children`, and `clonedCanonical`/`referencePlacements` apply a trash filter; `blockProps`, `propDefs`, `prop_values` and `tagProps` do not. `referencePlacements` is a HashSet of tuples in Rust — a TS port needs a composite key or a nested Map, and the separator must not collide with uuid characters.

### WriteBlockArgs

```ts
function writeBlockMem(
  blockId: string,
  level: number,          // 1 for Root; stars = '*'.repeat(level)
  out: { s: string },     // accumulator; Rust uses &mut String
  data: SerializeData,
  parentId: string,       // '' for the Root call
  calendarDepth: number | null, // null outside calendar; 1=year 2=month 3=day
): void
```

The initial call is `writeBlockMem(ROOT_BLOCK_ID, 1, out, data, '', null)`. `parentId` is used ONLY to decide canonical-vs-clone and to look up the reference-placement pair; it is never emitted.

### WellKnownIds

```ts
const ROOT_BLOCK_ID       = '00000000-0000-0000-0000-000000000001';
const LIBRARY_BLOCK_ID    = '00000000-0000-0000-0000-000000000002';
const DAYS_BLOCK_ID       = '00000000-0000-0000-0000-000000000003'; // Calendar
const TAGS_BLOCK_ID       = '00000000-0000-0000-0000-000000000004';
const PROPERTIES_BLOCK_ID = '00000000-0000-0000-0000-000000000005';
const FAVORITES_BLOCK_ID  = '00000000-0000-0000-0000-000000000006';
const ANCHOR_IDS = [ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID,
                    TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID, FAVORITES_BLOCK_ID];
```

ANCHOR_IDS (line 74) has SIX entries and is what the drawer predicate and the clone-link exemption use. Two other places in the file (the Library-backfill pass at line 663, the doc comment at the top) use a five-anchor list without Favorites — do not copy those into the write path.

### DrawerLineShapes

```ts
// Every drawer line, in emission order, at column 0:
type DrawerLine =
  | ':PROPERTIES:'
  | `:ID: ${string}`               // always, when a drawer is written
  | `:CREATED: [${string}]`        // always, when a drawer is written
  | `:KIND: ${string}`             // iff blocks.kind non-empty
  | `:QUERY: ${string}`            // iff kind === 'search' AND a row exists
  | `:TEMPLATE_TAG: ${string}`
  | `:TEMPLATE_SOURCE: ${string}`
  | `:${string}: ${string}`        // user property, one line PER VALUE
  | ':END:';

// Property-definition drawer (Properties anchor branch) — different set:
// ':PROPERTIES:', ':ID: <id>', ':CREATED: <ts>', ':TYPE: <type>',
// ':MULTI: true'|':MULTI: false', ':END:'

// Tag-block drawer (Tags anchor branch) — only when bindings exist:
// ':PROPERTIES:', ':SCHEMA: <id> <id> <id>', ':END:'   (no ID, no CREATED)
```

Exactly one U+0020 follows the key's closing colon in every form. `RESERVED_KEYS` (line 77) — ID, CREATED, SCHEMA_KEYS, SCHEMA, TYPE, MULTI, KIND, QUERY, TEMPLATE_TAG, TEMPLATE_SOURCE — are the keys the parser refuses to treat as user properties; the writer does not filter user property keys against this list, so a user property that slugs to one of these names would be silently dropped on reload.


## Traps

- TWO spaces before the tag block, always. `format!("  :{}:", t.join(":"))` at line 1171 — never one, never aligned to a column. The parser's `rfind("  :")` (line 2167) requires two, so uniorg-stringify's collapse to one space does not just fail byte comparison, it makes Aleph re-read `:person:` as part of the heading text and permanently destroys the user's tags on the next load. Do not route heading emission through uniorg-stringify at all.

- An empty-content block emits `"*** \n"` — stars, one space, newline, with the space retained. Empty content WITH tags emits `"***   :tag:\n"` (three spaces). Any trailing-whitespace trim, editorconfig rule, prettier pass, or `line.trimEnd()` in the writer breaks byte identity on every empty bullet, and Aleph creates empty bullets constantly.

- The drawer predicate has TEN disjuncts, not the four in CLAUDE.md. The six undocumented ones are `is_cloned`, `has_kind`, `is_wrapper`, `has_template_tag`, `has_template_source`, `is_a_template_source`. Implementing only the documented four loses wrapper children, search queries, template cascade pointers, and clone identity on the first save.

- `:CREATED:` is UTC, not local time, and `%a` is chrono's fixed English abbreviation. `new Date(ms).toLocaleString()` or any timezone-aware formatter shifts every timestamp in the file and changes day names.

- Seconds are TRUNCATED, not rounded, by `%H:%M`. Rounding flips the minute on roughly half of all blocks.

- `position` is a fractional-index TEXT key sorted BYTE-WISE by SQLite BINARY collation. Sorting numerically, or with `localeCompare`, scrambles sibling order. Likewise `block_tags.tag ASC` is byte order, so `"Person"` sorts before `"person"`.

- Canonical placement is the LOWEST ROWID placement, i.e. insertion order — not lowest `created_at`, not lowest `position`. A port that has no rowid equivalent must preserve insertion order explicitly, or the full-content rendering of every cloned block moves to a different parent.

- `ORDER BY bp.block_id, bp.created_at ASC` (block_props) and `ORDER BY b.created_at ASC` (prop_defs) have NO tiebreaker, and created_at ties are common (same-millisecond creation). SQLite's sorter is not documented as stable. Replicate with an explicit rowid/insertion-order secondary key and verify against the `org-oracle` binary (`packages/desktop/src-tauri/src/bin/org-oracle.rs`, which writes `serialized.org` for exactly this byte comparison) on a real workspace file before trusting it.

- Heading `content` is emitted VERBATIM — inline `[[id:…][…]]` links are NOT flattened. `flatten_org_label` is applied only to clone-link labels (line 1147) and to property ref values (line 977). Flattening heading content would strip every pill in the workspace.

- Tag blocks under the Tags anchor deliberately get NO `:ID:` and NO `:CREATED:` — only an optional `:SCHEMA:` drawer. Their identity is their name, and their UUID is regenerated on every load. Writing an :ID: there is a permanent diff even though it looks like a bug fix.

- `:SCHEMA:` ids are joined with a SINGLE SPACE (the parser uses `split_whitespace`), while the legacy `:SCHEMA_KEYS:` form was comma-separated. Using commas silently wipes every tag's schema.

- The Properties and Tags anchors are the `if` and `else if` arms of a chain whose `else` is the generic child recursion — so neither anchor's real placements are ever walked. Properties children come solely from the `property_definitions` table; Tags children come from `children[TAGS_BLOCK_ID]` but are re-rendered by a bespoke loop.

- A tag block whose content is the empty string is `continue`d — the tag heading AND its whole template subtree vanish from the file. This is silent, and not a bug to fix in the port.

- `prop_defs` joins `property_definitions` to `blocks` with NO trash filter, so a trashed property definition still serializes under the Properties anchor. `block_props` and `block_property_values` are likewise unfiltered (they just happen to be unreachable for trashed blocks).

- `linked_ids` scans only `[[id:` — never `[[ref:`. A block referenced solely by a `[[ref:` heading is kept alive by being in `cloned_canonical` (>1 placement), not by `linked_ids`. A block with exactly ONE placement that is a reference placement renders as full content and loses its `is_reference` flag on reload — existing behaviour, do not "fix" it.

- `is_wrapper` uses `data.children.get(block_id)`, which is the block's children across ALL parents, not the children of this particular placement. A cloned block gets the wrapper drawer even when this placement has no local children.

- `Path::with_extension("org.tmp")` replaces the LAST extension segment. For `my.notes.org` it yields `my.notes.org.tmp`; a naive `path + '.tmp'` agrees here but a naive `basename.split('.')[0] + '.org.tmp'` does not. There is no fsync and no directory sync — replicating extra durability changes timing behaviour a watcher may depend on.

- There is no cycle guard in `write_block_mem`. A placement cycle stack-overflows in Rust; adding a guard in TS changes behaviour on corrupt input and can mask a real index bug.

- `:QUERY:` writes the raw search-query JSON on one line with no escaping. If that JSON ever contains a newline the file is structurally corrupted — the port must reproduce the same single-line emission, not defensively escape it, or the outputs diverge.

- The output is reachability-limited to the Root subtree. A port that enumerates all blocks and stitches a forest emits extra top-level trees that the Rust never writes.
