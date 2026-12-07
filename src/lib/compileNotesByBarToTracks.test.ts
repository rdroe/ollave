import { beforeEach, describe, expect, it, vi } from 'vitest'

// See multiTrack.test.ts: the sounding layer needs Web Audio, and nothing
// here sounds a note.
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

import { loadAndInitSongAndTracks } from './fetch'
import { resetDb, seedSong, type SongSpec } from './util/testSongFixture'
import {
  compileNotesByBarToTracks,
  compileTracksToNotesByBar,
} from './util/schemaUtil'

/**
 * `compileNotesByBarToTracks` runs on every compile, so it has to stay linear
 * in the number of bars. These tests pin its BEHAVIOUR (assign live bars to
 * the owning track, prune bars the track still lists but the song no longer
 * has) so the loop can be restructured without changing what it does.
 */
const twoTrackSpec: SongSpec = {
  name: 'compile song',
  tracks: [
    {
      name: 'Lead',
      channel: 0,
      phases: [
        { name: 'intro', barCount: 2, notes: { 0: ['c3'], 1: ['e3'] } },
        { name: 'verse', barCount: 1, follows: ['intro'], notes: { 0: ['g3'] } },
      ],
    },
    {
      name: 'Bass',
      channel: 1,
      phases: [{ name: 'bassline', barCount: 2, notes: { 0: ['c2'], 1: ['g2'] } }],
    },
  ],
}

describe('compileNotesByBarToTracks', () => {
  beforeEach(async () => {
    await resetDb()
  })

  it('assigns every live bar to the track that owns its phase', async () => {
    const { songId } = await seedSong(twoTrackSpec)
    await loadAndInitSongAndTracks(songId)
    compileTracksToNotesByBar()

    // Start from empty per-track maps so the assignment itself is what is
    // being observed, not what the loader left behind.
    mem().tracks.forEach((track) => {
      track.notesByBar = {}
    })

    compileNotesByBarToTracks()

    const [lead, bass] = mem().tracks
    expect(Object.keys(lead.notesByBar).sort()).toEqual([
      'intro:0',
      'intro:1',
      'verse:0',
    ])
    expect(Object.keys(bass.notesByBar).sort()).toEqual([
      'bassline:0',
      'bassline:1',
    ])
    expect(lead.notesByBar['intro:1']).toHaveLength(1)
  })

  it('prunes bars a track still lists but the song no longer has', async () => {
    const { songId } = await seedSong(twoTrackSpec)
    await loadAndInitSongAndTracks(songId)
    compileTracksToNotesByBar()

    // A bar that was removed from the song (e.g. by a phase shrink) but is
    // still hanging around on the track record.
    const [lead, bass] = mem().tracks
    lead.notesByBar['intro:7'] = mem().notesByBar['intro:0']
    bass.notesByBar['bassline:9'] = mem().notesByBar['bassline:0']

    compileNotesByBarToTracks()

    expect(Object.keys(lead.notesByBar)).not.toContain('intro:7')
    expect(Object.keys(bass.notesByBar)).not.toContain('bassline:9')
    expect(Object.keys(lead.notesByBar).sort()).toEqual([
      'intro:0',
      'intro:1',
      'verse:0',
    ])
  })

  it('does not prune a bar of a track that owns no live bar', async () => {
    const { songId } = await seedSong(twoTrackSpec)
    await loadAndInitSongAndTracks(songId)
    compileTracksToNotesByBar()

    // Drop the bass phase's bars from the song: the bass track is no longer
    // "owning" anything the loop visits, so — as before — it is left alone.
    delete mem().notesByBar['bassline:0']
    delete mem().notesByBar['bassline:1']
    const [, bass] = mem().tracks
    const before = Object.keys(bass.notesByBar).sort()

    compileNotesByBarToTracks()

    expect(Object.keys(bass.notesByBar).sort()).toEqual(before)
  })

  it('stays fast on a long song (linear, not cubic, in bar count)', async () => {
    const { songId } = await seedSong({
      name: 'long',
      tracks: [
        {
          phases: [
            {
              name: 'main',
              barCount: 512,
              notes: Object.fromEntries(
                Array.from({ length: 512 }, (_, i) => [i, ['c3']])
              ),
            },
          ],
        },
      ],
    })
    await loadAndInitSongAndTracks(songId)
    compileTracksToNotesByBar()

    const t0 = performance.now()
    compileNotesByBarToTracks()
    const ms = performance.now() - t0

    // The cubic version took ~200ms on an IDLE machine (512 bars means 512
    // rebuilds of a 512-key array); the linear one is single-digit. The bound
    // is deliberately far above the linear cost and still far below the cubic
    // one, because this is wall-clock on whatever else the machine is doing —
    // at 60ms it flaked at 61ms with a dev server and a build running.
    expect(ms).toBeLessThan(150)
  })
})
