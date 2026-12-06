import { createApp } from 'peprn'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The argument boundary of the song-list commands, driven through a real peprn
// 1.0 app registered the way myapp.ts registers them. The user-tables client
// is mocked and the queries it receives are asserted. Every expected value
// below is what the 0.4 parser produced for the same command line.

type Row = { id: number; data: Record<string, unknown> }

const rows: Record<string, Row[]> = {}
const whereMock = vi.fn()
const deleteMock = vi.fn()
const fetchLatestMock = vi.fn()

const matches = (row: Row, query: Record<string, unknown>) =>
  Object.entries(query).every(([k, v]) => k === 'id' && row.id === v)

vi.mock('user-tables', () => ({
  browser: {
    userTables: {
      where: async (table: string, query: Record<string, unknown>) => {
        whereMock(table, query)
        const found = (rows[table] ?? []).filter((row) => matches(row, query))
        return {
          first: async () => found[0],
          toArray: async () => found,
        }
      },
      delete: async (table: string, query: Record<string, unknown>) => {
        deleteMock(table, query)
        return 1
      },
    },
  },
}))
vi.mock('../../lib/fetch', () => ({
  fetchLatestSongAndTracks: async () => fetchLatestMock(),
}))
// See songDeletion.test.ts: the schemas import graph reaches lib/music.ts.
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

import {
  deleteAllSongsAndTracks,
  deleteSongAndRelatedTracksAndPhasesBySongId,
  latestSong,
  listSongs,
  listTracks,
} from './list'

const run = async (line: string) => {
  const app = await createApp({
    id: 'listArgs',
    modules: {
      listSongs,
      listTracks,
      latestSong,
      deleteAllSongsAndTracks,
      deleteSongById: deleteSongAndRelatedTracksAndPhasesBySongId,
    },
    history: null,
  })
  const report = await app.run(line)
  const [task] = report.tasks
  expect(task.error).toBeNull()
  expect(task.status).toBe('ok')
  return task.result as Record<string, { formatted: Record<string, unknown> }>
}

beforeEach(() => {
  whereMock.mockReset()
  deleteMock.mockReset()
  fetchLatestMock.mockReset()
  for (const key of Object.keys(rows)) delete rows[key]
  rows.song = [
    { id: 7, data: { name: 'seven', 'track-ids': [] } },
    { id: 8, data: { name: 'eight', 'track-ids': [] } },
  ]
})

describe('deleteSongById', () => {
  it('deletes the song whose id is the first positional', async () => {
    const res = await run('deleteSongById 7')
    expect(whereMock.mock.calls).toEqual([
      ['song', { id: 7 }],
      ['barTemplate', { a: '7' }],
    ])
    expect(deleteMock.mock.calls).toEqual([['song', { id: 7 }]])
    expect(res.deleteSongById.formatted).toEqual({
      songDeletion: 1,
      trackDeletions: [],
      phaseDeletions: [],
      barTemplateDeletions: [],
    })
  })

  it('ignores positionals after the first', async () => {
    await run('deleteSongById 8 7')
    expect(deleteMock.mock.calls).toEqual([['song', { id: 8 }]])
  })

  it('ignores a valueless flag after the id', async () => {
    await run('deleteSongById 7 --force')
    expect(deleteMock.mock.calls).toEqual([['song', { id: 7 }]])
  })

  it('refuses an id that is not a number', async () => {
    const res = await run('deleteSongById seven')
    expect(res.deleteSongById.formatted).toEqual({
      error: 'song id is not a number',
    })
    expect(whereMock).not.toHaveBeenCalled()
    expect(deleteMock).not.toHaveBeenCalled()
  })

  it('refuses a missing id', async () => {
    const res = await run('deleteSongById')
    expect(res.deleteSongById.formatted).toEqual({
      error: 'song id is not a number',
    })
    expect(deleteMock).not.toHaveBeenCalled()
  })

  it('reports a song that does not exist', async () => {
    const res = await run('deleteSongById 99')
    expect(res.deleteSongById.formatted).toEqual({ error: 'song not found' })
    expect(deleteMock).not.toHaveBeenCalled()
  })
})

describe('the argument-free list commands', () => {
  it('listSongs lists ids and names', async () => {
    const res = await run('listSongs')
    expect(whereMock.mock.calls).toEqual([['song', {}]])
    expect(res.listSongs.formatted).toEqual({
      songs: [
        { id: 7, name: 'seven' },
        { id: 8, name: 'eight' },
      ],
    })
  })

  it('latestSong returns the latest song', async () => {
    fetchLatestMock.mockReturnValue('latest')
    const res = await run('latestSong')
    expect(fetchLatestMock).toHaveBeenCalledTimes(1)
    expect(res.latestSong).toBe('latest')
  })

  it('deleteAllSongsAndTracks deletes every song', async () => {
    const res = await run('deleteAllSongsAndTracks')
    expect(deleteMock.mock.calls).toEqual([
      ['song', { id: 7 }],
      ['song', { id: 8 }],
    ])
    expect(res.deleteAllSongsAndTracks.formatted.songListInitLength).toBe(2)
  })
})
