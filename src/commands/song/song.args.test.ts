import { createApp } from 'peprn'
import type { AppHandle } from 'peprn'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The lib functions the converted fns hand their arguments to. Mocked so the
// assertions see exactly what each command line delivered.
const lib = vi.hoisted(() => ({
  loadAndInitSongAndTracks: vi.fn(async (_songId: number) => undefined),
  initLoadedSong: vi.fn(async () => ({ formatted: { loaded: true } })),
  startCueObservable: vi.fn((_tick?: number) => undefined),
  stopCueObservable: vi.fn(() => undefined),
  downloadSong: vi.fn((_tempo: unknown, _map: unknown) => undefined),
  updateBarDelays: vi.fn((_note: string, _barDelay: number) => ['updated']),
}))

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
vi.mock('../../lib/fetch', () => ({
  addFileInputIfNotExists: vi.fn(),
  clickFileInput: vi.fn(),
  downloadJson: vi.fn(),
  duplicateCurrentSong: vi.fn(),
  initLoadedSong: lib.initLoadedSong,
  initNewSong: vi.fn(),
  loadAndInitSongAndTracks: lib.loadAndInitSongAndTracks,
}))
vi.mock('../../core/observables/songObservables', () => ({
  startCueObservable: lib.startCueObservable,
  stopCueObservable: lib.stopCueObservable,
}))
vi.mock('../../lib/download', () => ({ downloadSong: lib.downloadSong }))
vi.mock('../../lib/util/notesUtil', () => ({
  updateBarDelays: lib.updateBarDelays,
}))

import { mem } from '../../core/mem'

import song from './song'

let app: AppHandle

const run = async (line: string) => {
  const report = await app.run(line)
  const task = report.tasks[0]
  if (!task) throw new Error(`no task for ${line}`)
  return task
}

beforeEach(async () => {
  vi.clearAllMocks()
  app = await createApp({ id: 'song-args-test', modules: { song } })
})

describe('song load', () => {
  it('passes a numeric id to the loader', async () => {
    const task = await run('song load 5')
    expect(task.status).toBe('ok')
    expect(lib.loadAndInitSongAndTracks).toHaveBeenCalledWith(5)
    expect(lib.stopCueObservable).toHaveBeenCalledTimes(1)
  })

  it('passes a negative numeric id through as a number', async () => {
    // 0.4's number regex and 1.0's both accept a leading minus; neither treats
    // "-3" as a flag.
    await run('song load -3')
    expect(lib.loadAndInitSongAndTracks).toHaveBeenCalledWith(-3)
  })

  it('reports a missing id without loading', async () => {
    const task = await run('song load')
    expect(task.result?.['song load']).toEqual({
      formatted: { error: 'no song id provided or it is not a number' },
    })
    expect(lib.loadAndInitSongAndTracks).not.toHaveBeenCalled()
  })

  it('reports a non-numeric id without loading', async () => {
    await run('song load abc')
    expect(lib.loadAndInitSongAndTracks).not.toHaveBeenCalled()
  })

  it('treats a quoted id as a string (0.4 coerced it to a number)', async () => {
    // peprn 1.0 leaves quoted tokens as strings; 0.4 stripped the quotes first
    // and then coerced "5" to 5.
    await run('song load "5"')
    expect(lib.loadAndInitSongAndTracks).not.toHaveBeenCalled()
  })
})

describe('song updateBarDelays', () => {
  it('passes the note as a string and the delay as a number', async () => {
    const task = await run('song updateBarDelays C4 2')
    expect(task.status).toBe('ok')
    expect(lib.updateBarDelays).toHaveBeenCalledWith('C4', 2)
    expect(task.result?.['song updateBarDelays']).toEqual({
      formatted: { notes: ['updated'] },
    })
  })

  it('passes a fractional delay as a number', async () => {
    await run('song updateBarDelays C4 0.5')
    expect(lib.updateBarDelays).toHaveBeenCalledWith('C4', 0.5)
  })
})

describe('song moveCursorTo', () => {
  it('restarts the cue at the given tick', async () => {
    const task = await run('song moveCursorTo 960')
    expect(task.status).toBe('ok')
    expect(lib.stopCueObservable).toHaveBeenCalledTimes(1)
    expect(lib.startCueObservable).toHaveBeenCalledWith(960)
  })

  it('rejects a non-numeric tick', async () => {
    const task = await run('song moveCursorTo soon')
    expect(task.status).toBe('error')
    expect(lib.startCueObservable).not.toHaveBeenCalled()
  })
})

describe('song out', () => {
  it('prints the song by default', async () => {
    const task = await run('song out')
    const out = task.result?.['song out'] as { formatted: object }
    expect(Object.keys(out.formatted)).toEqual([
      'song',
      'tracks',
      'phases',
      'notesByBar',
    ])
  })

  it.each(['song out --all', 'song out -a', 'song out --all extra'])(
    '%s returns the whole of mem',
    async (line) => {
      const task = await run(line)
      expect(task.result?.['song out']).toBe(mem())
    }
  )
})

describe('song dl', () => {
  beforeEach(() => {
    mem().song = { id: 1, name: 'dl-test', tempo: 97, 'track-ids': [] }
  })

  it('downloads the latest map at the song tempo by default', async () => {
    await run('song dl')
    expect(lib.downloadSong).toHaveBeenCalledWith(97, mem().latestMap)
  })

  it.each(['song dl --played', 'song dl -p'])(
    '%s downloads the played map without a tempo',
    async (line) => {
      await run(line)
      expect(lib.downloadSong).toHaveBeenCalledWith(null, mem().playedMap)
    }
  )
})
