// The index's schema (docs/plans/no-legacy-paths.md).
//
// The baseline of 2026-10-13: the schema the 47 development migrations had
// built, written out whole. No index made before it is upgraded: an index at
// another version is rebuilt from the org file, keeping the trash list, graph
// positions and image widths, which the open reconciles with their copies in
// the folder's `.aleph/` (`../open-workspace.ts`, `../workspace-files.ts`).
// A schema change from here on is a migration in
// `./migrations/`, forward-only, after this baseline.
//
// The version is SQLite's `user_version`: the baseline is 1, and each
// migration after it adds one.

export const BASELINE_VERSION = 1

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** The kind, as SQL over the row `r` (`NEW`, or the table in the backfill). */
/**
 * What a block's text holds (FD3, docs/plans/fields.md), as SQL over the
 * row `r`: `date`, `link`, `number`, or nothing. A code block holds none.
 * The content-kind triggers below run it on every write, the load included.
 */
export function contentKindSql(r: string): string {
  const c = `${r}.content`
  const t = `trim(${c})`
  const dayLinks = DAYS.map(d => `${c} GLOB '*][[]${d}, *'`).join(' OR ')
  return `CASE
    WHEN ${r}.kind = 'code' THEN NULL
    WHEN ${c} GLOB '*<[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'
      OR ${c} GLOB '*[[][0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'
      OR ${dayLinks} THEN 'date'
    WHEN instr(${c}, '[[') > 0 OR instr(${c}, '://') > 0 THEN 'link'
    WHEN ${t} <> '' AND ${t} NOT GLOB '*[^0-9.,+-]*' AND ${t} GLOB '*[0-9]*' THEN 'number'
    ELSE NULL
  END`
}

/** Every table, index, view and trigger, in the order they are made. */
export const BASELINE_SCHEMA = `
CREATE TABLE blocks (
    id          TEXT PRIMARY KEY,
    content     TEXT NOT NULL DEFAULT '',
    type        TEXT,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL,
    kind TEXT,
    template_tag TEXT,
    template_source_id TEXT,
    note TEXT NOT NULL DEFAULT '',
    task_state TEXT,
    closed_at INTEGER,
    planning TEXT,
    code_header TEXT,
    aliases TEXT,
    last_repeat INTEGER
);

CREATE TABLE block_tags (
    block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    tag         TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    PRIMARY KEY (block_id, tag)
);

CREATE INDEX idx_block_tags_block_id ON block_tags(block_id);

CREATE TABLE placements (
    id          TEXT PRIMARY KEY,
    block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    parent_id   TEXT REFERENCES blocks(id) ON DELETE CASCADE,
    position    TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    is_reference INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE block_property_values (
  id           TEXT PRIMARY KEY,
  property_id  TEXT NOT NULL REFERENCES block_properties(id) ON DELETE CASCADE,
  value        TEXT NOT NULL DEFAULT '',
  ref_block_id TEXT REFERENCES blocks(id) ON DELETE SET NULL,
  position     INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);

CREATE INDEX idx_block_property_values_property_id ON block_property_values(property_id);

CREATE INDEX idx_block_property_values_ref_block_id ON block_property_values(ref_block_id);

CREATE TABLE property_definitions (
  id         TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
  type       TEXT NOT NULL DEFAULT 'text',
  multi      INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  values_mode TEXT NOT NULL DEFAULT 'freeform',
  suggest_saved INTEGER NOT NULL DEFAULT 1,
  default_value TEXT,
  set_by TEXT
);

CREATE TABLE tag_properties (
  tag         TEXT NOT NULL,
  property_id TEXT NOT NULL REFERENCES property_definitions(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL, required INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tag, property_id)
);

CREATE INDEX idx_tag_properties_tag ON tag_properties(tag);

CREATE INDEX idx_block_tags_tag ON block_tags(tag);

CREATE INDEX idx_blocks_updated_at ON blocks(updated_at);

CREATE VIRTUAL TABLE blocks_fts USING fts5(
    content,
    content='blocks',
    content_rowid='rowid'
);

CREATE UNIQUE INDEX uq_placements_block_parent
  ON placements(block_id, parent_id);

CREATE UNIQUE INDEX uq_block_property_values_property_position
  ON block_property_values(property_id, position);

CREATE TABLE "block_properties" (
    id          TEXT PRIMARY KEY,
    block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    key         TEXT NOT NULL,
    value       TEXT NOT NULL DEFAULT '',
    source      TEXT NOT NULL CHECK(source IN ('tag', 'adhoc', 'trashed')),
    property_id TEXT REFERENCES property_definitions(id),
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
);

CREATE INDEX idx_block_properties_block_id ON block_properties(block_id);

CREATE INDEX idx_block_properties_property_id ON block_properties(property_id);

CREATE UNIQUE INDEX uq_block_properties_block_key ON block_properties(block_id, key);

CREATE TABLE graph_node_positions (
    node_id    TEXT PRIMARY KEY,
    x          REAL NOT NULL,
    y          REAL NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE block_search_queries (
    block_id    TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
    query_json  TEXT NOT NULL,
    updated_at  INTEGER NOT NULL
);

CREATE TABLE org_preamble (id INTEGER PRIMARY KEY CHECK (id = 1), text TEXT NOT NULL);

CREATE TABLE tag_colors (tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE, color TEXT NOT NULL);

CREATE TABLE tag_extends (tag_id TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE, parent_id TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE, position INTEGER NOT NULL, PRIMARY KEY (tag_id, parent_id));

CREATE VIEW tag_lineage AS
WITH RECURSIVE
  live(id, name) AS (
    SELECT b.id, b.content FROM placements p JOIN blocks b ON b.id = p.block_id
    WHERE p.parent_id = '00000000-0000-0000-0000-000000000004'
      AND b.content != ''
      AND b.id NOT IN (SELECT block_id FROM trash)
  ),
  walk(tag_id, ancestor_id, depth, path) AS (
    SELECT id, id, 0, '/' || id || '/' FROM live
    UNION ALL
    SELECT w.tag_id, e.parent_id, w.depth + 1, w.path || e.parent_id || '/'
    FROM walk w
    JOIN tag_extends e ON e.tag_id = w.ancestor_id
    JOIN live l ON l.id = e.parent_id
    WHERE instr(w.path, '/' || e.parent_id || '/') = 0
  )
SELECT t.name AS tag, a.name AS ancestor, MIN(w.depth) AS depth
FROM walk w
JOIN live t ON t.id = w.tag_id
JOIN live a ON a.id = w.ancestor_id
GROUP BY w.tag_id, w.ancestor_id;

CREATE VIEW effective_tag_properties AS
SELECT tag, property_id, MAX(required) AS required, depth
FROM (
  SELECT l.tag AS tag, tp.property_id AS property_id, tp.required AS required, l.depth AS depth,
         MIN(l.depth) OVER (PARTITION BY l.tag, tp.property_id) AS nearest
  FROM tag_lineage l
  JOIN tag_properties tp ON tp.tag = l.ancestor
)
WHERE depth = nearest
GROUP BY tag, property_id;

CREATE INDEX idx_placements_parent_position ON placements(parent_id, position);

CREATE INDEX idx_block_properties_block_property ON block_properties(block_id, property_id);

CREATE TABLE tag_tasks (tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE, mode TEXT NOT NULL CHECK (mode IN ('on', 'off')), field_id TEXT, done_id TEXT, todo_id TEXT);

CREATE TABLE org_file_state (id INTEGER PRIMARY KEY CHECK (id = 1), sha256 TEXT NOT NULL, size INTEGER NOT NULL, written_at INTEGER NOT NULL, dirty INTEGER NOT NULL DEFAULT 0, build TEXT NOT NULL);

CREATE TABLE org_unwritten (block_id TEXT PRIMARY KEY);

CREATE TABLE search_fts_paused (id INTEGER PRIMARY KEY CHECK (id = 1));

CREATE VIRTUAL TABLE search_fts USING fts5(
      content, note,
      content = 'blocks', content_rowid = 'rowid',
      tokenize = 'trigram remove_diacritics 1'
    );

CREATE TRIGGER search_fts_insert AFTER INSERT ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO search_fts(rowid, content, note) VALUES (new.rowid, new.content, new.note);
    END;

CREATE TRIGGER search_fts_delete AFTER DELETE ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO search_fts(search_fts, rowid, content, note) VALUES ('delete', old.rowid, old.content, old.note);
    END;

CREATE TRIGGER search_fts_update AFTER UPDATE OF content, note ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO search_fts(search_fts, rowid, content, note) VALUES ('delete', old.rowid, old.content, old.note);
      INSERT INTO search_fts(rowid, content, note) VALUES (new.rowid, new.content, new.note);
    END;

CREATE TABLE asset_widths (
      block_id TEXT NOT NULL,
      path TEXT NOT NULL,
      width INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (block_id, path)
    );

CREATE TABLE block_hidden_fields (
      block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
      property_id TEXT NOT NULL REFERENCES property_definitions(id) ON DELETE CASCADE,
      created_at  INTEGER NOT NULL,
      PRIMARY KEY (block_id, property_id)
    );

CREATE TRIGGER blocks_fts_insert AFTER INSERT ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO blocks_fts(rowid, content) VALUES (new.rowid, new.content);
    END;

CREATE TRIGGER blocks_fts_delete AFTER DELETE ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO blocks_fts(blocks_fts, rowid, content) VALUES('delete', old.rowid, old.content);
    END;

CREATE TRIGGER blocks_fts_update AFTER UPDATE OF content ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO blocks_fts(blocks_fts, rowid, content) VALUES('delete', old.rowid, old.content);
      INSERT INTO blocks_fts(rowid, content) VALUES (new.rowid, new.content);
    END;

CREATE INDEX idx_blocks_aliases ON blocks(id) WHERE aliases IS NOT NULL;

CREATE TABLE tag_trails (tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE);

CREATE TABLE block_views (
      block_id          TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
      sort_by           TEXT,
      sort_property_id  TEXT REFERENCES property_definitions(id) ON DELETE SET NULL,
      sort_desc         INTEGER NOT NULL DEFAULT 0,
      group_property_id TEXT REFERENCES property_definitions(id) ON DELETE SET NULL,
      hide_done         INTEGER NOT NULL DEFAULT 0,
      updated_at        INTEGER NOT NULL
    );

CREATE TRIGGER blocks_content_kind_insert AFTER INSERT ON blocks BEGIN
  UPDATE blocks SET type = ${contentKindSql('NEW')} WHERE id = NEW.id;
END;

CREATE TRIGGER blocks_content_kind_update AFTER UPDATE OF content, kind ON blocks BEGIN
  UPDATE blocks SET type = ${contentKindSql('NEW')} WHERE id = NEW.id;
END;

CREATE INDEX idx_blocks_type ON blocks(type) WHERE type IS NOT NULL;

CREATE TABLE "trash" (
          block_id   TEXT PRIMARY KEY,
          trashed_at INTEGER NOT NULL
        );

CREATE INDEX idx_trash_trashed_at ON trash(trashed_at);

CREATE VIRTUAL TABLE notes_fts USING fts5(
      note,
      content = 'blocks', content_rowid = 'rowid'
    );

CREATE TRIGGER notes_fts_insert AFTER INSERT ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO notes_fts(rowid, note) VALUES (new.rowid, new.note);
    END;

CREATE TRIGGER notes_fts_delete AFTER DELETE ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO notes_fts(notes_fts, rowid, note) VALUES ('delete', old.rowid, old.note);
    END;

CREATE TRIGGER notes_fts_update AFTER UPDATE OF note ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO notes_fts(notes_fts, rowid, note) VALUES ('delete', old.rowid, old.note);
      INSERT INTO notes_fts(rowid, note) VALUES (new.rowid, new.note);
    END;
`
