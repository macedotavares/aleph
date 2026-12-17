import { useState } from 'react'
import { useListLayout } from '../../contexts/ListLayoutContext.js'
import { cardThumbMade, makeCardThumb } from '../../lib/card-thumbs.js'
import { assetUrl } from '../../lib/render-links.js'

// A card's picture (docs/plans/page-icons-and-covers.md, part 4): a band
// across the card's top, above its bullet and text, 16:9 to the card's width,
// the picture cropped at its centre or, with Fit, shown whole on the band's
// tint. A decoration of the card's dress (rule §10), drawn in the row's
// `above` slot from the picture its list worked out (`ViewPlace.picture`).
// The band holds its room in the surface's tint while the picture decodes,
// then the picture fades in at `quick`; one decoded before shows at once,
// as a card leaving the window and coming back does. The picture loads only
// as it nears the window, and decodes off the main thread. A big picture is
// drawn small (part 4b, `lib/card-thumbs.ts`): the card asks for its copy,
// has one drawn when there is none yet, and shows the picture itself only
// when no copy can be drawn.

/** The pictures decoded since the window opened, by path: one shown again needs no fade. */
const decoded = new Set<string>()

/** Where a card's picture comes from: its copy as served, its copy just drawn, or the picture itself. */
type Source = 'copy' | 'drawn' | 'whole'

const urlOf = (path: string, source: Source): string =>
  source === 'whole' ? assetUrl(path) : source === 'drawn' ? `${assetUrl(path, 'thumb')}?drawn` : assetUrl(path, 'thumb')

export function CardPicture({ path }: { path: string }) {
  const fit = useListLayout()?.fit === true
  const [source, setSource] = useState<Source>(() => (cardThumbMade(path) ? 'drawn' : 'copy'))
  const [shown, setShown] = useState(() => decoded.has(path))
  const [atOnce] = useState(shown)
  const show = () => {
    decoded.add(path)
    setShown(true)
  }
  // No copy kept yet: one is drawn, then asked for again.
  const missed = () => {
    if (source !== 'copy') return
    void makeCardThumb(path).then((made) => {
      setSource(made ? 'drawn' : 'whole')
    })
  }
  return (
    <div className={fit ? 'card-picture is-fit' : 'card-picture'} data-card-picture={path}>
      <img
        className={['card-picture-img', shown ? 'is-shown' : null, atOnce ? 'is-at-once' : null].filter(Boolean).join(' ')}
        src={urlOf(path, source)}
        alt=""
        draggable={false}
        loading="lazy"
        decoding="async"
        onLoad={show}
        onError={missed}
      />
    </div>
  )
}
