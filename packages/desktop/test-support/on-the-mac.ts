// Every timing is judged on the Mac (docs/testing.md, In the cloud). The
// cloud's container and GitHub's machine are slower and shared, so a bound
// set from the Mac's runs fails there with nothing broken
// (macedotavares/aleph-backlog#1268).

/**
 * A bound in milliseconds on the work's own speed, held on the Mac alone:
 * `ms` there, and `Infinity` on any other machine, where the test's counts
 * still hold. A bound that tells two behaviours apart by far more than a
 * machine's speed (a second's git against 250 ms) needs none.
 */
export function onTheMac(ms: number): number {
  return process.platform === 'darwin' ? ms : Infinity
}
