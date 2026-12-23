export const config = {
  port: parseInt(process.env['PORT'] ?? '3001', 10),
  /** The folder holding the relay's logs (spike #1607). The relay's routes are mounted only when it is set. */
  relayDir: process.env['RELAY_DIR'] ?? null,
}
