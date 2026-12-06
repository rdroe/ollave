import { createApp } from 'peprn'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The argument boundary of `phase`, driven through a real peprn 1.0 app. The
// lib functions the command calls are stubbed and the arguments they receive
// are asserted. Expected values are what the 0.4 parser produced for the same
// line, except where a comment says 1.0 deliberately differs.

const lib = vi.hoisted(() => ({
  phaseCount: vi.fn(),
  phaseExists: vi.fn(),
  phaseFollowsPhase: vi.fn(),
  phaseUnfollows: vi.fn(),
  getAllPhaseBarNotes: vi.fn(),
  copyBarNotesWithNoteIdsAndGroupIds: vi.fn(),
  copyBarNotesToEndOfPhase: vi.fn(),
  getPhaseChordNames: vi.fn(),
  getRandomWord: vi.fn(),
  setLatestMap: vi.fn(),
}))

vi.mock('../../lib/util/phaseUtil', () => ({
  phaseCount: lib.phaseCount,
  phaseExists: lib.phaseExists,
  phaseFollowsPhase: lib.phaseFollowsPhase,
  phaseUnfollows: lib.phaseUnfollows,
  getAllPhaseBarNotes: lib.getAllPhaseBarNotes,
}))
vi.mock('../../lib/util/barsUtil', () => ({
  copyBarNotesWithNoteIdsAndGroupIds: lib.copyBarNotesWithNoteIdsAndGroupIds,
  copyBarNotesToEndOfPhase: lib.copyBarNotesToEndOfPhase,
}))
vi.mock('../../lib/util/graphUtil', () => ({
  getPhaseChordNames: lib.getPhaseChordNames,
}))
vi.mock('../../lib/util/songUtil', () => ({
  getRandomWord: lib.getRandomWord,
}))
vi.mock('../../core/observables', () => ({
  setLatestMap: lib.setLatestMap,
}))
vi.mock('../../lib/mapSongToTicks', () => ({
  mapSongToMidiTicks: () => 'map',
}))
// phase.ts imports these from their own modules, not the lib barrel
vi.mock('../../lib/graphh', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/graphh')>()),
  allScales: ['major', 'minor'],
}))
vi.mock('../../lib/shared/midiMappingCore', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../lib/shared/midiMappingCore')
  >()),
  DEFAULT_VELOCITY: 100,
}))
vi.mock('../../lib/helpers', () => ({
  isNum: (arg: unknown) => typeof arg === 'number',
  isString: (arg: unknown) => typeof arg === 'string',
}))

import { mem } from '../../core/mem'
import type { NoteByBar } from '../../lib/schemas'

import phase from './phase'

const run = async (line: string) => {
  const app = await createApp({ id: 'phase-args', modules: { phase } })
  const report = await app.run(line)
  app.dispose()
  const [task] = report.tasks
  if (!task) throw new Error('no task')
  if (task.status === 'error') throw task.error
  return task.result
}

beforeEach(() => {
  Object.values(lib).forEach((fn) => fn.mockReset())
  lib.getAllPhaseBarNotes.mockReturnValue([])
  lib.phaseExists.mockReturnValue(false)
  mem().phases = {}
  mem().notesByBar = {}
})

describe('phase <name> [count]', () => {
  it('sets the bar count of a new phase', async () => {
    await run('phase aphrodite 4')
    expect(lib.phaseCount).toHaveBeenCalledWith('aphrodite', 4, true, undefined)
  })

  it('passes the first track id when the phase exists', async () => {
    lib.phaseExists.mockReturnValue(true)
    mem().tracks = [
      { id: 7, 'phase-ids': [], 'phase-names': [], notesByBar: {} },
    ]
    await run('phase aphrodite 2')
    expect(lib.phaseExists).toHaveBeenCalledWith('aphrodite')
    expect(lib.phaseCount).toHaveBeenCalledWith('aphrodite', 2, true, 7)
  })

  it('returns the name and counts nothing without a count', async () => {
    const result = await run('phase aphrodite')
    expect(result).toEqual({ 'phase aphrodite': 'aphrodite', phase: null })
    expect(lib.phaseCount).not.toHaveBeenCalled()
  })
})

describe('phase <name> follows', () => {
  it('follows every object named', async () => {
    await run('phase aphrodite follows hermes zeus')
    expect(lib.phaseFollowsPhase).toHaveBeenCalledWith('aphrodite', [
      'hermes',
      'zeus',
    ])
    expect(lib.phaseUnfollows).not.toHaveBeenCalled()
    // the parent still runs, after the child, and counts nothing
    expect(lib.phaseCount).not.toHaveBeenCalled()
  })

  it('--off true unfollows', async () => {
    await run('phase aphrodite follows hermes --off true')
    expect(lib.phaseUnfollows).toHaveBeenCalledWith('aphrodite', ['hermes'])
    expect(lib.phaseFollowsPhase).not.toHaveBeenCalled()
  })

  it('--off false still follows, as 0.4 parsed false', async () => {
    await run('phase aphrodite follows hermes --off false')
    expect(lib.phaseFollowsPhase).toHaveBeenCalledWith('aphrodite', ['hermes'])
    expect(lib.phaseUnfollows).not.toHaveBeenCalled()
  })

  it('--off takes every token up to the next flag', async () => {
    await run('phase aphrodite follows hermes --off 1 zeus')
    expect(lib.phaseUnfollows).toHaveBeenCalledWith('aphrodite', ['hermes'])
  })

  it('--off before the objects swallows them, as in 0.4', async () => {
    await run('phase aphrodite follows --off hermes zeus')
    expect(lib.phaseUnfollows).toHaveBeenCalledWith('aphrodite', [])
  })

  it('a bare --off unfollows under 1.0 (0.4 dropped the valueless flag)', async () => {
    await run('phase aphrodite follows hermes --off')
    expect(lib.phaseUnfollows).toHaveBeenCalledWith('aphrodite', ['hermes'])
    expect(lib.phaseFollowsPhase).not.toHaveBeenCalled()
  })
})

describe('phase <name> unfollows', () => {
  it('unfollows every object named', async () => {
    await run('phase aphrodite unfollows hermes zeus')
    expect(lib.phaseUnfollows).toHaveBeenCalledWith('aphrodite', [
      'hermes',
      'zeus',
    ])
    expect(lib.phaseCount).not.toHaveBeenCalled()
  })
})

describe('phase <name> scale', () => {
  it('sets tonic and scale name on the phase', async () => {
    mem().phases.aphrodite = {
      id: 1,
      name: 'aphrodite',
      scaleTonic: null,
      scaleName: null,
      'follows-ids': [],
      barSizeMultiplier: null,
    }
    await run('phase aphrodite scale D minor')
    expect(mem().phases.aphrodite.scaleTonic).toBe('D')
    expect(mem().phases.aphrodite.scaleName).toBe('minor')
    expect(lib.getAllPhaseBarNotes).toHaveBeenCalledWith('aphrodite')
    expect(lib.setLatestMap).toHaveBeenCalledWith('map')
    expect(lib.phaseCount).not.toHaveBeenCalled()
  })
})

describe('phase <name> velocityPirate', () => {
  it('resets velocity 60 notes in bars of that phase only', async () => {
    const note = (velocity: number): NoteByBar => ({
      note: 'c3',
      tags: [],
      tagsObj: { velocity: [velocity] },
    })
    mem().notesByBar = {
      'aphrodite:0': [note(60), note(80)],
      'hermes:0': [note(60)],
    }
    await run('phase aphrodite velocityPirate')
    const velocities = (barId: string) =>
      mem().notesByBar[barId].map((n) => n.tagsObj.velocity)
    expect(velocities('aphrodite:0')).toEqual([[100], [80]])
    expect(velocities('hermes:0')).toEqual([[60]])
  })
})

describe('phase copyBarNotes', () => {
  it('copies the first bar to the second', async () => {
    await run('phase copyBarNotes aphrodite:0 aphrodite:1')
    expect(lib.copyBarNotesWithNoteIdsAndGroupIds).toHaveBeenCalledWith(
      'aphrodite:0',
      'aphrodite:1'
    )
  })
})

describe('phase duplicateBars', () => {
  it('--barIds takes every bar id', async () => {
    await run('phase duplicateBars --barIds aphrodite:0 aphrodite:1')
    expect(lib.copyBarNotesToEndOfPhase).toHaveBeenCalledWith([
      'aphrodite:0',
      'aphrodite:1',
    ])
  })

  it('-b is the alias', async () => {
    await run('phase duplicateBars -b aphrodite:2')
    expect(lib.copyBarNotesToEndOfPhase).toHaveBeenCalledWith(['aphrodite:2'])
  })

  it('throws without bar ids', async () => {
    await expect(run('phase duplicateBars')).rejects.toThrow()
    expect(lib.copyBarNotesToEndOfPhase).not.toHaveBeenCalled()
  })
})

describe('phase scaleChords', () => {
  it('passes tonic and scale name', async () => {
    lib.getPhaseChordNames.mockReturnValue(['C'])
    const result = await run('phase scaleChords C major')
    expect(lib.getPhaseChordNames).toHaveBeenCalledWith('C', 'major', 'all')
    expect(result).toEqual({ 'phase scaleChords': ['C'], phase: null })
  })
})

describe('phase allScales / randomWord', () => {
  it('return their lists', async () => {
    lib.getRandomWord.mockReturnValue('word')
    expect(await run('phase allScales')).toEqual({
      'phase allScales': ['major', 'minor'],
      phase: null,
    })
    expect(await run('phase randomWord')).toEqual({
      'phase randomWord': 'word',
      phase: null,
    })
  })
})
