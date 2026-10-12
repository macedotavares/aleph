// An org file bundled as text: Vite's `?raw` import (first-run.ts).
declare module '*.org?raw' {
  const text: string
  export default text
}
