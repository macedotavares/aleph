// A stand-in for the Loro port, which step 5 writes in its place (M6,
// docs/plans/m6-phone-peer.md): `ports/node-module.ts` hands it to the
// engine's `require('loro-crdt')`, so the bundle builds and loads now. Any
// use of it throws, naming the step.

const missing = (name: string): never => {
  throw new Error(`not on the phone yet: loro-crdt's ${name} (the Loro port is step 5 of M6)`)
}

/** `loro-crdt` as the engine's files require it, every member of which throws until step 5. */
export const loroPort: object = new Proxy(
  {},
  {
    get: (_target, key) => (typeof key === 'symbol' || key === 'then' || key === '__esModule' ? undefined : missing(key)),
  },
)
