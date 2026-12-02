// What a step of a rename's catch-up costs the main process, and when what the steps rendered lands (EA15b part 2d and 2e; E107, docs/plans/e107-large-month-landing.md).

/**
 * What a step of a rename's catch-up costs the main process, and its bounds
 * (EA15b part 2d, docs/plans/ea15-the-budgets.md, decisions 6 and 7).
 */
export interface StepCosts {
  /** What a step may take, in ms: under the 50 ms budget, with room for its landing. */
  targetMs: number
  /** A step's cost whatever it marks. */
  fixedMs: number
  /** Each file a step renders, whatever its size (EA15b part 2e). */
  fileMs: number
  /** Rendering a file the writer holds, a MB of it. */
  renderMsPerMb: number
  /** Reading the copy of a file the writer doesn't hold, a MB. */
  readMsPerMb: number
  /** Cutting that copy by heading, a MB. */
  cutMsPerMb: number
  /** Each holder marked. */
  holderMs: number
  /** The holders a step marks at most. */
  maxHolders: number
  /** The files a step's holders are in at most. */
  maxFiles: number
  /** The holders a step takes of its first file before its cost is asked. */
  minHolders: number
  /** The rows a read of the holders' list takes. */
  gatherChunk: number
  /** The rows a step reads of the list at most. */
  gatherRows: number
  /** A list this short is read and marked in one step. */
  gatherInline: number
  /**
   * The holders a node's first rendering step takes at most, and its second
   * twice as many: their reads are cold (EA15b part 2e).
   */
  firstHolders: number
  /** The holders whose heading's file a step finds, at most (E107). */
  resolveChunk: number
  /**
   * The characters a step renders in a Library month at most, counted as the
   * pages its holders are in, and always one page at least (E107).
   */
  stepChars: number
  /** The characters of a large month's pages kept ahead past which they land, whatever the cadence (E107). */
  landChars: number
}

/**
 * Measured in the app at 28k and 56k blocks, with a large save's bytes made
 * off the main process (decision 9). A file up to about 5 MB takes 250
 * holders a step. Each file a step renders costs 5 ms of its own (part 2e,
 * decision 14: a step in four files took 34 ms against 21 in one at 56k),
 * so a step in one file plans as it did with 6 ms fixed; and a node's first
 * two steps take 60 and 120 holders at most (decision 13), since every part
 * of a first step runs at about twice its warm cost. A Library month the
 * writer holds costs no render per MB (E107, docs/plans/e107-catch-up-memory.md,
 * decision 8): a step renders its holders' pages alone, whatever the
 * month's size.
 */
export const STEP_COSTS: StepCosts = {
  targetMs: 40,
  fixedMs: 1,
  fileMs: 5,
  renderMsPerMb: 1.2,
  readMsPerMb: 1.2,
  cutMsPerMb: 1.8,
  holderMs: 0.11,
  maxHolders: 250,
  maxFiles: 4,
  minHolders: 25,
  gatherChunk: 2000,
  gatherRows: 4000,
  gatherInline: 2000,
  firstHolders: 60,
  // E107 (docs/plans/e107-catch-up-memory.md): the file of each of a node's
  // holders is found before any of them is rendered, so a Library month's
  // holders are rendered together, by page. 2,000 a step, as many as a read
  // of the list takes.
  resolveChunk: 2000,
  // A step renders the pages its holders are in. At 100k the largest steps
  // rendered 3.7 to 4.0 M characters, in 25 to 39 ms; at a million, with no
  // bound, 30 M in 121 ms, and the month's pages kept ahead ran the main
  // process out of memory. The time each holder costs (`holderMs`) leaves
  // these characters out: at the bound a step renders for about 30 ms.
  stepChars: 4 * 1_048_576,
  // A large month's pages kept ahead land past 64 Mi characters (E107, the
  // user's answer of 2026-12-02): 64 MiB of the file, as its size is read,
  // and 128 MiB as the two-byte text the writer holds, with their cuts beside.
  landChars: 64 * 1_048_576,
}

/** What a step's file costs it: its render, and its read and cut when the writer doesn't hold it (`planStep`). */
export function fileCost(f: { mb: number; held: boolean; byPages?: boolean }, costs: StepCosts): number {
  return costs.fileMs + (f.held && f.byPages === true ? 0 : costs.renderMsPerMb * f.mb) + (f.held ? 0 : (costs.readMsPerMb + costs.cutMsPerMb) * f.mb)
}

/** Whether a step reads and cuts the file first, in steps of their own: one the writer doesn't hold, too large to read, cut and render in one step. */
export function primesFirst(f: { mb: number; held: boolean; byPages?: boolean }, costs: StepCosts): boolean {
  return !f.held && costs.fixedMs + fileCost(f, costs) + costs.minHolders * costs.holderMs > costs.targetMs
}

/** Whether a file of `bytes` is too large to read, cut and render in one step: a Library month that size is a large month, caught up on its own (E107). */
export function tooLargeForAStep(bytes: number, costs: StepCosts = STEP_COSTS): boolean {
  return primesFirst({ mb: bytes / 1_048_576, held: false }, costs)
}

/**
 * What a rename's catch-up rendered lands this long after the first step
 * that rendered since the last save's render (EA15b part 2e, decision 9,
 * the user's answer of 2026-11-20): a large file is written about once a
 * second, where it was written once a step.
 */
const CATCH_UP_LAND_MS = 1000
/**
 * Or once the steps hold this many files ahead of the folder: the writer
 * keeps each until its save, so the bound keeps its memory to two steps'
 * worth of small files.
 */
const CATCH_UP_LAND_FILES = 8

/**
 * Whether what a rename's catch-up rendered lands now (EA15b part 2e,
 * decision 9; E107, the user's answer of 2026-12-02): a large month the
 * steps work on lands at their end or past `landChars` alone (`owed`),
 * whatever the second; small files a second after the first step that
 * rendered since the last landing, at eight files ahead, or when owed.
 */
export function landNow(ahead: { files: number; month: boolean; owed: boolean }, waitedMs: number): boolean {
  if (ahead.month) return ahead.owed
  return ahead.owed || waitedMs >= CATCH_UP_LAND_MS || ahead.files >= CATCH_UP_LAND_FILES
}
