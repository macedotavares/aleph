// Motion timing tokens. Mirror the CSS custom properties in styles/global.css
// so motion components and CSS transitions share one vocabulary.
export const MOTION = {
  quick: 0.12,
  base: 0.2,
  flow: 0.32,
  ease: [0.32, 0.72, 0, 1] as [number, number, number, number],
}
