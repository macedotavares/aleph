// A file Vite serves and names by its URL (`import url from '…?url'`): the
// pdf.js worker (MD1, src/lib/pdf.ts).
declare module '*?url' {
  const url: string
  export default url
}
