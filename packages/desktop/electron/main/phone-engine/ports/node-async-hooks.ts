// `node:async_hooks` on the phone (M6, docs/plans/m6-phone-peer.md, step 4):
// the engine runs on one thread with no other task beside a call, so a store
// is a value set while a function runs and put back after it. It doesn't
// follow work past an `await`. The audit is its one user, and the audit's
// async hooks, which only run under `ALEPH_AUDIT`, throw.

import { notOnThePhone } from './host.js'

export class AsyncLocalStorage<T> {
  private store: T | undefined = undefined

  getStore(): T | undefined {
    return this.store
  }

  run<R>(store: T, fn: (...args: unknown[]) => R, ...args: unknown[]): R {
    const before = this.store
    this.store = store
    try {
      return fn(...args)
    } finally {
      this.store = before
    }
  }

  exit<R>(fn: (...args: unknown[]) => R, ...args: unknown[]): R {
    const before = this.store
    this.store = undefined
    try {
      return fn(...args)
    } finally {
      this.store = before
    }
  }

  enterWith(store: T): void {
    this.store = store
  }

  disable(): void {
    this.store = undefined
  }
}

export function createHook(): never {
  return notOnThePhone('async_hooks.createHook')
}
