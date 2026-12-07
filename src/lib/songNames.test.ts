import { beforeEach, describe, expect, it, vi } from 'vitest'

// See multiTrack.test.ts.
vi.mock('./music', () => ({
  playTriads: () => undefined,
  isReady: () => true,
  TRACK_IDX_IDX: 4,
  DEFAULT_TRACK_IDX: 0,
  setTrackInstruments: () => undefined,
  setTrackInstrument: () => undefined,
  getTrackInstrument: () => 'piano',
  isRelativeMusicNote: (note: unknown[]) => typeof note[0] === 'string',
}))

import { mem } from '../core/mem'

import { initNewSong } from './fetch'
import { installStubDocument, resetDb } from './util/testSongFixture'

/**
 * lib/fetch has to be able to name a new song by itself. This file must not
 * import songUtil, directly or through a barrel: the word list used to be
 * loaded there, and a module graph without it waited out initNewSong's 3 s cap
 * and then named the song by timestamp.
 */
describe('naming a new song from lib/fetch alone', () => {
  beforeEach(async () => {
    await resetDb()
  })

  it('takes a word from the list instead of the timestamp fallback', async () => {
    const restoreDocument = installStubDocument()
    try {
      await initNewSong()
    } finally {
      restoreDocument()
    }

    const name = mem().song?.name
    expect(name).toBeTruthy()
    expect(name).not.toMatch(/^song-\d+$/)
  })
})
