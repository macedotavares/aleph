import { OutlinerV2 } from './components/OutlinerV2.js'
import { ROOT_BLOCK_ID } from '@aleph/shared'

export default function App() {
  return (
    <div
      style={{
        fontFamily: 'system-ui, -apple-system, sans-serif',
        maxWidth: '720px',
        margin: '0 auto',
        padding: '48px 24px',
      }}
    >
      <OutlinerV2 rootId={ROOT_BLOCK_ID} />
    </div>
  )
}
