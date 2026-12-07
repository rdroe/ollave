import { createApp } from 'peprn'
import { browser } from 'user-tables'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// See songDeletion.test.ts: the real module builds a Tone piano at import.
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
import { registerApp } from '../../lib/peprnApp'
import { songRecordSchema } from '../../lib/schemas'
import { countRows, resetDb } from '../../lib/util/testSongFixture'

import song from './song'

/**
 * `song init` and `song track init`, against the same fake-indexeddb-backed
 * tables the real code uses. Nothing in the write path is mocked: both
 * commands used to fail there. `song init` stored a song row without `id` in
 * its data and threw on reading it back, before its nested `song track init`
 * ran; that one wrote a `song-tracks` key nothing else reads.
 */

const run = async (line: string) => {
  const app = await createApp({ id: 'cli', modules: { song }, history: null })
  // `song init` reaches `song track init` through fakeCli, which looks the
  // app up in this registry
  registerApp(app)
  const report = await app.run(line)
  const [task] = report.tasks
  if (!task) throw new Error(`no task for ${line}`)
  return task
}

const songRow = async (id: number) => {
  const row = await (await browser.userTables.where('song', { id })).first()
  if (!row) throw new Error(`song ${id} is not in the table`)
  return row
}

// empties the tables and the song state in memory
beforeEach(async () => {
  await resetDb()
})

describe('song init', () => {
  it('creates a song with one track, through the nested track command', async () => {
    const task = await run('song init')

    expect(task.error).toBeNull()
    const created = mem().song
    expect(created).not.toBeNull()
    expect(await countRows('song')).toBe(1)
    expect(await countRows('track')).toBe(1)

    // the stored row now passes the schema every loader reads it through
    const stored = songRecordSchema.parse((await songRow(created!.id)).data)
    expect(stored.id).toBe(created!.id)
    expect(stored['track-ids']).toHaveLength(1)

    const [[trackId]] = stored['track-ids']
    expect(mem().tracks.map((track) => track.id)).toEqual([trackId])
    const trackRow = await (
      await browser.userTables.where('track', { id: trackId })
    ).first()
    expect(trackRow?.data.id).toBe(trackId)
  })

  it('returns the song now in memory', async () => {
    const task = await run('song init')

    expect(task.result?.['song init']).toEqual(mem().song)
  })

  it('does not carry the previous song over', async () => {
    await run('song init')
    const first = mem().song!.id
    mem().phases = { leftover: {} as never }

    await run('song init')

    expect(mem().song!.id).not.toBe(first)
    expect(mem().tracks).toHaveLength(1)
    expect(mem().phases).toEqual({})
    expect(await countRows('song')).toBe(2)
  })
})

describe('song track init', () => {
  it('refuses without a song in memory', async () => {
    const task = await run('song track init')

    expect(task.error?.message).toMatch(/without a song in memory/)
    expect(await countRows('track')).toBe(0)
  })

  it('appends a track to the song and keeps the ones it had', async () => {
    await run('song init')
    const songId = mem().song!.id
    const [firstTrack] = mem().tracks.map((track) => track.id)

    const task = await run('song track init')

    expect(task.error).toBeNull()
    const stored = (await songRow(songId)).data
    expect(stored['track-ids']).toHaveLength(2)
    expect(stored['track-ids'][0][0]).toBe(firstTrack)
    expect(stored).not.toHaveProperty('song-tracks')
    expect(mem().tracks).toHaveLength(2)
    expect(mem().tracks[0].id).toBe(firstTrack)
  })
})
