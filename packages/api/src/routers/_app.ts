import { router } from '../trpc.js'
import { blocksRouter } from './blocks.js'

export const appRouter = router({
  blocks: blocksRouter,
})
