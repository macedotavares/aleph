import { placesSaver } from '../lib/graph-saves.js'
import { localDataService } from '../services/local-data-service.js'

/** The window's places go up in one line, a batch at a time (E105, `placesSaver`). */
const saveInTurns = placesSaver((places) => localDataService.saveGraphPlaces(places))

// The calls the Graph's build effect makes of the main process, handed to
// it from here: a component reaches no service (rule 1). The same functions
// at every render, so the effect never runs again for them.
const graphCalls = {
  saveInTurns,
  getBlockTags: (blockId: string) => localDataService.getBlockTags(blockId),
  graphNames: (slots: readonly number[]) => localDataService.graphNames(slots),
}

/** The Graph's calls to the main process that its build effect makes. */
export function useGraphCalls(): typeof graphCalls {
  return graphCalls
}
