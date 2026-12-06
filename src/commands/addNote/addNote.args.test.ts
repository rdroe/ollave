import { createApp } from 'peprn'
import type { AppHandle } from 'peprn'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import addNote from './addNote'

// The argument boundary: real command lines through a real peprn 1.0 app.
// Expected values are worked out from what the 0.4 parser produced.

const mocks = vi.hoisted(() => ({
  setLatestMap: vi.fn(),
  mapSongToMidiTicks: vi.fn(() => 'map'),
  addNoteToBar: vi.fn(async () => ({ id: 'note' })),
  phaseScale: vi.fn(),
  phaseCount: vi.fn(),
  phaseExists: vi.fn(() => true),
  parseNoteTags: vi.fn((tags: string[]) => ({ parsed: tags })),
}))

vi.mock('../../core/observables', () => ({
  setLatestMap: mocks.setLatestMap,
}))
vi.mock('../../lib/mapSongToTicks', () => ({
  mapSongToMidiTicks: mocks.mapSongToMidiTicks,
}))
vi.mock('../../lib/addNote', () => ({ addNoteToBar: mocks.addNoteToBar }))
vi.mock('../../lib/helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/helpers')>()),
  phaseScale: mocks.phaseScale,
}))
vi.mock('../../lib/util/phaseUtil', () => ({
  phaseCount: mocks.phaseCount,
  phaseExists: mocks.phaseExists,
}))
vi.mock('../../lib/util/tagsUtil', () => ({
  parseNoteTags: mocks.parseNoteTags,
}))

let app: AppHandle

const run = async (line: string) => {
  const report = await app.run(line)
  const [task] = report.tasks
  if (!task) throw new Error('no task')
  return task
}

const ok = async (line: string) => {
  const task = await run(line)
  if (task.status === 'error') throw task.error
  return task
}

beforeEach(async () => {
  vi.clearAllMocks()
  mocks.phaseExists.mockReturnValue(true)
  app = await createApp({
    id: 'addNote-args',
    modules: { addNote },
    history: null,
  })
})

describe('addNote arguments', () => {
  it('runs the help example', async () => {
    await ok('addNote c3 --barName aphrodite:0 --tags x=1 y=2 z=3,4')
    expect(mocks.parseNoteTags).toHaveBeenCalledWith(['x=1', 'y=2', 'z=3,4'])
    expect(mocks.addNoteToBar).toHaveBeenCalledWith(
      'c3',
      'aphrodite:0',
      { parsed: ['x=1', 'y=2', 'z=3,4'] },
      true
    )
    expect(mocks.phaseScale).not.toHaveBeenCalled()
    expect(mocks.phaseCount).not.toHaveBeenCalled()
    expect(mocks.setLatestMap).toHaveBeenCalledWith('map')
  })

  it('takes tags through the -t alias', async () => {
    await ok('addNote c3 -t a=1')
    expect(mocks.addNoteToBar).toHaveBeenCalledWith(
      'c3',
      'default:1',
      { parsed: ['a=1'] },
      true
    )
  })

  it('stops tags at the next flag', async () => {
    await ok('addNote d4 --tags a=1 b=2 --barName p:2')
    expect(mocks.addNoteToBar).toHaveBeenCalledWith(
      'd4',
      'p:2',
      { parsed: ['a=1', 'b=2'] },
      true
    )
  })

  it('still requires --tags, as 0.4 never applied the yargs default', async () => {
    const task = await run('addNote c3 --barName aphrodite:0')
    expect(task.status).toBe('error')
    expect(task.error?.message).toBe('Tags must be a string array')
    expect(mocks.addNoteToBar).not.toHaveBeenCalled()
  })

  it('turns the slider off with --doAddSlider false', async () => {
    await ok('addNote c3 --doAddSlider false --tags a=1')
    expect(mocks.addNoteToBar).toHaveBeenCalledWith(
      'c3',
      'default:1',
      { parsed: ['a=1'] },
      false
    )
  })

  it('updates the phase scale', async () => {
    await ok(
      'addNote c3 --barName aphrodite:0 --updatePhaseScale "C major" --tags a=1'
    )
    expect(mocks.phaseScale).toHaveBeenCalledWith('aphrodite', 'major', 'C')
  })

  it('creates a missing phase long enough for the bar', async () => {
    mocks.phaseExists.mockReturnValue(false)
    await ok('addNote c3 --barName fresh:2 --tags a=1')
    expect(mocks.phaseCount).toHaveBeenCalledWith('fresh', 3, true)
  })

  it('rejects a bad note and a bad bar name', async () => {
    expect((await run('addNote zz --tags a=1')).error?.message).toBe(
      'Note must be a valid note name'
    )
    expect(
      (await run('addNote c3 --barName 5 --tags a=1')).error?.message
    ).toBe('Bar name must be a string')
    expect(mocks.addNoteToBar).not.toHaveBeenCalled()
  })
})
