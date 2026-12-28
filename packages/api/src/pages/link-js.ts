// The one script of the pages, for a node's private link (docs/plans/network.md, rule 28).
// What lets someone in stands after the link's `#`, which no browser sends, so the instance
// can't know that the address was a whole link. The script reads it on the reader's computer
// and hands it to Aleph, by the scheme the app answers. It sends nothing anywhere.
//
// A prototype: the finished page unlocks the node and shows it (`network-2-links.md`, 2b).

export const LINK_JS = `const parts = new URLSearchParams(location.hash.slice(1))
const offer = document.getElementById('link')
if (offer !== null && ['r', 'n', 'i', 's'].every((name) => parts.has(name))) {
  offer.querySelector('a').href = 'aleph://join?' + parts
  offer.hidden = false
  const none = document.getElementById('none')
  if (none !== null) none.hidden = true
}
`
