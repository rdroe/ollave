import { createBrowserApp } from 'peprn/browser'

import { registerApp } from './lib/peprnApp'

import { addChord, addNote, arrange, chord, copy, debug, phase, song, tempo } from './commands'
import {
  deleteAllSongsAndTracks,
  deleteSongAndRelatedTracksAndPhasesBySongId,
  listSongs,
} from './commands/song/list'
import { music } from './lib'
import { updateTestMode } from './lib/schemas'
import { testRangeInner, testReadableRange, testRangeUtil } from './commands/rangeUtilTests/rangeUtilTests'
import { init as songInit } from './lib/util/songUtil'
import { createDimensionalExampleAlphadex } from './lib/songGanttDemos/dimensionalExampleAlphadex'
import { createDimensionalExampleDatetime } from './lib/songGanttDemos/dimensionalExampleDatetime'
import { createDimensionalExampleNumeric } from './lib/songGanttDemos/dimensionalExampleNumeric'
// import { playTriads } from './lib/music'
console.log('location.pathname', location.pathname)
if (location.pathname.includes('songGanttChart')) {
  updateTestMode(true)
  document.body.style.backgroundColor = 'green'
  document.body.style.color = 'white'
  console.log('creating range demo')
  createDimensionalExampleAlphadex()
  createDimensionalExampleNumeric()
  createDimensionalExampleDatetime()
  // populate the songGanttChart div with the song gantt chart
} else {
    document.body.onload = async () => {
    const { playTriads } = music
    document.body.onclick = () => {
      if (music.isReady()) {
        playTriads([['c3', 0.05, 0]])
        document.body.onclick = null
      } else {
        console.log('music is not ready')
      }
    }
    if (document.querySelector('meta[name="demo-app"]')) {
      updateTestMode(true)
      document.body.style.backgroundColor = 'blue'
      document.body.style.color = 'white'
      // peprn 1.0 hands the app back instead of keeping it in a singleton, so
      // ollave holds it — `fakeCli` has nothing to run against otherwise.
      // createBrowserApp is the textarea app (#cli, #cli-out, history); the
      // createApp that 'peprn/browser' also exports is the headless core.
      void createBrowserApp({
        id: 'cli',
        init: async () => {
          await songInit()
        },
        modules: {
          addNote,
          addChord,
          arrange,
          chord,
          copy,
          song,
          phase,
          listSongs,
          debug,
          deleteAllSongsAndTracks,
          deleteSongById: deleteSongAndRelatedTracksAndPhasesBySongId,
          tempo,
          testRange: testRangeInner,
          testReadableRange: testReadableRange,
          testRangeUtil: testRangeUtil,
        },
      }).then(registerApp)
    }
  }
}