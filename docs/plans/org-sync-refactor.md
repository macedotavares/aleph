# Plan: Org Sync Refactor

**Branch**: `claude/fix-cloned-blocks-bugs-KVCWm`

## Goals

1. Remove `org::sync()` from the write path so IPC commands return immediately.
2. Fix the N+1 query problem in `serialize()` so syncs are fast regardless of workspace size.

---

## Part 1 — Decouple org sync from the write path

### Problem

Every write command (create block, update block, move placement, etc.) currently:
1. Acquires the DB mutex
2. Writes to SQLite
3. Calls `org::sync()` — which serializes the entire tree to disk
4. Returns

This means every IPC call blocks on file I/O. The user feels this as keystroke latency at scale.

### Fix: Channel-based background flusher

**In `packages/desktop/src-tauri/src/lib.rs`:**

Add a `OrgSyncTx` managed state wrapping a `std::sync::mpsc::Sender<()>`.

In `setup`, spawn a background thread that:
1. Blocks on `sync_rx.recv()` until a signal arrives
2. Drains any further signals with `recv_timeout(1s)` — resets timer on each one
3. After 1s of silence, acquires the DB lock and calls `org::sync()`
4. Loops forever

```rust
pub struct OrgSyncTx(pub std::sync::mpsc::SyncSender<()>);

// In setup():
let (sync_tx, sync_rx) = std::sync::mpsc::sync_channel::<()>(1);

// Clone what the thread needs
let org_path_bg = org_path.clone();
let db_arc = // pass Arc<Mutex<Connection>> — see note below

std::thread::spawn(move || {
    loop {
        sync_rx.recv().ok();
        loop {
            match sync_rx.recv_timeout(std::time::Duration::from_millis(1000)) {
                Ok(_) => continue,
                Err(_) => break,
            }
        }
        let conn = db_arc.lock().unwrap();
        if let Err(e) = org::sync(&conn, &org_path_bg) {
            eprintln!("[org] background sync failed: {e}");
        }
    }
});

app.manage(OrgSyncTx(sync_tx));
```

> **Note on sharing the connection**: `rusqlite::Connection` is not `Send`. The simplest
> fix is to change `DbState` from `Mutex<Connection>` to `Arc<Mutex<Connection>>` and
> clone the `Arc` for the background thread. Alternatively, open a second read-only
> connection in the background thread (SQLite WAL mode supports concurrent readers).
> Recommended: use `Arc<Mutex<Connection>>` — single writer, no WAL needed.

**Hook into app exit** for a final synchronous flush:

```rust
.on_window_event(|window, event| {
    if let tauri::WindowEvent::Destroyed = event {
        // Signal the background thread and give it a moment,
        // or call org::sync() directly here with the DB lock.
    }
})
```

**In every write command** (create_block, update_block, add_tag, remove_tag,
create_placement, move_placement, trash_block, restore_block):

```rust
// Remove:
crate::org::sync(&conn, &org_state.0)?;

// Add (after the SQLite write):
let _ = sync_tx.try_send(());
```

`try_send` on a `sync_channel(1)` drops the signal if one is already queued — that's
intentional, a queued signal already means "sync needed".

### Result

- Write commands return as soon as SQLite is updated (~microseconds).
- Org file is written at most 1s after the last mutation.
- On crash, worst case: 1s of mutations missing from org file. On next launch,
  `load_into_sqlite` rebuilds SQLite from the org file, so the org file remains
  authoritative and SQLite self-heals.

---

## Part 2 — Fix N+1 queries in `serialize()`

### Problem

`write_block()` is recursive. For each block it runs:
- 1 query: `SELECT content, created_at FROM blocks WHERE id = ?`
- 1 query: `SELECT tag FROM block_tags WHERE block_id = ?`
- 1 query: `SELECT b.id FROM placements p JOIN blocks b ... WHERE p.parent_id = ?`

For a 500-block workspace: ~1500 queries per sync.

### Fix: Load everything upfront, walk in memory

Replace `serialize()` and `write_block()` with versions that do 3 queries total:

```rust
fn serialize(conn: &Connection) -> Result<String, rusqlite::Error> {
    // 1. All non-trashed blocks: id → (content, created_at)
    let mut block_stmt = conn.prepare(
        "SELECT id, content, created_at FROM blocks \
         WHERE id NOT IN (SELECT block_id FROM trash)"
    )?;
    let blocks: HashMap<String, (String, i64)> = block_stmt
        .query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))?
        .filter_map(|r| r.ok())
        .collect();

    // 2. All tags: block_id → [tag, ...]
    let mut tag_stmt = conn.prepare(
        "SELECT block_id, tag FROM block_tags ORDER BY block_id, tag ASC"
    )?;
    let mut tags: HashMap<String, Vec<String>> = HashMap::new();
    for row in tag_stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
        if let Ok((bid, tag)) = row {
            tags.entry(bid).or_default().push(tag);
        }
    }

    // 3. All placements: parent_id → [child_id, ...] (in position order)
    let mut pl_stmt = conn.prepare(
        "SELECT parent_id, block_id FROM placements \
         WHERE block_id NOT IN (SELECT block_id FROM trash) \
         ORDER BY parent_id, position ASC"
    )?;
    let mut children: HashMap<String, Vec<String>> = HashMap::new();
    for row in pl_stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
        if let Ok((pid, bid)) = row {
            children.entry(pid).or_default().push(bid);
        }
    }

    // 4. Linked IDs — scan content in memory (no extra query)
    let linked_ids = collect_linked_ids_from_map(&blocks);

    let mut out = String::new();
    write_block_mem(
        ROOT_BLOCK_ID, 1, &mut out,
        &blocks, &tags, &children, &linked_ids,
    );
    Ok(out)
}
```

`write_block_mem` does zero SQL — it just walks the in-memory maps recursively.

### Result

- Serialize goes from O(N) queries to 3 queries.
- For 500 blocks: 3 queries vs 1500. For 5000 blocks: 3 queries vs 15000.

---

## File Checklist

| File | Change |
|------|--------|
| `src-tauri/src/lib.rs` | Add `OrgSyncTx` state; spawn background flush thread; hook exit |
| `src-tauri/src/commands/blocks.rs` | Replace `org::sync()` with `sync_tx.try_send(())` |
| `src-tauri/src/commands/placements.rs` | Same |
| `src-tauri/src/commands/trash.rs` | Same |
| `src-tauri/src/org/mod.rs` | Rewrite `serialize()` + `write_block()` to use bulk queries |

---

## Order of Implementation

1. **Part 2 first** (safer, self-contained, no behaviour change) — rewrite `serialize()`.
   Add tests: serialize a known SQLite state, assert org output matches expected.

2. **Part 1 second** — add background thread and remove sync from commands.
   Test: write a block, assert org file is unchanged immediately, updated after ~1s.

3. **Final-flush on exit** — wire up `on_window_event` or Tauri's `RunEvent::Exit`.
