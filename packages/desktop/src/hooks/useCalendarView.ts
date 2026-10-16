import { useCallback, useEffect, useState } from 'react'

// Settings › Calendar › Continuous scrolling (VZ2,
// docs/plans/virtualization.md): the days in one list, newest first, in
// place of a page per day. A view setting of this Mac, kept as the text
// settings are, and followed across windows by the `storage` event.

const STORAGE_KEY = 'aleph.calendarContinuous'

/** The Calendar shows its days as one continuous list. */
export function readCalendarContinuous(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    // A view setting: the paged calendar is a fine answer.
    return false
  }
}

export function useCalendarContinuous(): { continuous: boolean; setContinuous: (on: boolean) => void } {
  const [continuous, setState] = useState(readCalendarContinuous)
  // A change in another window (W1), or in Settings while the Calendar shows.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) setState(readCalendarContinuous()) }
    const onLocal = () => setState(readCalendarContinuous())
    window.addEventListener('storage', onStorage)
    window.addEventListener(CHANGED_EVENT, onLocal)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(CHANGED_EVENT, onLocal)
    }
  }, [])
  const setContinuous = useCallback((on: boolean) => {
    try {
      if (on) localStorage.setItem(STORAGE_KEY, 'true')
      else localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Applied in this window all the same.
    }
    setState(on)
    // The `storage` event reaches the other windows only; this one hears this.
    window.dispatchEvent(new Event(CHANGED_EVENT))
  }, [])
  return { continuous, setContinuous }
}

const CHANGED_EVENT = 'aleph:calendar-view-changed'
