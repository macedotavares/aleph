// A test opens its workspace at once: the wait for a workspace's base (`electron/main/base-wait.ts`, up to two
// minutes) is off unless a test turns it on with `vi.stubEnv('ALEPH_BASE_WAIT_MS', …)`. A test that prunes the
// index leaves its earlier device folder looking like another computer's, which would hold the next open.
process.env.ALEPH_BASE_WAIT_MS = '0'
