// Seeded violations of the React hooks rules and of the JSX attribute that
// puts text in as markup.

declare function useEffect(effect: () => void, deps?: readonly unknown[]): void
declare namespace JSX {
  interface IntrinsicElements {
    div: Record<string, unknown>
  }
}

export function Row({ count }: { count: number }): null {
  // seed: react-hooks/exhaustive-deps
  useEffect(() => { console.error(count) }, [])
  return null
}

export function helper(flag: boolean): void {
  if (flag) {
    // seed: react-hooks/rules-of-hooks
    useEffect(() => undefined, [])
  }
}

export function Html({ html }: { html: string }): JSX.Element {
  // seed: aleph/no-dangerously-set-inner-html
  return <div dangerouslySetInnerHTML={{ __html: html }} />
}
