import { createContext, useCallback, useContext, useState } from 'react'

interface DataVersionContextValue {
  version: number
  bump: () => void
}

const DataVersionContext = createContext<DataVersionContextValue>({
  version: 0,
  bump: () => {},
})

export function DataVersionProvider({ children }: { children: React.ReactNode }) {
  const [version, setVersion] = useState(0)
  const bump = useCallback(() => setVersion((v) => v + 1), [])
  return (
    <DataVersionContext.Provider value={{ version, bump }}>
      {children}
    </DataVersionContext.Provider>
  )
}

export function useDataVersion() {
  return useContext(DataVersionContext)
}
