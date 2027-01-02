import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { BASELINE_SCHEMA, BASELINE_VERSION } from '../schema.js'
import { DATABASE_VERSION, MIGRATIONS, runMigrations } from './index.js'

const versionOf = (db: DatabaseSync) => db.prepare('PRAGMA user_version').get()?.['user_version']
const schemaOf = (db: DatabaseSync) => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all()
const tablesOf = (db: DatabaseSync) =>
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => row['name'])

describe('the instance’s migrations', () => {
  it('give a new database the eighteen tables, at the version of this build', () => {
    const db = new DatabaseSync(':memory:')
    runMigrations(db)
    expect(DATABASE_VERSION).toBe(BASELINE_VERSION + MIGRATIONS.length)
    expect(versionOf(db)).toBe(DATABASE_VERSION)
    expect(tablesOf(db)).toEqual([
      'authors',
      'blocks',
      'devices',
      'handles',
      'inbox',
      'inbox_marks',
      'inbox_waits',
      'listed_keys',
      'node_links',
      'node_releases',
      'operator',
      'operator_code',
      'profiles',
      'removals',
      'requests_seen',
      'rules',
      'takedowns',
      'taken_down',
    ])
  })

  it('bring a database of the baseline up to this build, and keep what it held', () => {
    const db = new DatabaseSync(':memory:')
    db.exec(BASELINE_SCHEMA)
    db.exec(`PRAGMA user_version = ${BASELINE_VERSION}`)
    db.prepare("INSERT INTO authors (author, registered_at) VALUES ('ana', '2026-12-23T10:15:00Z')").run()
    runMigrations(db)
    expect(versionOf(db)).toBe(DATABASE_VERSION)
    expect(tablesOf(db)).toContain('inbox')
    expect(db.prepare('SELECT count(*) AS rows FROM authors').get()?.['rows']).toBe(1)
  })

  it('let a takedown go with every address it covers, and keep the other’s', () => {
    const db = new DatabaseSync(':memory:')
    db.exec('PRAGMA foreign_keys = ON')
    runMigrations(db)
    db.exec(`
      INSERT INTO authors (author, registered_at) VALUES ('ana', '2026-12-23T10:15:00Z');
      INSERT INTO takedowns (author, node, taken_down_at, reason) VALUES ('ana', 'trip', '2027-01-01T10:00:00Z', 'a'), ('ana', 'ferry', '2027-01-01T11:00:00Z', 'b');
      INSERT INTO taken_down (author, id, node) VALUES ('ana', 'trip', 'trip'), ('ana', 'ferry', 'trip'), ('ana', 'ferry', 'ferry');
      DELETE FROM takedowns WHERE node = 'trip';
    `)
    expect(db.prepare('SELECT id, node FROM taken_down').all()).toEqual([{ id: 'ferry', node: 'ferry' }])
  })

  it('hold one operator, one code and each key once in a list', () => {
    const db = new DatabaseSync(':memory:')
    runMigrations(db)
    const at = '2027-01-02T10:00:00Z'
    db.prepare('INSERT INTO operator VALUES (1, ?, ?)').run('ana', at)
    expect(() => db.prepare('INSERT INTO operator VALUES (2, ?, ?)').run('bea', at)).toThrow('CHECK')
    db.prepare('INSERT INTO operator_code VALUES (1, ?, ?)').run('digest', at)
    expect(() => db.prepare('INSERT INTO operator_code VALUES (2, ?, ?)').run('digest', at)).toThrow('CHECK')
    const list = db.prepare('INSERT INTO listed_keys VALUES (?, ?, ?)')
    for (const name of ['handles', 'rooms', 'barred']) list.run(name, 'bea', at)
    expect(() => list.run('handles', 'bea', at)).toThrow('UNIQUE')
    expect(() => list.run('friends', 'bea', at)).toThrow('CHECK')
  })

  it('change nothing when they run again', () => {
    const db = new DatabaseSync(':memory:')
    runMigrations(db)
    db.prepare("INSERT INTO authors (author, registered_at) VALUES ('ana', '2026-12-23T10:15:00Z')").run()
    const before = schemaOf(db)
    runMigrations(db)
    expect(schemaOf(db)).toEqual(before)
    expect(versionOf(db)).toBe(DATABASE_VERSION)
    expect(db.prepare('SELECT count(*) AS rows FROM authors').get()?.['rows']).toBe(1)
  })

  it('refuse a database written by a newer instance', () => {
    const db = new DatabaseSync(':memory:')
    runMigrations(db)
    db.exec(`PRAGMA user_version = ${DATABASE_VERSION + 1}`)
    expect(() => {
      runMigrations(db)
    }).toThrow('written by a newer instance')
  })

  it('leave a database that another program made as it is', () => {
    const db = new DatabaseSync(':memory:')
    db.exec('CREATE TABLE notes (text TEXT)')
    expect(() => {
      runMigrations(db)
    }).toThrow("not an instance's")
    expect(tablesOf(db)).toEqual(['notes'])
  })
})
