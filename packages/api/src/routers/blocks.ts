import { z } from 'zod'
import { router, publicProcedure } from '../trpc.js'
import { blocksService } from '../services/blocks.js'

export const blocksRouter = router({
  health: publicProcedure.query(async () => {
    return blocksService.health()
  }),
})
