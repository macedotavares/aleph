// A worker thread's TypeScript run through tsx, for a test: the thread
// starts here, registers tsx, and imports the entry the test names in
// ALEPH_TSX_WORKER_ENTRY, which the thread's copy of the environment holds.
import { register } from 'tsx/esm/api'

register()
await import(process.env['ALEPH_TSX_WORKER_ENTRY'])
