// Port of the `compare_values_sql_tests` module in
// src-tauri/src/commands/search.rs. The bound parameters are plain strings
// here, so the Rust's `collect_params` ToSql unwrapping has no counterpart —
// the params array is compared directly.

import { describe, it, expect } from 'vitest'
import type { TypedValue } from '@aleph/shared'
import { compareValuesSql } from './search.js'

describe('compareValuesSql', () => {
  it('empty values collapses to false', () => {
    const params: string[] = []
    const sql = compareValuesSql('p1', 'lt', [], params)
    expect(sql).toBe('1=0')
    expect(params).toHaveLength(0)
  })

  it('number compare casts to real', () => {
    const params: string[] = []
    const values: TypedValue[] = [
      { type: 'number', raw: '2', refBlockId: null },
    ]
    const sql = compareValuesSql('p1', 'gte', values, params)
    expect(sql).toContain('AS REAL) >= CAST(? AS REAL)')
    expect(params).toEqual(['p1', '2'])
  })

  it('date compare reads the value string\'s first day', () => {
    const params: string[] = []
    const values: TypedValue[] = [
      { type: 'date', raw: '2026-05-07', refBlockId: null },
    ]
    const sql = compareValuesSql('p1', 'lt', values, params)
    expect(sql).toContain('substr(bpv.value, 1, 10) < ?')
    expect(sql).not.toContain('AS REAL')
    expect(params).toEqual(['p1', '2026-05-07'])
  })

  it('date constant today resolves at compile time', () => {
    const params: string[] = []
    const values: TypedValue[] = [
      { type: 'date', raw: '', refBlockId: null, dateConstant: 'today' },
    ]
    compareValuesSql('p1', 'lt', values, params)
    expect(params[0]).toBe('p1')
    // YYYY-MM-DD shape is what we bind for today.
    const today = params[1] ?? ''
    expect(today).toHaveLength(10)
    expect(today.slice(4, 5)).toBe('-')
    expect(today.slice(7, 8)).toBe('-')
  })

  it('ref value compares ref_block_id, or a pill of it beside text', () => {
    const params: string[] = []
    const values: TypedValue[] = [
      { type: 'free', raw: 'label', refBlockId: 'abc-123' },
    ]
    const sql = compareValuesSql('p1', 'eq', values, params)
    expect(sql).toContain('bpv.ref_block_id = ?')
    // A pill of it beside text: the value's block links it, by the links table (EA5).
    expect(sql).toContain("FROM block_links vl WHERE vl.target = ? AND vl.kind = 'id'")
    expect(params).toEqual(['p1', 'abc-123', 'abc-123'])
  })

  it('multiple values or join', () => {
    const params: string[] = []
    const values: TypedValue[] = [
      { type: 'number', raw: '1', refBlockId: null },
      { type: 'number', raw: '2', refBlockId: null },
    ]
    const sql = compareValuesSql('p1', 'eq', values, params)
    // One EXISTS, the two values OR-joined inside it (ANY value satisfies).
    // Behaviour against real rows: org-sync/search-property-values.test.ts.
    expect(sql.match(/EXISTS/g)).toHaveLength(1)
    expect(params).toEqual(['p1', '1', '2'])
  })
})
