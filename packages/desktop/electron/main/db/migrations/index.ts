// Migration runner — a faithful port of src-tauri/src/db/mod.rs `init_db`.
//
// Structure mirrors the Rust exactly: V1-V13 are gated on the stored schema
// version, V14-V18 are unconditional column probes (SQLite has no
// IF NOT EXISTS for ALTER TABLE), and several unconditional repair passes run
// every startup because some development databases had their version bumped
// past a gate before that migration's body existed.
//
// Most of the data-migration bodies are dead code against a fresh database,
// which is what Electron always starts with — the SQLite index is derived and
// rebuilt from the org file. They are ported anyway: rule §6 says migrations
// are forward-only and never edited, and keeping them means an old database
// still upgrades correctly if one is ever pointed at.
//
// One file per migration (rule §6), `vNN.ts`, split out of the single
// `db/migrations.ts` on 2026-09-30 with every body unchanged. A new migration
// is a new file, called at the end of the list below.

import type { Database } from 'better-sqlite3'
import * as schema from '../schema.js'
import { blockPropertiesSql, rebuildBlockProperties } from './support.js'
import { v01 } from './v01.js'
import { v02 } from './v02.js'
import { v03 } from './v03.js'
import { v04 } from './v04.js'
import { v05 } from './v05.js'
import { v06 } from './v06.js'
import { v07 } from './v07.js'
import { v08 } from './v08.js'
import { v09 } from './v09.js'
import { v10 } from './v10.js'
import { v11 } from './v11.js'
import { v12 } from './v12.js'
import { v13 } from './v13.js'
import { v14 } from './v14.js'
import { v15 } from './v15.js'
import { v16 } from './v16.js'
import { v17 } from './v17.js'
import { v18 } from './v18.js'
import { v19 } from './v19.js'
import { v20 } from './v20.js'
import { v21 } from './v21.js'
import { v22 } from './v22.js'
import { v23 } from './v23.js'
import { v24 } from './v24.js'
import { v25 } from './v25.js'
import { v26 } from './v26.js'
import { v27 } from './v27.js'
import { v28 } from './v28.js'
import { v29 } from './v29.js'
import { v30 } from './v30.js'
import { v31 } from './v31.js'
import { v32 } from './v32.js'
import { v33 } from './v33.js'
import { v34 } from './v34.js'
import { v35 } from './v35.js'
import { v36 } from './v36.js'
import { v37 } from './v37.js'
import { v38 } from './v38.js'
import { v39 } from './v39.js'
import { v40 } from './v40.js'
import { v41 } from './v41.js'
import { v42 } from './v42.js'
import { v43 } from './v43.js'
import { v44 } from './v44.js'
import { v45 } from './v45.js'
import { v46 } from './v46.js'
import { v47 } from './v47.js'

export function runMigrations(db: Database): void {
  db.exec(schema.CREATE_SCHEMA_VERSION)

  const versionRow = db.prepare('SELECT version FROM schema_version LIMIT 1').get() as
    | { version: number }
    | undefined
  const version = versionRow?.version ?? 0

  v01(db, version)
  v02(db, version)
  v03(db, version)
  v04(db, version)
  v05(db, version)
  v06(db, version)
  v07(db, version)
  v08(db, version)
  v09(db, version)
  v10(db, version)
  v11(db, version)
  v12(db, version)
  v13(db, version)
  v14(db)
  v15(db)
  v16(db)
  v17(db)
  v18(db)
  v19(db)
  v20(db)
  v21(db)
  v22(db)
  v23(db)
  v24(db)
  v25(db)
  v26(db)
  v27(db)
  v28(db)
  v29(db)
  v30(db)
  v31(db)
  v32(db)
  v33(db)
  v34(db)
  v35(db)
  v36(db)
  v37(db)
  v38(db)
  v39(db)
  v40(db)
  v41(db)
  v42(db)
  v43(db)
  v44(db)
  v45(db)
  v46(db)
  v47(db)

  if (version < schema.SCHEMA_VERSION) {
    db.prepare('DELETE FROM schema_version').run()
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(schema.SCHEMA_VERSION)
  }

  // Final unconditional repair: V10/V11's ordering problems left some
  // databases unreachable by version-gated migrations. No-op once correct.
  const bpSql = blockPropertiesSql(db)
  if (bpSql !== '' && !bpSql.includes("'trashed'")) rebuildBlockProperties(db)
}