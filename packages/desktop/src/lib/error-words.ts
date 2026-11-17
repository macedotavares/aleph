// An error from the main process, in words a toast can show: the bridge's
// prefix ("Error invoking remote method 'aleph:…': ") and the service's
// ("AppError: InvalidInput: ") taken off, so what's left is the sentence
// the service wrote for you.

export function errorWords(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback
  const words = err.message
    .replace(/^Error invoking remote method '[^']+': /, '')
    .replace(/^(App)?Error: /, '')
    .replace(/^(InvalidInput|NotFound|Database error|I\/O error): /, '')
    .trim()
  return words === '' ? fallback : words
}
