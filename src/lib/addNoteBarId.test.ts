import { beforeEach, describe, expect, it, vi } from 'vitest'

// See multiTrack.test.ts: the sounding layer needs Web Audio, and nothing here
// sounds a note.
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

import { addNoteToBar } from './addNote'
import { loadAndInitSongAndTracks } from './fetch'
import { getPhaseId, buildPhaseTrackIndex } from './trackResolve'
import { resetDb, seedSong } from './util/testSongFixture'

/**
 * A note added by hand must carry `barId`.
 *
 * Playback resolves a note's TRACK from this tag: `getPhaseId` reads it, the
 * phase name selects the track, and the track selects the instrument. A note
 * without it resolves to no phase and falls back to track 0, so it plays on
 * the first track's instrument however it was authored — which made every
 * CLI-added note on a drum (or any non-first) track silently play the piano.
 */
describe('addNoteToBar tags the bar it was added to', () => {
  beforeEach(async () => {
    await resetDb()
  })

  const twoTrack = {
    name: 'add-note song',
    tracks: [
      { name: 'Lead', channel: 0, phases: [{ name: 'intro', barCount: 2 }] },
      { name: 'Kit', channel: 1, phases: [{ name: 'beat', barCount: 2 }] },
    ],
  }

  it('stamps barId when the caller did not supply one', async () => {
    const { songId } = await seedSong(twoTrack)
    await loadAndInitSongAndTracks(songId)

    const note = await addNoteToBar('c2', 'beat:0', [
      ['barDelay', [0]],
      ['duration', [48]],
      ['velocity', [110]],
    ])

    expect(note.tags).toContain('barId=beat:0')
    expect(note.tagsObj.barId?.[0]).toBe('beat:0')
  })

  it('resolves that note to the track that owns its phase', async () => {
    const { songId } = await seedSong(twoTrack)
    await loadAndInitSongAndTracks(songId)

    const note = await addNoteToBar('c2', 'beat:0', [['barDelay', [0]]])

    const phaseName = getPhaseId(note.tags)
    expect(phaseName).toBe('beat')
    // Track 1, not the default track 0 — the whole point of the tag.
    expect(buildPhaseTrackIndex(mem().tracks)[phaseName as string]).toBe(1)
  })

  it('does not overwrite a barId the caller supplied', async () => {
    const { songId } = await seedSong(twoTrack)
    await loadAndInitSongAndTracks(songId)

    const note = await addNoteToBar('c2', 'beat:0', [
      ['barDelay', [0]],
      ['barId', ['beat:1']],
    ])

    expect(note.tags.filter((t) => t.startsWith('barId='))).toEqual([
      'barId=beat:1',
    ])
  })
})
