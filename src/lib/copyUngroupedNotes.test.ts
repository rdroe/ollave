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
import { copyBarNotesWithNoteIdsAndGroupIds } from './util/barsUtil'
import { compileTracksToNotesByBar } from './util/schemaUtil'
import { resetDb, seedSong } from './util/testSongFixture'

/**
 * Copying a bar must not require every note to be in a group.
 *
 * Existing songs hold notes with no `groupId` (the `addNote` command used to
 * add them that way; the fixture's seeded notes have the same shape). The copy
 * read `groupId[0]` unguarded, so any bar holding one could not be copied.
 */
describe('copying a bar that holds ungrouped notes', () => {
  beforeEach(async () => {
    await resetDb()
  })

  const load = async () => {
    const { songId } = await seedSong({
      name: 'copy ungrouped song',
      tracks: [
        {
          name: 'Lead',
          phases: [{ name: 'intro', barCount: 2, notes: { 0: ['c3'] } }],
        },
      ],
    })
    await loadAndInitSongAndTracks(songId)
    // See multiTrack.test.ts for why the flattening is called directly.
    compileTracksToNotesByBar()
  }

  const copy = () =>
    copyBarNotesWithNoteIdsAndGroupIds('intro:0', 'intro:1', undefined, false, false)

  it('copies the note and leaves it ungrouped', async () => {
    await load()

    copy()

    const copied = mem().notesByBar['intro:1']
    expect(copied.map((n) => n.note)).toEqual(['c3'])
    expect(copied[0].tagsObj.groupId).toBeUndefined()
    expect(copied[0].tags.some((t) => t.startsWith('groupId='))).toBe(false)
    // The rest of the copy's contract still holds for it.
    expect(copied[0].tagsObj.barId).toEqual(['intro:1'])
    expect(copied[0].tagsObj.noteId[0]).not.toBe('intro:0-0')
  })

  it('still gives a grouped note in the same bar a fresh group', async () => {
    await load()
    const a = await addNoteToBar('e3', 'intro:0', [
      ['barDelay', [0]],
      ['groupId', ['chordA']],
    ])
    const b = await addNoteToBar('g3', 'intro:0', [
      ['barDelay', [0]],
      ['groupId', ['chordA']],
    ])
    expect(a.tagsObj.groupId).toEqual(['chordA'])
    expect(b.tagsObj.groupId).toEqual(['chordA'])

    copy()

    const copied = mem().notesByBar['intro:1']
    expect(copied.map((n) => n.note)).toEqual(['c3', 'e3', 'g3'])
    const [ungrouped, first, second] = copied
    expect(ungrouped.tagsObj.groupId).toBeUndefined()
    // One new id, shared by the two notes that shared the old one.
    expect(typeof first.tagsObj.groupId[0]).toBe('string')
    expect(first.tagsObj.groupId[0]).not.toBe('chordA')
    expect(second.tagsObj.groupId).toEqual(first.tagsObj.groupId)
  })
})
