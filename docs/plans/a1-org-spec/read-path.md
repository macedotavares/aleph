# A1 org spec — read-path

> Generated 2026-09-11 from `src-tauri/src/org/mod.rs`. Reference for the
> TypeScript port in `packages/org`. **Area**: Org read path: org text → OrgBlock[] → S

## Overview

The read path has exactly two stages. Stage 1, `parse(content)` (line 2227), is a flat, single-pass, line-oriented scanner that turns the org text into a `Vec<OrgBlock>` in pure document order — no tree is built, only a `level` (star count) per block. Only two kinds of lines matter: heading lines (`^\*+` followed by a space or end-of-line) and lines strictly between a `:PROPERTIES:` line and an `:END:` line, both of which must be at column 0 and match exactly after `trim_end()`. Everything else in the file (body text, blank lines, `#+` keywords) is discarded — org body content does not exist in Aleph's model. Heading text is split into content + supertags by `parse_heading_tags`; drawer lines are dispatched by a fixed prefix chain (`:ID:`, `:CREATED:`, `:SCHEMA_KEYS:`, `:SCHEMA:`, `:TYPE:`, `:MULTI:`, `:KIND:`, `:QUERY:`, `:TEMPLATE_TAG:`, `:TEMPLATE_SOURCE:`) and anything else becomes a user property `(key, value)` pair unless its key is in `RESERVED_KEYS`. Stage 2, `load_into_sqlite(conn, content)` (line 94), wipes and rebuilds seven tables (plus `block_search_queries` and legacy `tag_schemas`) inside one transaction with `PRAGMA foreign_keys=OFF`, deliberately preserving the `trash` table across reloads. It runs three passes over the same flat `OrgBlock` list: (1) `load_property_definitions` reads the Properties anchor's direct children into `blocks` + `placements` + `property_definitions`; (2) `load_tag_properties` reads the Tags anchor's children into `tag_properties` (three accepted encodings: `:SCHEMA:` drawer, legacy `:SCHEMA_KEYS:` drawer, legacy sole-`[[id:…]]`-link grandchildren); (3) the main tree loop walks the flat list with a `parent_stack`, materializing `blocks`, `placements`, `block_tags`, `block_properties` and `block_property_values`. Sibling ordering is derived purely from document order via a per-parent counter fed into `index_to_key` (fractional-indexing-compatible keys `a0…a9`, `b00…b99`, `c000…`). A heading whose entire text is a sole `[[id:UUID][label]]` or `[[ref:UUID][label]]` link is never a block — it is only a placement of an existing block (`is_reference = 0` for `id:`, `1` for `ref:`). After the tree loop, ~10 self-healing post-passes run (trash reconciliation, orphan-template cleanup, tag-template broadcast, resurrection of referenced-but-unheaded UUIDs, empty-property-slot seeding, Library citizenship backfill, placement dedup), then COMMIT, an FTS rebuild, and FK re-enable.

## Rules

### R1. Heading detection: a line is a heading iff, after trim_end, it starts with '*' and either consists only of stars or has a space immediately after the star run.

**Rust**: `parse, lines 2238-2244`

`let t = line.trim_end();` then `t.starts_with('*')`, `stars = count of leading b'*'`, accepted if `stars == t.len()` (a line of only stars) or `t.as_bytes()[stars] == b' '`. `level = stars` (1-based; `* Root` is level 1). Raw heading text is `t[stars..].trim_start()` — leading whitespace after the stars is dropped, trailing whitespace already removed. A line of only stars produces a heading with empty content. A line like `*bold*` (no space after the star) is NOT a heading and falls through to the drawer branch, where it is ignored. There is no limit on level and no requirement that levels increase by 1.

**Why it matters**: Getting this wrong either swallows headings (losing whole subtrees) or promotes inline `*emphasis*` lines to blocks, injecting junk blocks into the user's outline.

### R2. Blocks are emitted on the *next* heading (or at EOF), so each OrgBlock owns every drawer line that appeared after its heading and before the next heading.

**Rust**: `parse, lines 2245-2287 and 2350-2367`

A `has_block` flag guards the first emission. On each new heading the accumulated fields are pushed with `take()`/`mem::take` and every accumulator is reset to its empty/None default (`cur_id=None`, `cur_created_at=None`, `cur_properties=vec![]`, `cur_schema_keys=vec![]`, `cur_schema_ids=vec![]`, `cur_prop_type=None`, `cur_prop_multi=None`, `cur_kind=None`, `cur_query=None`, `cur_template_tag=None`, `cur_template_source_id=None`, `in_props=false`). After the loop, the final pending block is pushed if `has_block`. Any drawer lines appearing before the first heading are parsed into accumulators but discarded (never pushed).

**Why it matters**: If you emit on the heading instead of on the next heading, every block gets the previous block's drawer — IDs, tags and property values all shift by one row.

### R3. Drawer state machine: `:PROPERTIES:` opens, `:END:` closes, and both comparisons are exact equality on the trim_end'ed line.

**Rust**: `parse, lines 2289-2293`

`if t == ":PROPERTIES:" { in_props = true } else if t == ":END:" { in_props = false } else if in_props { …dispatch… }`. There is no trim_start anywhere, so an indented `  :PROPERTIES:` never opens a drawer and an indented `  :ID: x` is never seen. A second `:PROPERTIES:` while already open is a no-op. An unterminated drawer stays open until the next heading resets `in_props = false`.

**Why it matters**: Emacs indents drawers by default; a TS port that trims leading whitespace would ACCEPT files the Rust silently drops (and vice versa), producing different IDs and therefore different block identity on the same file.

### R4. Drawer key dispatch is an ordered prefix chain using `strip_prefix` on the full key-with-colons; the first match wins.

**Rust**: `parse, lines 2294-2348`

Order (must be preserved): `:ID:` → `cur_id = v.trim()`; `:CREATED:` → `cur_created_at = parse_created_value(v)` (None on failure); `:SCHEMA_KEYS:` → split v.trim() on ',', trim each, drop empties; `:SCHEMA:` → split v.trim() on whitespace, drop empties; `:TYPE:` → `Some(v.trim())`; `:MULTI:` → `Some(v.trim() == "true")`; `:KIND:` → `Some(trimmed)` unless empty then None; `:QUERY:` → `Some(trimmed)` unless empty then None; `:TEMPLATE_TAG:` → same empty-to-None rule; `:TEMPLATE_SOURCE:` → same. `:SCHEMA_KEYS:` MUST be tested before `:SCHEMA:` only by convention (they don't actually collide, since `:SCHEMA_KEYS:` does not start with `:SCHEMA:`). Note `:QUERY:` values are taken verbatim as a single line — JSON must not contain newlines.

**Why it matters**: A different order or a looser match (e.g. matching on the key name without the trailing colon) would mis-route `:TEMPLATE_SOURCE:` into `:TEMPLATE_TAG:`, breaking the template cascade pointer.

### R5. Fallback drawer lines become user properties keyed by the text between the first two colons, unless the key is in RESERVED_KEYS.

**Rust**: `parse, lines 2340-2348; RESERVED_KEYS at line 77`

`else if t.starts_with(':')`: strip the leading ':', find the NEXT ':' — `key = rest[..colon]`, `value = rest[colon+1..].trim()`. Push `(key, value)` iff `!key.is_empty() && !RESERVED_KEYS.contains(&key)`. RESERVED_KEYS = ["ID","CREATED","SCHEMA_KEYS","SCHEMA","TYPE","MULTI","KIND","QUERY","TEMPLATE_TAG","TEMPLATE_SOURCE"] — exact, case-sensitive match on the key only. Because the prefix chain above already consumes all ten, RESERVED_KEYS is a belt-and-braces guard for future drift; it is used in NO other place in the file. `properties` is a Vec (not a map): repeated keys are kept as repeated entries, in file order. A line with no second ':' is dropped. Empty value is allowed and yields `(key, "")`.

**Why it matters**: If RESERVED_KEYS is dropped or the key extraction is greedy (last colon instead of first), internal drawer keys leak into the user-visible property panel as ad-hoc properties named ID/CREATED/etc.

### R6. `parse_heading_tags` splits supertags off the end of a heading, and it is lossy by design.

**Rust**: `parse_heading_tags, lines 2165-2190`

`text = text.trim_end()`. Find the LAST occurrence of the 3-char sequence `"  :"` (two spaces + colon). Candidate = `text[idx+2..]` (starts at the colon). Accept iff candidate starts with ':' (always true), ends with ':', and `candidate.len() > 2`. Inner = candidate without its first and last char; split on ':'; keep only tokens that are non-empty AND whose every char satisfies `is_alphanumeric() || '_' || '-'` (Rust's `char::is_alphanumeric` is Unicode-aware, so `:café:` is a valid tag). If the resulting tag list is non-empty, return `(text[..idx].trim_end(), tags)`; otherwise return `(text, [])` — i.e. the whole line including the colon run stays as content. Tokens that fail the char filter are silently DROPPED while the rest are kept, and the entire `  :…:` run is still stripped from the content.

**Why it matters**: Two-space separation is the only delimiter; one space means the colon run is content. A port that uses a regex like /\s+:(...):$/ will strip pseudo-tags out of ordinary prose headings such as `Note  :see this:` and permanently mangle content.

### R7. `parse_created_value` accepts three forms and returns epoch milliseconds (UTC), else None.

**Rust**: `parse_created_value, lines 1543-1577`

Input is trimmed. (1) If it starts with '[' and ends with ']': strip both, split_whitespace. Exactly 3 tokens `[date, dow, time]` → parse `"{date} {time}"` with `%Y-%m-%d %H:%M` as a NAIVE datetime interpreted as UTC. Exactly 2 tokens `[date, dow]` → parse date `%Y-%m-%d`, time 00:00:00 UTC. Any other token count falls through. (2) RFC 3339 / ISO 8601 parse, converted to UTC. (3) Bare `i64` parse (legacy epoch ms). Returns None if all fail. Day-of-week token is never validated — `[2025-06-01 Xyz 12:00]` parses fine. `[2025-06-01]` (1 token) returns None.

**Why it matters**: The timestamp is stored as `blocks.created_at`; an off-by-timezone parse shifts every block's creation date, and a None where the Rust succeeds replaces a real timestamp with load-time `now`, permanently rewriting history on the next save.

### R8. `load_into_sqlite` opens with FK enforcement OFF, a transaction, a snapshot of `trash`, and a truncation of exactly eight tables (plus legacy `tag_schemas`).

**Rust**: `load_into_sqlite, lines 94-146`

Order, exactly: compute `now = SystemTime epoch millis` (one value reused for the entire load); `PRAGMA foreign_keys=OFF;`; `BEGIN;`; snapshot `trashed_set = SELECT block_id FROM trash` into a set; then DELETE FROM, in this order: block_tags, block_property_values, block_properties, tag_properties, property_definitions, block_search_queries, placements, blocks. `trash`, `graph_node_positions` and `schema_version` are NOT wiped. Then insert the six anchors with `INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, '', NULL, now, now)` for ROOT …0001, LIBRARY …0002, DAYS …0003, TAGS …0004, PROPERTIES …0005, FAVORITES …0006. Then, if a `tag_schemas` table exists in sqlite_master, DELETE FROM tag_schemas.

**Why it matters**: Wiping `trash` un-deletes every soft-deleted block on every reload (the historic 'pill resurrection' bug). Leaving FKs on makes the load fail, because property values and tag_properties reference rows inserted later.

### R9. Pre-created anchors mean anchor headings never take their org `:CREATED:` value.

**Rust**: `load_into_sqlite, lines 128-134 and the ON CONFLICT clause at 297-308`

Anchors are inserted first with `created_at = now`. When the main loop later reaches the `* Root` / `** Library` / … heading carrying the same `:ID:`, it uses `INSERT … ON CONFLICT(id) DO UPDATE SET content, type, kind, template_tag, template_source_id, updated_at` — `created_at` is NOT in the update list, so the anchor keeps `now`. FAVORITES (…0006) is created even if it never appears in the org file, and it gets no placement.

**Why it matters**: A port that upserts created_at would make anchors' created_at drift on every load, changing serializer output and breaking the byte-idempotency round-trip test.

### R10. Pass 1 — `load_property_definitions` turns the Properties anchor's DIRECT children into property definitions.

**Rust**: `load_property_definitions, lines 1332-1392`

Scan the flat block list in order with `in_properties_section`/`properties_level`. The section opens when a block has `id == "00000000-0000-0000-0000-000000000005"` (at ANY level) or when it is `level == 1 && content == "Properties" && id.is_none()` (legacy); in both cases `properties_level = block.level` and the anchor itself is skipped via `continue`. The section closes on the first subsequent block with `level <= properties_level`. Only blocks with `level == properties_level + 1` are definitions; deeper descendants are skipped but do NOT close the section. For each definition: `def_id = block.id` or a FRESH uuid v4 if absent; `created_at = block.created_at ?? now`; `ptype = block.prop_type ?? "text"`; `multi = block.prop_multi ?? true`. Writes (a) `INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (def_id, block.content, NULL, created_at, now) ON CONFLICT(id) DO UPDATE SET content, updated_at` — content is the property NAME; (b) `INSERT OR IGNORE INTO placements (fresh uuid, def_id, PROPERTIES_BLOCK_ID, index_to_key(position_counter), now)`; (c) `INSERT OR REPLACE INTO property_definitions (def_id, ptype, multi?1:0, created_at, now)`. `position_counter` starts at 0 and increments once per definition ACROSS THE WHOLE FILE (it is not reset when a second Properties section is encountered).

**Why it matters**: `multi` defaulting to true when `:MULTI:` is absent but false for any value other than the literal string "true" is an asymmetry that silently changes single/multi cardinality in the UI if ported as a plain boolean parse.

### R11. Pass 2 — `load_tag_properties` reads tag→property bindings in three accepted encodings, with a per-tag position counter.

**Rust**: `load_tag_properties, lines 1400-1520`

Section detection mirrors pass 1 but with TAGS_BLOCK_ID …0004 / legacy `level == 1 && content == "Tags" && id.is_none()`; opening sets `tags_level`, resets `current_tag = None`, and `continue`s. Closing (`level <= tags_level`) also clears `current_tag`. Blocks at `level == tags_level + 1` are TAG BLOCKS: `current_tag = block.content` (already tag-stripped by parse_heading_tags), `position = 0`. Then: (A) if `schema_ids` (from `:SCHEMA:`) is non-empty, insert `INSERT OR IGNORE INTO tag_properties (tag, property_id, position, created_at)` for each id in order with position 0,1,2,… and `continue`; (B) else if `schema_keys` (from legacy `:SCHEMA_KEYS:`) is non-empty, for each key resolve `SELECT pd.id FROM property_definitions pd JOIN blocks b ON b.id = pd.id WHERE b.content = key` and, on failure, MINT a new property definition (fresh uuid; blocks row with content = key; placement under PROPERTIES_BLOCK_ID at position `format!("a{}", position)`; property_definitions row with type 'text', multi 1) — then insert tag_properties, and additionally insert into `tag_schemas` if that legacy table exists; (C) blocks at `level == tags_level + 2` whose content parses as a sole `[[id:UUID][label]]` link (via `parse_org_link`, NOT the ref: form) insert `tag_properties (current_tag, UUID, position, now)`. Positions increment across (B) and (C) from the same counter. Deeper levels are ignored. All inserts are `INSERT OR IGNORE` against PK (tag, property_id).

**Why it matters**: These three encodings are the entire backward-compat surface for tag schemas; dropping (B) or (C) silently empties every tag's property schema for files written by older builds, and the minting path in (B) is the only place a property definition can be created without appearing under the Properties anchor.

### R12. `tag_properties` rows can reference property IDs that have no `property_definitions` row, because FK checks are off for the whole load.

**Rust**: `load_into_sqlite line 104 + load_tag_properties lines 1508-1516`

Case (C) inserts whatever UUID the sole link names, with no existence check. The FK on `tag_properties.property_id → property_definitions(id)` is not enforced because `PRAGMA foreign_keys=OFF` is in effect for the whole transaction and is only re-enabled after COMMIT (line 747). A TS/SQLite port must replicate the OFF window or these inserts will throw.

**Why it matters**: Turning FKs on 'for safety' makes legacy files fail to load entirely.

### R13. Pass 2.5 — four in-memory lookup structures are built from the just-written tables before the tree loop.

**Rust**: `load_into_sqlite, lines 157-189`

`prop_def_ids: Set<string>` = all property_definitions ids. `prop_def_names: Map<id, name>` from `property_definitions JOIN blocks`. `prop_slug_to_ids: Map<slug, id[]>` built by slugifying each name via `slugify_property_name` and grouping (names that don't slug contribute nothing). `tag_prop_set: Set<"tag|property_id">` from tag_properties. These are snapshots — later inserts during the tree loop do not update them.

**Why it matters**: Order matters: property definitions and tag bindings must exist before any block's drawer keys are resolved, otherwise every property lands as ad-hoc with a null property_id.

### R14. `slugify_property_name` maps a property name to a drawer key; returns None when nothing survives.

**Rust**: `slugify_property_name, lines 1579-1598`

Trim the name, iterate chars, lowercase each with `to_ascii_lowercase` (non-ASCII unchanged). If the char is ASCII alphanumeric or '-', append it. Else if it is '_', whitespace, ASCII punctuation, or non-ASCII, append a single '_' — but only if `!prev_underscore && !out.is_empty()` (so leading separators and runs collapse away entirely). Any other char (e.g. an ASCII control char) is skipped without setting prev_underscore. Finally, pop ALL trailing '_'. Return None if the result is empty. Examples: "Date of Birth" → "date_of_birth"; "E-mail!" → "e-mail"; "日本語" → None.

**Why it matters**: The slug is the join key between a drawer line and its property definition; a different collapsing rule breaks resolution for names containing punctuation, and those properties silently become ad-hoc.

### R15. `resolve_drawer_key` maps a drawer key to a property-definition id, trying three forms in a fixed order with early returns.

**Rust**: `resolve_drawer_key, lines 1802-1837`

(1) If key starts with `prop@`: return the remainder iff it is in prop_def_ids, else return None immediately (no further attempts). (2) Else if the key contains '@', split at the LAST '@' into (slug, id_prefix); look up slug in slug_to_ids and return the first id that `startsWith(id_prefix)`; if the slug is unknown or nothing matches, return None immediately. (3) Else (plain key): look up slug_to_ids[key] and return ids[0] ONLY if exactly one id maps to that slug; if 2+ collide, return None. Unresolvable keys yield None and the property is treated as ad-hoc.

**Why it matters**: A plain slug that collides must NOT resolve — resolving it would attach a value to the wrong property definition. The writer's disambiguation (`slug@first8ofid`) exists precisely to avoid this case.

### R16. Main tree loop — skip state: `skip_children_level` and `tags_subtree_level` are evaluated at the top of every iteration, in that order.

**Rust**: `load_into_sqlite, lines 207-236`

(a) If `skip_children_level == Some(L)`: if `block.level <= L` clear it and fall through; otherwise `continue` (block entirely dropped). (b) If `tags_subtree_level == Some(L)` and `block.level <= L`, clear it. (c) If `block.level == 1 && (content == "Tags" || content == "Properties") && id.is_none()` → set `skip_children_level = block.level` and `continue` (the legacy section heading itself produces NO block). (d) `is_special_anchor = (block.id == PROPERTIES_BLOCK_ID)` — only Properties, never Tags. (e) If `block.id == TAGS_BLOCK_ID`, set `tags_subtree_level = block.level` (the Tags anchor itself is still processed as a normal block). At the END of an iteration that processed a special anchor, `skip_children_level = block.level`, so the Properties anchor's whole subtree is dropped from the tree loop (pass 1 already handled it).

**Why it matters**: If the Tags anchor were skipped like Properties, every tag block and its template children would vanish on reload — tag templates are real blocks that must round-trip.

### R17. Main tree loop — parenting is a monotone stack keyed on level; level-1 blocks have no parent and therefore no placement.

**Rust**: `load_into_sqlite, lines 238-246 and 328-340, plus the push at 446`

Before handling a block: `while parent_stack.last().level >= block.level { pop }`. Then `parent_id = None if block.level == 1 else parent_stack.last().id`. After the block is written, push `(block.level, block_id)`. Clone-link headings (see the sole-link rule) are NEVER pushed, so a heading nested under a clone link re-parents to the clone link's own parent. A level jump (e.g. level 2 → level 5) does not synthesize intermediate parents; the level-5 block simply becomes a child of the level-2 block.

**Why it matters**: Orphaned intermediate levels and re-parenting under clone links are the two ways a port silently changes the shape of the user's outline.

### R18. Sole-link headings under the Tags subtree without an :ID: are DROPPED entirely (no block, no placement).

**Rust**: `load_into_sqlite, lines 254-259`

Condition: `tags_subtree_level.is_some() && block.id.is_none() && parse_sole_placement_heading(content).is_some()` → `continue`. These are pre-Stage-2 schema bindings (`**** [[id:prop][name]]` under a tag block); `load_tag_properties` already folded them into tag_properties, so the tree loop must not additionally materialize them as placements. Note the check requires `id.is_none()` — a sole-link heading carrying an :ID: drawer escapes this rule and is treated as a normal block whose content is the raw link text.

**Why it matters**: Without this, legacy files grow phantom template children under every tag block (regression covered by `legacy_sole_link_tag_schema_loads`).

### R19. A heading with NO :ID: whose entire text is a sole org link is a PLACEMENT, not a block. `[[id:…]]` ⇒ is_reference = 0 (clone/categorization); `[[ref:…]]` ⇒ is_reference = 1 (reference).

**Rust**: `load_into_sqlite lines 263-289; parse_sole_placement_heading lines 1926-1973`

Only reached when `block.id.is_none()`. `parse_sole_placement_heading` returns `(uuid, flattened_label, is_reference)`. If a parent exists: take the parent's sibling counter, `position = index_to_key(idx)`, `idx += 1`, and `INSERT OR REPLACE INTO placements (fresh uuid placement id, ref_block_id = the link's uuid, parent_id, position, now, is_reference)`. No `blocks` row is created for the target here (it may not exist yet; FK checks are off and the resurrection pass later stubs it if no heading ever defines it). The label is discarded. If there is NO parent (level 1), the heading is dropped entirely. In both cases the heading is NOT pushed onto the parent stack, so any nested children re-parent upward.

**Why it matters**: This is the sole mechanism by which a block appears in two places. Losing the `ref:` vs `id:` distinction makes @mention/drag clones indistinguishable from tag clones, which breaks the reify-on-child-add rule in the UI.

### R20. `parse_sole_placement_heading` tries the `id:` form first via `parse_org_link`, then hand-walks the `ref:` form.

**Rust**: `parse_sole_placement_heading, lines 1926-1973`

Input is trimmed. Step 1: `parse_org_link(trimmed)` → `(uuid, label, false)` if it succeeds. Step 2: require the byte prefix `[[ref:`; the uuid runs from byte 6 to the first ']' ; the next byte must be '['; the label starts 2 bytes after that ']'. Then walk forward with `depth = 1`, incrementing depth on a nested `[[id:` (advance 5) or `[[ref:` (advance 6) and decrementing on `]]` (advance 2); when depth hits 1 at a `]]`, that position is the label end. Everything after the closing `]]` must be whitespace-only or the whole parse returns None. The label is passed through `flatten_org_label`. Malformed/unbalanced input returns None, which makes the heading a normal block.

**Why it matters**: Trailing prose MUST reject the parse — `***** [[id:UUID][Name]] sent me a recording` is a content block that mentions a block, not a clone of it. Accepting it deletes the user's sentence and replaces it with a duplicate placement.

### R21. `walk_link` / `parse_org_link`: a pure `[[id:UUID][LABEL]]` string with balanced nested links.

**Rust**: `walk_link lines 1839-1866; parse_org_link lines 1909-1924`

`walk_link(bytes, start)` requires the prefix `[[id:` at `start`; the uuid ends at the first ']' after byte start+5; the byte after that ']' must be '['; label_start = that index + 2. Then depth-walk (depth starts 1, `[[id:` advances 5 and increments depth, `]]` at depth 1 returns, otherwise decrements and advances 2, else advance 1). Returns `(id_search_start, label_start, label_end)`. `parse_org_link` trims the input, calls `walk_link(bytes, 0)`, requires everything after `label_end + 2` to be whitespace-only, and returns `(uuid = bytes[id_search_start .. label_start-2], flatten_org_label(label))`. Note `walk_link` does NOT recognise `[[ref:` for depth purposes.

**Why it matters**: Nested labels genuinely occur (a clone of a block whose content itself contains a pill). A naive regex `\[\[id:([^\]]+)\]\[([^\]]*)\]\]` stops at the inner `]]` and writes a junk block into the database.

### R22. `flatten_org_label` recursively replaces every `[[id:UUID][LABEL]]` with its (recursively flattened) LABEL, leaving surrounding text intact; unbalanced input is returned verbatim.

**Rust**: `flatten_org_label, lines 1874-1900`

Byte scan: at each `[[id:` try `walk_link`; on success, emit the pending text slice, recurse into `bytes[label_start..label_end]`, jump `i = label_end + 2`, and reset `text_start`. On failure, advance one byte. Trailing text after the last link is emitted. If the resulting bytes aren't valid UTF-8, return the original string unchanged. `"before [[id:abc][mid]] after"` → `"before mid after"`; `"[[id:abc][unclosed"` → unchanged.

**Why it matters**: Used only for placement/tag-link labels on the read path; producing a different flattening changes nothing in the DB for placements (label is discarded) but is load-bearing when the same helper is reused by the writer — keep it exact for round-trip stability.

### R23. Non-clone blocks: `block_id = block.id ?? fresh uuid v4`. Blocks with no :ID: drawer get a NEW uuid on every single load.

**Rust**: `load_into_sqlite, lines 291-308`

This is deliberate (the lazy-ID design documented in CLAUDE.md): only anchors, link targets, tagged blocks, blocks with property values, template sources and template copies get an `:ID:` written by the serializer. Everything else is an anonymous heading whose SQLite id is regenerated per load. `created_at = block.created_at ?? now`. Insert: `INSERT INTO blocks (id, content, type, kind, template_tag, template_source_id, created_at, updated_at) VALUES (id, content, NULL, kind, template_tag, template_source_id, created_at, now) ON CONFLICT(id) DO UPDATE SET content, type, kind, template_tag, template_source_id, updated_at` — `created_at` is preserved on conflict. `blocks.type` is ALWAYS written as NULL on the read path.

**Why it matters**: Any 'assign and persist an ID to every block for safety' shortcut permanently bloats the org file and violates the project's format contract; conversely, reusing a stable id where Rust mints a fresh one changes which blocks survive across loads.

### R24. UUID generation inventory on the read path.

**Rust**: `load_into_sqlite (271, 294, 333, 382, 421, 427, 436, 579, 640), load_property_definitions (1355, 1375), load_tag_properties (1458, 1465)`

FRESH uuid v4 is minted for: (1) every `placements.id`, always, including clone-link placements, property-definition placements, resurrection placements, Library-backfill placements; (2) `blocks.id` of a heading with no `:ID:`; (3) `blocks.id` of a property definition heading with no `:ID:`; (4) `blocks.id` of a property definition minted from a legacy `:SCHEMA_KEYS:` name; (5) `block_properties.id` (both the drawer-derived rows and the seeded empty slots); (6) `block_property_values.id`; (7) the auto-created backing block for a free-text property value. STABLE (taken from the file) ids: anchors, any heading's `:ID:`, the target uuid of a sole placement link, `ref_block_id` from a `[[id:…]]` property value, `template_source_id`, and property-definition ids from `:ID:` / `:SCHEMA:` / sole-link bindings. Resurrection stubs reuse the referenced uuid itself as the blocks.id.

**Why it matters**: Placement ids and block_properties ids are never stable, so nothing may key off them across loads; conversely a port that reuses a previous placement id would defeat the wipe-and-rebuild contract.

### R25. `block_search_queries` is written only for `kind == "search"` blocks that also carry a `:QUERY:` value.

**Rust**: `load_into_sqlite, lines 310-318`

`INSERT OR REPLACE INTO block_search_queries (block_id, query_json, updated_at) VALUES (id, query_json, now)`. `kind` is stored on `blocks.kind` regardless; a `:QUERY:` with no `:KIND: search` is parsed into OrgBlock but never written anywhere. The JSON string is stored verbatim, not validated or re-serialized.

**Why it matters**: Re-formatting the JSON breaks byte-idempotency of the org round trip.

### R26. `block_tags` rows: one per (block, tag) pair, in heading order, with created_at = now.

**Rust**: `load_into_sqlite, lines 320-326`

`INSERT OR REPLACE INTO block_tags (block_id, tag, created_at) VALUES (id, tag, now)` for each tag in `block.tags`. PK is (block_id, tag) so duplicates in one heading collapse. Tags are written for EVERY non-clone block, including tag blocks under the Tags anchor and property definitions that survive into the tree loop.

**Why it matters**: `block_tags` drives the template broadcast and Library-citizenship backfill later in the same load, so a missing row changes the final tree, not just a label.

### R27. Placement position: one counter per parent id, incremented in document order, rendered through `index_to_key`.

**Rust**: `load_into_sqlite lines 267-270 and 328-340; index_to_key lines 2122-2136`

`sibling_index: Map<parent_id, number>` starting at 0. Both clone-link placements and normal placements draw from the SAME counter for a given parent, so document order among siblings is preserved regardless of kind. Skipped blocks (legacy-section children, Properties-anchor children, dropped Tags sole-links, level-1 sole links) consume NO index. The counter is keyed on the parent's block id, so if two headings share an `:ID:` the counter continues rather than restarting. Insert: `INSERT OR REPLACE INTO placements (fresh uuid, block_id, parent_id, position, now)` — `is_reference` is omitted and therefore takes the column DEFAULT 0.

**Why it matters**: Position strings are the only record of sibling order; a per-document (rather than per-parent) counter or a counter that advances on skipped blocks produces keys that still sort but no longer start at a0, breaking the serializer's idempotency and the JS fractional-indexing library's ability to insert between them.

### R28. `index_to_key(n)` is a base-10 fractional-indexing key: letter prefix by digit-count bucket, zero-padded.

**Rust**: `index_to_key, lines 2122-2136`

Loop with `prefix_idx = 0`, `remaining = n`: `digit_count = prefix_idx + 1`, `slot_count = 10^digit_count`; if `remaining < slot_count` return `String.fromCharCode(97 + prefix_idx) + String(remaining).padStart(digit_count, '0')`; else `remaining -= slot_count; prefix_idx += 1`. Panics/asserts above prefix_idx 25. Exact boundaries: 0→"a0", 9→"a9", 10→"b00", 15→"b05", 109→"b99", 110→"c000", 1109→"c999", 1110→"d0000". Keys are strictly lexicographically increasing in n.

**Why it matters**: The old `b0…b9` scheme is rejected as malformed by the JS `fractional-indexing` package, so `generateKeyBetween` throws and drag-reorder stops working.

### R29. Drawer property lines are grouped by RAW key, preserving first-appearance order, and values from repeated keys are concatenated.

**Rust**: `load_into_sqlite, lines 351-364`

Build `grouped: Array<[key, Array<[value, refId|null]>]>`. Iterate `block.properties` in file order; for each `(key, raw_value)` compute `parse_property_values(raw_value)`; if the key was seen before, EXTEND the existing entry's value list, else push a new entry. Grouping is on the literal drawer key, so `:role:` and `:role@a1b2c3d4:` are two separate groups even if they resolve to the same definition.

**Why it matters**: Org permits repeated drawer keys, and the current writer emits one line per value. Without merging, the UNIQUE(property_id, position) index silently drops every value after the first line.

### R30. `parse_property_values` splits a drawer value into (display_text, ref_block_id|null) pairs, consuming leading `[[id:…][…]]` tokens greedily and treating the first non-link remainder as ONE plain-text value.

**Rust**: `parse_property_values, lines 2083-2120`

`s = raw.trim()`. While s is non-empty: if s starts with `[[id:` — find the first ']' after the prefix (uuid), require the next char to be '[', find the first ']' after that (label); push `(label, uuid)`; consume exactly `5 + uuidLen + 1 + 1 + labelLen + 1 + 1` bytes; `s = s.slice(consumed).trimStart()`; continue. If the `[[id:` shape is malformed at any of those steps, push `(s, null)` for the ENTIRE remaining string and break. If s does not start with `[[id:`, push `(s, null)` and break. Empty/whitespace-only input returns an EMPTY array. Consequences: `[[id:A][x]] [[id:B][y]]` → two ref values (legacy space-joined form); `In Progress` → one value `"In Progress"` (spaces and commas are NOT separators); `[[id:A][x]] tail` → `(x, A)` then `("tail", null)`. Nested links inside a label are NOT handled here (unlike walk_link) — the first inner ']' terminates the label.

**Why it matters**: Splitting free text on commas or spaces would shatter values like 'In Progress' into fragments; not consuming the space-joined legacy form would lose every multi-ref property written by older builds.

### R31. Per (block, drawer key) group, exactly one `block_properties` row is attempted, with resolved property_id, computed source, display key and a comma-joined legacy `value`.

**Rust**: `load_into_sqlite, lines 366-413`

`property_id = resolve_drawer_key(key, prop_def_ids, prop_slug_to_ids)`. `source = "tag"` iff property_id resolved AND some tag of this block has a (tag, property_id) entry in tag_prop_set; otherwise `"adhoc"` (including when property_id is null). Dedup the parsed values by exact `(value, refId)` pair, keeping FIRST occurrence order. `legacy_value = dedupedValues.map(v => v.value).join(", ")` (comma + space). `display_key = prop_def_names[property_id] ?? key` when resolved, else the raw key. Insert `INSERT OR IGNORE INTO block_properties (fresh uuid, block_id, display_key, legacy_value, source, property_id, now, now)` — OR IGNORE against UNIQUE(block_id, key). Then re-read the effective row id: `SELECT id FROM block_properties WHERE block_id = ? AND key = ?`, falling back to the generated uuid if the select fails.

**Why it matters**: The key column holds the property NAME (not the slug) when resolved — a port that stores the slug makes the UNIQUE(block_id,key) collisions land differently and changes which duplicate survives. The OR IGNORE + re-select pattern is what lets two drawer keys mapping to the same name merge instead of erroring.

### R32. Each parsed value becomes one `block_property_values` row at its array index, and free-text values get an auto-created backing block placed under Library.

**Rust**: `load_into_sqlite, lines 414-443`

For `(pos, (val, refId))` over the deduped list: if `refId` is present use it as `actual_ref_id`; otherwise mint a fresh uuid, `INSERT INTO blocks (newId, val, NULL, now, now)` and `INSERT INTO placements (fresh uuid, newId, LIBRARY_BLOCK_ID, "z" + newId.slice(0,4), now)` and use newId. Then `INSERT OR IGNORE INTO block_property_values (fresh uuid, actual_prop_id, val, actual_ref_id, pos, now, now)` — OR IGNORE against UNIQUE(property_id, position). `ref_block_id` is therefore NEVER null on the read path, and `position` is a dense 0-based integer per property row.

**Why it matters**: Every property value must have a backing block so the UI can render it as an outline item (rule §10). The `z`-prefixed Library position deliberately sorts these auto-blocks after normal `a…`/`b…` keys.

### R33. Post-pass 1 — any UUID that came back as a heading is removed from `trash` (the org file wins).

**Rust**: `load_into_sqlite, lines 457-460`

`DELETE FROM trash WHERE block_id IN (SELECT id FROM blocks)`. Runs immediately after the tree loop, BEFORE the template and resurrection passes — so blocks resurrected later as stubs stay trashed.

**Why it matters**: Ordering is load-bearing: moving this after the resurrection pass would un-trash every block that is merely mentioned by a pill.

### R34. Post-pass 2 — orphan template markers are cleared.

**Rust**: `load_into_sqlite, lines 471-475`

`UPDATE blocks SET template_tag = NULL WHERE template_tag IS NOT NULL AND template_source_id IS NULL`. Idempotent.

**Why it matters**: A template_tag without a source blocks re-seeding and paints a tinted bullet on ordinary content.

### R35. Post-pass 3 — empty template copies whose source is gone/empty are trashed, under three safety gates.

**Rust**: `load_into_sqlite, lines 486-503`

`INSERT OR REPLACE INTO trash (block_id, trashed_at) SELECT b.id, now FROM blocks b WHERE b.template_tag IS NOT NULL AND b.content = '' AND b.id NOT IN (SELECT block_id FROM trash) AND (SELECT COUNT(*) FROM placements WHERE block_id = b.id) = 1 AND NOT EXISTS (a non-trashed child placement) AND NOT EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = b.id)`.

**Why it matters**: Without the three gates this would delete user work that happens to sit under a templated row.

### R36. Post-pass 4 — tag-template broadcast runs `sync_tag_template` for every DISTINCT tag in block_tags, which creates blocks and REORDERS children.

**Rust**: `load_into_sqlite lines 511-524; commands/blocks.rs sync_tag_template 446-467, ensure_template_seeded 474-559, promote_template_children_to_top 569-607, find_or_create_tag_block 309-346`

For each distinct tag: `find_or_create_tag_block` looks for a non-trashed block with `content = tag` placed directly under TAGS_BLOCK_ID; if absent it creates one (fresh uuid, position `"a" + (MAX(CAST(position AS INTEGER)) + 1)` over Tags' children — CAST of 'a0' is 0, so this is almost always "a1"). Then for every block carrying that tag: `ensure_template_seeded` recursively mirrors the tag block's subtree — source children are non-trashed, non-property-definition, `content != ''`, ordered by position; an existing copy is matched by `template_source_id` under the same parent (and back-filled if the copy is empty and the source is not); otherwise a new block is created with `template_tag = tag`, `template_source_id = srcChildId`, and the SOURCE's position string, plus a fresh placement. Then `promote_template_children_to_top` re-sequences ALL non-trashed children of the tagged block with `index_to_key(0..n)`, templated children (template_tag not null) first, each group keeping its relative order.

**Why it matters**: This is a write that happens during a 'read' — positions assigned by the tree loop can be overwritten here for any tagged block, and new blocks appear that were never in the org file. A port that omits it loses template propagation; a port that runs it before the tree loop corrupts ordering.

### R37. Post-pass 5 — resurrection: UUIDs referenced by inline links or property values but with no block row get stub blocks.

**Rust**: `load_into_sqlite, lines 538-599; extract_inline_links 2062-2081`

Collect `content_linked: Map<uuid,label>` by running `extract_inline_links` over the content of every NON-TRASHED block (first label wins per uuid). Collect `prop_linked: Map<uuid,value>` from `SELECT ref_block_id, value FROM block_property_values WHERE ref_block_id IS NOT NULL` (first value wins). For each content-linked uuid: if no blocks row exists, insert `(uuid, label, NULL, now, now)`; additionally create a Library placement at position `"z" + uuid.slice(0, min(4, len))` UNLESS the uuid is in the `trashed_set` snapshot taken at the start of the load. For each prop-linked uuid NOT already in content_linked: create the stub with NO placement (orphan). Iteration order over these maps is a Rust HashMap (nondeterministic), which only matters for placement-id values, not for content.

**Why it matters**: Without stubs, pills click through to a blank page; with Library placements for trashed uuids, deleted blocks reappear in the Library on every reload.

### R38. `extract_inline_links` is a deliberately naive scanner, distinct from walk_link.

**Rust**: `extract_inline_links, lines 2062-2081`

Repeatedly `indexOf("[[id:")`; uuid = up to the next ']' (break if none); if the char after that ']' is not '[', advance past the uuid and continue (no pair emitted); else label = up to the next ']' (break if none); emit `(uuid, label)`; resume scanning immediately after the label's ']'. Nested links yield the INNER pair as a separate entry and the outer label is cut at the inner ']'. No trailing-prose requirement — this finds mentions anywhere in the text.

**Why it matters**: Using walk_link here instead would miss the inner uuids of nested pills and leave them unresurrected.

### R39. Post-pass 6 — any block still referenced by a property value is untrashed; then trash rows with no matching block are pruned.

**Rust**: `load_into_sqlite, lines 606-619`

`DELETE FROM trash WHERE block_id IN (SELECT DISTINCT ref_block_id FROM block_property_values WHERE ref_block_id IS NOT NULL)` followed by `DELETE FROM trash WHERE block_id NOT IN (SELECT id FROM blocks)`. Both run after resurrection, so property-value stubs created moments earlier do keep their trash rows removed by the first statement.

**Why it matters**: A live value reference contradicts 'trashed'; leaving the row makes the value invisible to search and autocomplete.

### R40. Post-pass 7 — empty property slots are seeded for every tagged block missing a bound property.

**Rust**: `load_into_sqlite, lines 623-648`

Select `bt.block_id, tp.property_id, b.content` from `block_tags bt JOIN tag_properties tp ON tp.tag = bt.tag JOIN blocks b ON b.id = tp.property_id` where no `block_properties` row exists for that (block_id, property_id). For each: `INSERT OR IGNORE INTO block_properties (fresh uuid, block_id, key = property def's content, value = '', source = 'tag', property_id, now, now)`. No `block_property_values` rows are created.

**Why it matters**: These empty rows are what makes the property panel show a tag's full schema; note the key is the property NAME, matching the drawer-derived rows so the UNIQUE(block_id,key) index dedupes correctly.

### R41. Post-pass 8 — Library citizenship backfill for tagged blocks.

**Rust**: `load_into_sqlite, lines 662-733`

Select DISTINCT `bt.block_id` from block_tags where the block is not in trash, is not one of the five anchors (…0001 Root, …0002 Library, …0003 Days, …0004 Tags, …0005 Properties — FAVORITES …0006 is NOT excluded here), and has no existing placement with `parent_id = LIBRARY_BLOCK_ID`. Then read `child_count = COUNT(*) FROM placements WHERE parent_id = LIBRARY_BLOCK_ID` once and, for each such block, insert a placement under Library at `index_to_key(child_count)` incrementing child_count per insert. Property-value-only refs are deliberately NOT given Library placements.

**Why it matters**: Tagging a heading in Emacs would otherwise leave the block unreachable from the Library on reload; the starting count is taken from existing placements so keys can collide with pre-existing `z…` keys (allowed — placements have no uniqueness on position).

### R42. Post-pass 9 — duplicate (block_id, parent_id) placements are collapsed, keeping the lowest rowid.

**Rust**: `load_into_sqlite, lines 722-729`

`DELETE FROM placements WHERE id IN (SELECT id FROM placements WHERE rowid NOT IN (SELECT MIN(rowid) FROM placements GROUP BY block_id, parent_id))`. 'Lowest rowid' means the earliest-inserted row wins, i.e. the first occurrence in document order.

**Why it matters**: Duplicate keys crash/warn in the React outline renderer and make a block appear twice; the MIN(rowid) rule also decides which position string survives.

### R43. Finalization order: COMMIT, then conditional FTS rebuild, then re-enable foreign keys.

**Rust**: `load_into_sqlite, lines 731-749`

`COMMIT;` — then if a `blocks_fts` table exists in sqlite_master, run `INSERT INTO blocks_fts(blocks_fts) VALUES('rebuild');` OUTSIDE the transaction (the FTS triggers are unreliable during a bulk DELETE+INSERT with FKs off). Finally `PRAGMA foreign_keys=ON;`. Any error before COMMIT leaves the transaction open and FKs off — there is no rollback handler.

**Why it matters**: Skipping the rebuild leaves full-text search silently stale after every reload.

### R44. Table-by-table summary of what the read path writes.

**Rust**: `load_into_sqlite 94-750; load_property_definitions 1332-1392; load_tag_properties 1400-1520`

blocks: 6 anchors (content ''), every non-clone heading, every property definition, every auto-created free-text value block, every resurrection stub, every template copy created by sync_tag_template. `type` is always NULL. placements: one per non-level-1 heading, one per sole-link heading, one per property definition (under Properties), one per free-text value block (under Library, `z…`), one per content-linked resurrection stub (under Library, `z…`, unless trashed), one per Library backfill, plus template-copy placements. block_tags: one per (heading, supertag). block_properties: one per (block, resolved display key) from drawers, plus one empty row per missing tag-bound property. block_property_values: one per parsed value, position 0..n-1, ref_block_id never null. property_definitions: one per Properties-anchor direct child, plus any minted from legacy `:SCHEMA_KEYS:` names. tag_properties: one per (tag, property_id) from `:SCHEMA:`, `:SCHEMA_KEYS:`, or sole-link grandchildren. block_search_queries: one per `kind='search'` block with a `:QUERY:`. tag_schemas (legacy, only if the table exists): mirrors the `:SCHEMA_KEYS:` path. trash: never wiped, only pruned/augmented by post-passes. graph_node_positions: untouched.

**Why it matters**: This is the complete write surface; anything else the port writes during load will be blown away by the next load's DELETE and will silently diverge from the org file.

### R45. Column defaults you must replicate because the read path relies on them rather than specifying them.

**Rust**: `db/schema.rs V1/V4/V5 + db/mod.rs ALTER TABLE probes (lines 82, 386-452)`

placements.is_reference INTEGER NOT NULL DEFAULT 0 (normal placements omit the column); placements.position is TEXT (not REAL) since V2; block_properties.value TEXT NOT NULL DEFAULT ''; block_properties.source has CHECK(source IN ('tag','adhoc','trashed')); block_property_values.position INTEGER NOT NULL DEFAULT 0 and ref_block_id REFERENCES blocks(id) ON DELETE SET NULL; property_definitions.type TEXT NOT NULL DEFAULT 'text', multi INTEGER NOT NULL DEFAULT 1; tag_properties.position INTEGER NOT NULL DEFAULT 0, PK (tag, property_id). Unique indexes that shape the OR IGNORE / OR REPLACE behaviour: uq_placements_block_parent(block_id,parent_id), uq_block_properties_block_key(block_id,key), uq_block_property_values_property_position(property_id,position).

**Why it matters**: Every `INSERT OR IGNORE` / `INSERT OR REPLACE` in the loader depends on one of these unique indexes existing; without them the loader produces duplicates instead of dedup.


## Data shapes

### OrgBlock

```ts
interface OrgBlock {
  /** star count; 1-based. `* Root` => 1 */
  level: number;
  /** heading text with the trailing `  :tag:tag:` run removed */
  content: string;
  /** value of :ID:, trimmed; null when absent */
  id: string | null;
  /** supertags parsed off the heading, in file order */
  tags: string[];
  /** :CREATED: parsed to epoch ms; null when absent or unparseable */
  created_at: number | null;
  /** user drawer lines, in file order, duplicates kept; RESERVED_KEYS excluded */
  properties: Array<[key: string, value: string]>;
  /** legacy :SCHEMA_KEYS: comma-separated property NAMES (Tags section only) */
  schema_keys: string[];
  /** :SCHEMA: whitespace-separated property-definition UUIDs (Tags section only) */
  schema_ids: string[];
  /** :TYPE: (Properties section only) */
  prop_type: string | null;
  /** :MULTI: — true only for the literal string "true" */
  prop_multi: boolean | null;
  /** :KIND: e.g. "search"; empty string normalised to null */
  kind: string | null;
  /** :QUERY: raw JSON string, single line; empty normalised to null */
  query_json: string | null;
  /** :TEMPLATE_TAG: */
  template_tag: string | null;
  /** :TEMPLATE_SOURCE: */
  template_source_id: string | null;
}
```

Produced as a FLAT array in document order by `parse` — no children pointers. The hierarchy exists only as `level` and is reconstructed by the consumer's parent stack. The same array is scanned three times (property definitions, tag properties, tree).

### ParsedPropertyValue

```ts
type ParsedPropertyValue = [displayText: string, refBlockId: string | null];

function parsePropertyValues(raw: string): ParsedPropertyValue[];
```

Empty/whitespace input → []. Leading `[[id:UUID][label]]` tokens are consumed one after another (space-separated legacy form); the first non-link remainder becomes a single plain-text value and terminates the scan. Nested links are not handled (first inner ']' ends the label).

### SolePlacementHeading

```ts
type SolePlacement = { uuid: string; label: string; isReference: boolean } | null;

function parseSolePlacementHeading(headingText: string): SolePlacement;
```

`[[id:…][…]]` → isReference false; `[[ref:…][…]]` → true. Requires the WHOLE trimmed heading to be the link (trailing prose rejects). Label is flattened through flatten_org_label but is then discarded by the loader.

### LoaderLookups

```ts
interface LoaderLookups {
  propDefIds: Set<string>;                 // property_definitions.id
  propDefNames: Map<string, string>;       // id -> name (blocks.content)
  propSlugToIds: Map<string, string[]>;    // slugify(name) -> ids
  tagPropSet: Set<string>;                 // `${tag} ${propertyId}`
  trashedSet: Set<string>;                 // snapshot of trash.block_id
}
```

Built once between pass 2 and the tree loop (trashedSet is taken before the DELETEs). Never refreshed mid-loop — property definitions minted later in the same load are invisible to drawer-key resolution.

### SQLite rows written by the read path

```ts
interface BlockRow { id: string; content: string; type: null; kind: string|null; template_tag: string|null; template_source_id: string|null; created_at: number; updated_at: number; }
interface PlacementRow { id: string; block_id: string; parent_id: string; position: string; created_at: number; is_reference: 0|1; }
interface BlockTagRow { block_id: string; tag: string; created_at: number; }
interface BlockPropertyRow { id: string; block_id: string; key: string; value: string; source: 'tag'|'adhoc'; property_id: string|null; created_at: number; updated_at: number; }
interface BlockPropertyValueRow { id: string; property_id: string; value: string; ref_block_id: string; position: number; created_at: number; updated_at: number; }
interface PropertyDefinitionRow { id: string; type: string; multi: 0|1; created_at: number; updated_at: number; }
interface TagPropertyRow { tag: string; property_id: string; position: number; created_at: number; }
interface BlockSearchQueryRow { block_id: string; query_json: string; updated_at: number; }
```

`blocks.type` is always null on this path. `block_properties.property_id` is the property_definitions id (nullable for ad-hoc). `block_property_values.ref_block_id` is never null on this path (free-text values get an auto-created block). All created_at/updated_at values on rows the loader synthesises use the single `now` captured at the start of the load; `blocks.created_at` alone can come from `:CREATED:`.

### Well-known ids

```ts
const ROOT       = '00000000-0000-0000-0000-000000000001';
const LIBRARY    = '00000000-0000-0000-0000-000000000002';
const DAYS       = '00000000-0000-0000-0000-000000000003';
const TAGS       = '00000000-0000-0000-0000-000000000004';
const PROPERTIES = '00000000-0000-0000-0000-000000000005';
const FAVORITES  = '00000000-0000-0000-0000-000000000006';
const ANCHOR_IDS = [ROOT, LIBRARY, DAYS, TAGS, PROPERTIES, FAVORITES];
const RESERVED_KEYS = ['ID','CREATED','SCHEMA_KEYS','SCHEMA','TYPE','MULTI','KIND','QUERY','TEMPLATE_TAG','TEMPLATE_SOURCE'];
```

All six anchors are pre-created as empty blocks; only the first five are excluded from the Library-citizenship backfill. Anchors are recognised by ID at ANY nesting level — the Properties/Tags sections are found by id, not by position or title, except for the legacy level-1 untitled-id fallback.


## Traps

- Drawer lines must start at column 0. `parse` only does `trim_end()`, so an Emacs-indented `  :PROPERTIES:` / `  :ID: x` is invisible: the drawer never opens and every heading in that file loses its ID (and therefore gets a fresh uuid each load). Do NOT 'improve' this by trimming the start — it changes which files round-trip.

- `parse_heading_tags` requires exactly the 3-byte sequence `"  :"` (two spaces) and uses rfind, not a regex anchored at end-of-line. `Title :tag:` (one space) is entirely content. And when SOME tokens in the colon run are invalid (contain spaces/punctuation), they are dropped while the valid ones are kept and the whole run is still removed from the content — a lossy path that must be reproduced exactly.

- `:MULTI:` defaults to TRUE when the drawer key is absent but FALSE for any value other than the literal lowercase string "true". `:TYPE:` defaults to "text". Treating absent as false (the natural TS default) inverts cardinality for every legacy definition.

- A sole-link heading is a placement ONLY when the heading has no `:ID:` drawer. With an `:ID:`, the same text becomes a real block whose content is the literal link markup. Check `id == null` first.

- `parse_org_link` / `parse_sole_placement_heading` must REJECT trailing prose. `***** [[id:UUID][Name]] sent me a recording` is content, not a clone. A naive `/^\[\[id:([^\]]+)\]\[(.*)\]\]$/` also breaks on nested links — you need the depth walk (`[[id:` +5, `[[ref:` +6, `]]` -1).

- `extract_inline_links` and `walk_link` are intentionally DIFFERENT parsers. The resurrection pass uses the naive one (so it finds inner uuids of nested pills); placement/tag-link detection uses the depth-walking one. Unifying them changes which blocks get resurrected.

- `parse_property_values` does not split on commas or spaces for free text — `In Progress` is one value. Multi-values arrive either as repeated drawer lines (current writer) or as space-joined `[[id:…]]` tokens on one line (legacy). Both must be supported, and repeated lines must be MERGED into one group before positions are assigned, or the UNIQUE(property_id, position) index drops everything after the first line.

- `sibling_index` is per PARENT and is shared by clone-link placements and real blocks, and it is NOT advanced by skipped headings. Using a global counter, or advancing on skipped rows, yields sparse keys that break the serializer's byte-idempotency even though the sort order looks right.

- Clone-link headings are not pushed onto the parent stack. Any heading nested underneath one silently re-parents to the clone's parent. This is current behaviour, not a bug to fix during the port.

- `index_to_key` buckets by digit COUNT with cumulative offsets (10 slots in 'a', 100 in 'b', 1000 in 'c'…), not by 10 per letter. `index_to_key(10)` is `"b00"`, not `"b0"`; `"b0"` is rejected as malformed by the JS fractional-indexing library.

- The Properties anchor's children are handled ONLY by pass 1 and are then skipped in the tree loop; the Tags anchor's children are handled by BOTH passes (pass 2 reads the schema, the tree loop materialises the tag block and its template children). Skipping Tags children the way Properties children are skipped deletes every tag template on reload.

- `load_property_definitions`' `position_counter` is never reset between sections, and the legacy `:SCHEMA_KEYS:` minting path uses `"a" + position` (e.g. "a10") rather than `index_to_key`. Reproduce both quirks or property ordering under the Properties anchor differs.

- `trash` is deliberately NOT truncated, and `trashed_set` is snapshotted BEFORE anything is deleted. The order of the trash post-passes matters: heading-backed uuids are untrashed first, resurrection stubs are created after (trashed uuids get a block row but no Library placement), then property-referenced uuids are untrashed, then trash rows with no block are pruned.

- Loading is not read-only. `sync_tag_template` runs inside the load and can create blocks, create placements, and RE-SEQUENCE every child of every tagged block (templated children forced to the top via `index_to_key(0..n)`), overwriting positions the tree loop just assigned. So the position of a child in the org file is not necessarily its position in SQLite after a load.

- Foreign keys must be OFF for the whole transaction. tag_properties rows can point at property_definitions that don't exist, block_property_values can point at blocks inserted later, and placements can point at parents inserted later. Turning FKs on inside the load makes legacy files fail outright.

- Anchor blocks never take `:CREATED:` from the file, because the pre-create runs first and the ON CONFLICT clause deliberately omits created_at. Same for any heading whose id already exists (e.g. duplicated `:ID:` headings — the first one's created_at wins, the last one's content wins).

- `resolve_drawer_key` returns None (ad-hoc) for a plain slug that maps to 2+ definitions, and returns None IMMEDIATELY on a failed `prop@…` or `slug@prefix` lookup without falling through to the plain-slug attempt. Adding a fallback would attach values to the wrong property definition.

- `block_properties.key` stores the property's display NAME (from the definition block's content) when the drawer key resolves, and the raw drawer key otherwise. Storing the slug instead changes the UNIQUE(block_id, key) collision set and therefore which duplicate property survives.

- Everything that isn't a heading or a drawer line is discarded — org body text, `#+TITLE:` keywords, blank lines, `:LOGBOOK:` drawers (their contents will be parsed as user properties if they sit between a `:PROPERTIES:` and `:END:` pair, otherwise ignored). Do not add body-text support during the port.

- Rust `HashMap` iteration order is nondeterministic, and the resurrection pass iterates two HashMaps. Only placement/block-row insertion ORDER (hence rowid) varies, which can matter for the MIN(rowid) placement dedup. Don't rely on insertion order for correctness in the port; match on content instead.
