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

import { addNoteToBar } from './addNote'
import { loadAndInitSongAndTracks } from './fetch'
import { resetDb, seedSong } from './util/testSongFixture'

/**
 * A note added by hand must carry `groupId`.
 *
 * The UI reaches a note through its group: a bar lists its groups and a group
 * lists its notes. `addChord` passes one id shared by the chord's notes; a
 * note added on its own (the `addNote` command) passed none, so it sounded but
 * belonged to no group.
 */
describe('addNoteToBar puts the note in a group', () => {
  beforeEach(async () => {
    await resetDb()
  })

  const song = {
    name: 'add-note group song',
    tracks: [{ name: 'Lead', phases: [{ name: 'intro', barCount: 2 }] }],
  }

  it('stamps a groupId when the caller did not supply one', async () => {
    const { songId } = await seedSong(song)
    await loadAndInitSongAndTracks(songId)

    const note = await addNoteToBar('c3', 'intro:0', [['barDelay', [0]]])

    const groupTags = note.tags.filter((t) => t.startsWith('groupId='))
    expect(groupTags).toHaveLength(1)
    expect(typeof note.tagsObj.groupId?.[0]).toBe('string')
    expect(note.tagsObj.groupId?.[0]).not.toBe('')
  })

  it('gives notes added separately a group each', async () => {
    const { songId } = await seedSong(song)
    await loadAndInitSongAndTracks(songId)

    const first = await addNoteToBar('c3', 'intro:0', [['barDelay', [0]]])
    const second = await addNoteToBar('e3', 'intro:0', [['barDelay', [0]]])

    expect(first.tagsObj.groupId?.[0]).not.toBe(second.tagsObj.groupId?.[0])
  })

  it('does not overwrite a groupId the caller supplied', async () => {
    const { songId } = await seedSong(song)
    await loadAndInitSongAndTracks(songId)

    const note = await addNoteToBar('c3', 'intro:0', [
      ['barDelay', [0]],
      ['groupId', ['mine']],
    ])

    expect(note.tags.filter((t) => t.startsWith('groupId='))).toEqual([
      'groupId=mine',
    ])
  })
})
