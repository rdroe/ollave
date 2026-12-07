import { songInvocation } from '../../commands/song/songInvocation'
import { mem } from '../../core/mem'
import { setLatestMap, suspendRealtimeTick } from '../../core/observables'
import {
  startCueObservable,
  stopCueObservable,
} from '../../core/observables/songObservables'
import { initLatestOrNewSong } from '../fetch'
import { mapSongToMidiTicks } from '../mapSongToTicks'
import { SongRecord } from '../types'

export { getRandomWord } from './songNamesUtil'

export const onLoadSongCallbacks: ((song: SongRecord) => void)[] = []
export const addSongLoadCallback = (callback: (song: SongRecord) => void) => {
  onLoadSongCallbacks.push(callback)
}

export async function init() {
  const doc = document.querySelector('body')
  if (doc) {
    doc.style.backgroundColor = 'darkblue'
  }

  await initLatestOrNewSong()
  const loadedSong = mem().song
  if (loadedSong) {
    onLoadSongCallbacks.forEach((callback) => {
      callback(loadedSong)
    })
  }

  // start and pause the song to get observable set up
  setLatestMap(mapSongToMidiTicks())
  startCueObservable()
  stopCueObservable()
  suspendRealtimeTick()
  songInvocation.setState({ ready: true })
}

