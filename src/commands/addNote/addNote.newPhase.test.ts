import { createApp } from 'peprn'
import type { AppHandle } from 'peprn'
import { browser } from 'user-tables'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// See multiTrack.test.ts: the sounding layer needs Web Audio, and nothing here
// sounds a note.
vi.mock('../../lib/music', () => ({
  playTriads: () => undefined,
  isReady: () => true,
  TRACK_IDX_IDX: 4,
  DEFAULT_TRACK_IDX: 0,
  setTrackInstruments: () => undefined,
  setTrackInstrument: () => undefined,
  getTrackInstrument: () => 'piano',
  isRelativeMusicNote: (note: unknown[]) => typeof note[0] === 'string',
}))

import { mem } from '../../core/mem'
import { loadAndInitSongAndTracks } from '../../lib/fetch'
import { compileTracksToNotesByBar } from '../../lib/util/schemaUtil'
import { resetDb, seedSong } from '../../lib/util/testSongFixture'

import addNote from './addNote'

/**
 * The real command against a real song, nothing mocked but the sounding layer.
 *
 * Creating a phase writes its row before its bars exist. The command started
 * that without awaiting it, so the first note into a new phase failed with
 * "Bar fresh:0 not found" and only a second attempt found the bar.
 */
describe('addNote into a phase that does not exist yet', () => {
  let app: AppHandle

  const ok = async (line: string) => {
    const report = await app.run(line)
    const [task] = report.tasks
    if (!task) throw new Error('no task')
    if (task.status === 'error') throw task.error
    return task
  }

  beforeEach(async () => {
    await resetDb()
    const { songId } = await seedSong({
      name: 'new phase song',
      tracks: [{ name: 'Lead', phases: [{ name: 'intro', barCount: 1 }] }],
    })
    await loadAndInitSongAndTracks(songId)
    // See multiTrack.test.ts for why the flattening is called directly.
    compileTracksToNotesByBar()
    app = await createApp({
      id: 'addNote-new-phase',
      modules: { addNote },
      history: null,
    })
  })

  it('adds the note on the first attempt', async () => {
    await ok('addNote c3 --barName fresh:0 --tags a=1')

    expect(mem().notesByBar['fresh:0'].map((n) => n.note)).toEqual(['c3'])
  })

  it('creates the phase once', async () => {
    await ok('addNote c3 --barName fresh:0 --tags a=1')

    expect(mem().tracks[0]['phase-names']).toEqual(['intro', 'fresh'])
    const rows = await (await browser.userTables.where('phase', {})).toArray()
    expect(rows.filter((row) => row.data.name === 'fresh')).toHaveLength(1)
  })

  it('reaches a later bar of the new phase', async () => {
    await ok('addNote c3 --barName fresh:2 --tags a=1')

    expect(
      Object.keys(mem().notesByBar)
        .filter((barId) => barId.startsWith('fresh:'))
        .sort()
    ).toEqual(['fresh:0', 'fresh:1', 'fresh:2'])
    expect(mem().notesByBar['fresh:2'].map((n) => n.note)).toEqual(['c3'])
  })

  it('puts the note in a group of its own', async () => {
    await ok('addNote c3 --barName fresh:0 --tags a=1')

    const [note] = mem().notesByBar['fresh:0']
    expect(typeof note.tagsObj.groupId[0]).toBe('string')
    expect(note.tagsObj.a).toEqual([1])
  })
})
