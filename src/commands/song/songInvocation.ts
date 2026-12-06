import { createStore } from 'zustand'

// Its own module so lib/util/songUtil can reach the store without importing
// song.ts, which imports songUtil back. Re-exported from song.ts.
type SongInvocation = {
  ready: boolean
  setReady: (ready: boolean) => void
}
export const songInvocation = createStore<SongInvocation>((set) => ({
  ready: false,
  setReady: (ready: boolean) => set({ ready }),
}))
