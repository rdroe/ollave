import { beforeEach, describe, expect, it, vi } from 'vitest'

// See multiTrack.test.ts: the sounding layer needs Web Audio, and nothing here
// sounds a note.
vi.mock('../lib/music', () => ({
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
import { addNoteToBar } from '../lib/addNote'
import { loadAndInitSongAndTracks } from '../lib/fetch'
import { compileTracksToNotesByBar } from '../lib/util/schemaUtil'
import {
  resetDb,
  seedSong,
  type SongSpec,
} from '../lib/util/testSongFixture'

import { buildNoteAndGroupIdsStore } from './subscribeToIds'

/**
 * The id lookups behind `useSubscribeToIds` are rebuilt on every compile and
 * during render, so a throw here is an uncaught error in the page.
 *
 * Not every stored note has a `groupId`: the `addNote` command used to add
 * notes without one, and such notes are saved in existing songs. The fixture's
 * seeded notes are exactly that shape (noteId, barId, barDelay; no groupId).
 */
describe('note and group id lookups', () => {
  beforeEach(async () => {
    await resetDb()
  })

  // Flattening the per-track bars into mem().notesByBar is done by
  // initLoadedSong in the page; see multiTrack.test.ts for why it is called
  // directly here.
  const load = async (spec: SongSpec) => {
    const { songId } = await seedSong(spec)
    await loadAndInitSongAndTracks(songId)
    compileTracksToNotesByBar()
  }

  it('builds for a song whose notes have no groupId', async () => {
    await load({
      name: 'ungrouped song',
      tracks: [
        {
          name: 'Lead',
          phases: [{ name: 'intro', barCount: 2, notes: { 0: ['c3', 'e3'] } }],
        },
      ],
    })

    const ids = buildNoteAndGroupIdsStore(mem())

    // The notes are still found by bar and by id...
    expect(ids.notesByBar['intro:0']).toEqual(['intro:0-0', 'intro:0-1'])
    expect(ids.barByNoteId['intro:0-0']).toBe('intro:0')
    expect(ids.notesByBarCsv['intro:0']).toBe('intro:0-0,intro:0-1')
    // ...and are in no group, rather than in one invented here.
    expect(ids.groupsByBar['intro:0']).toEqual([])
    expect(ids.groupsByBarCsv['intro:0']).toBe('')
    expect(ids.notesByGroupId).toEqual({})
    expect(ids.groupByNoteId).toEqual({})
    expect(ids.barByGroupId).toEqual({})
  })

  it('lists a hand-added note as a group of one', async () => {
    await load({
      name: 'hand-added song',
      tracks: [{ name: 'Lead', phases: [{ name: 'intro', barCount: 2 }] }],
    })

    const note = await addNoteToBar('c3', 'intro:0', [['barDelay', [0]]])
    const noteId = String(note.tagsObj.noteId[0])
    const groupId = String(note.tagsObj.groupId[0])

    const ids = buildNoteAndGroupIdsStore(mem())

    expect(ids.groupsByBar['intro:0']).toEqual([groupId])
    expect(ids.notesByGroupId[groupId]).toEqual([noteId])
    expect(ids.groupByNoteId[noteId]).toBe(groupId)
    expect(ids.barByGroupId[groupId]).toBe('intro:0')
  })

  it('keys a numeric group id by its text', async () => {
    await load({
      name: 'numeric group song',
      tracks: [{ name: 'Lead', phases: [{ name: 'intro', barCount: 1 }] }],
    })

    // What `addNote c3 --tags groupId=7` produces: the tag parser turns an
    // all-digit value into a number.
    const note = await addNoteToBar('c3', 'intro:0', [
      ['barDelay', [0]],
      ['groupId', [7]],
    ])
    const noteId = String(note.tagsObj.noteId[0])

    const ids = buildNoteAndGroupIdsStore(mem())

    expect(ids.groupsByBar['intro:0']).toEqual(['7'])
    expect(ids.notesByGroupId['7']).toEqual([noteId])
  })

  it('keeps the real groups of a bar that also holds ungrouped notes', async () => {
    await load({
      name: 'mixed song',
      tracks: [
        {
          name: 'Lead',
          phases: [{ name: 'intro', barCount: 1, notes: { 0: ['c3'] } }],
        },
      ],
    })

    const a = await addNoteToBar('e3', 'intro:0', [
      ['barDelay', [0]],
      ['groupId', ['chordA']],
    ])
    const b = await addNoteToBar('g3', 'intro:0', [
      ['barDelay', [0]],
      ['groupId', ['chordA']],
    ])

    const ids = buildNoteAndGroupIdsStore(mem())

    expect(ids.notesByBar['intro:0']).toHaveLength(3)
    expect(ids.groupsByBar['intro:0']).toEqual(['chordA'])
    expect(ids.notesByGroupId).toEqual({
      chordA: [String(a.tagsObj.noteId[0]), String(b.tagsObj.noteId[0])],
    })
  })
})
