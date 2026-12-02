// Seeded violations of the rule that a catch rethrows, logs or says why.

export function swallow(run: () => void): void {
  try {
    run()
    // seed: aleph/catch-explains
  } catch {
    return
  }
}

export function swallowAsync(): void {
  // seed: aleph/catch-explains
  void Promise.reject(new Error('seeded')).catch(() => undefined)
}
