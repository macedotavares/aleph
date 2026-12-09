import { vi } from 'vitest'

/** The keys of `T` whose value is a function. */
type MethodKey<T> = { [K in keyof T]: T[K] extends (...args: never[]) => unknown ? K : never }[keyof T]

/**
 * The mock behind `object[name]`, for a module the test replaced with `vi.mock`.
 * A mock never reads `this`, so naming the method by its key says so where
 * `vi.mocked(object.name)` reads as a method taken off its object.
 */
export function mockedMethod<T extends object, K extends MethodKey<T>>(object: T, name: K): ReturnType<typeof vi.mocked<T[K]>> {
  return vi.mocked(object[name])
}
