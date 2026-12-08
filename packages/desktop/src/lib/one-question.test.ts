import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { oneQuestion } from './one-question.js'

describe('oneQuestion', () => {
  it('shows the question to its dialog until it is answered', async () => {
    const q = oneQuestion<{ by: string }>()
    const { result } = renderHook(() => q.useQuestion())
    expect(result.current).toBeNull()
    let answer: Promise<boolean> | undefined
    act(() => {
      answer = q.ask({ by: 'text' })
    })
    expect(result.current).toEqual({ by: 'text' })
    act(() => {
      q.answer(true)
    })
    expect(result.current).toBeNull()
    await expect(answer).resolves.toBe(true)
  })

  it('answers a waiting question no when another is asked', async () => {
    const q = oneQuestion<string>()
    const first = q.ask('first')
    const second = q.ask('second')
    await expect(first).resolves.toBe(false)
    q.answer(true)
    await expect(second).resolves.toBe(true)
  })

  it('keeps each question apart from another asker’s', () => {
    const a = oneQuestion<string>()
    const b = oneQuestion<string>()
    const { result } = renderHook(() => b.useQuestion())
    act(() => {
      void a.ask('a')
    })
    expect(result.current).toBeNull()
    a.answer(false)
  })
})
