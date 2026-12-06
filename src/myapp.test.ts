import { afterEach, describe, expect, it, vi } from 'vitest'

// myapp.ts wires the demo page at import time. Every import it makes is
// mocked, so this pins only the wiring: which peprn factory builds the app,
// with what, and that the handle reaches the fakeCli registry.

const mocks = vi.hoisted(() => ({
  createApp: vi.fn(),
  createBrowserApp: vi.fn(),
  registerApp: vi.fn(),
  songInit: vi.fn(async () => undefined),
}))

vi.mock('peprn/browser', () => ({
  createApp: mocks.createApp,
  createBrowserApp: mocks.createBrowserApp,
}))
vi.mock('./lib/peprnApp', () => ({ registerApp: mocks.registerApp }))
vi.mock('./commands', () => ({
  addChord: { fn: () => 'addChord' },
  addNote: { fn: () => 'addNote' },
  arrange: { fn: () => 'arrange' },
  chord: { fn: () => 'chord' },
  copy: { fn: () => 'copy' },
  debug: { fn: () => 'debug' },
  phase: { fn: () => 'phase' },
  song: { fn: () => 'song' },
  tempo: { fn: () => 'tempo' },
}))
vi.mock('./commands/song/list', () => ({
  deleteAllSongsAndTracks: { fn: () => 'deleteAll' },
  deleteSongAndRelatedTracksAndPhasesBySongId: { fn: () => 'deleteById' },
  listSongs: { fn: () => 'listSongs' },
}))
vi.mock('./lib', () => ({
  music: { playTriads: vi.fn(), isReady: () => false },
}))
vi.mock('./lib/schemas', () => ({ updateTestMode: vi.fn() }))
vi.mock('./commands/rangeUtilTests/rangeUtilTests', () => ({
  testRangeInner: { fn: () => 'testRange' },
  testReadableRange: { fn: () => 'testReadableRange' },
  testRangeUtil: { fn: () => 'testRangeUtil' },
}))
vi.mock('./lib/util/songUtil', () => ({ init: mocks.songInit }))
vi.mock('./lib/songGanttDemos/dimensionalExampleAlphadex', () => ({
  createDimensionalExampleAlphadex: vi.fn(),
}))
vi.mock('./lib/songGanttDemos/dimensionalExampleDatetime', () => ({
  createDimensionalExampleDatetime: vi.fn(),
}))
vi.mock('./lib/songGanttDemos/dimensionalExampleNumeric', () => ({
  createDimensionalExampleNumeric: vi.fn(),
}))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('myapp', () => {
  it('builds the textarea app with createBrowserApp and registers it', async () => {
    const handle = { id: 'cli' }
    mocks.createBrowserApp.mockResolvedValue(handle)
    const body: { onload: null | (() => Promise<void>); style: object } = {
      onload: null,
      style: {},
    }
    vi.stubGlobal('location', { pathname: '/' })
    vi.stubGlobal('document', {
      body,
      querySelector: (selector: string) =>
        selector === 'meta[name="demo-app"]' ? {} : null,
    })
    vi.spyOn(console, 'log').mockImplementation(() => undefined)

    await import('./myapp')
    await body.onload?.()

    expect(mocks.createApp).not.toHaveBeenCalled()
    expect(mocks.createBrowserApp).toHaveBeenCalledTimes(1)
    const [options] = mocks.createBrowserApp.mock.calls[0] as [
      { id: string; modules: Record<string, unknown>; init: () => Promise<void> },
    ]
    expect(options.id).toBe('cli')
    expect(Object.keys(options.modules).sort()).toEqual(
      [
        'addChord',
        'addNote',
        'arrange',
        'chord',
        'copy',
        'debug',
        'deleteAllSongsAndTracks',
        'deleteSongById',
        'listSongs',
        'phase',
        'song',
        'tempo',
        'testRange',
        'testRangeUtil',
        'testReadableRange',
      ].sort()
    )
    await options.init()
    expect(mocks.songInit).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => {
      expect(mocks.registerApp).toHaveBeenCalledWith(handle)
    })
  })
})
