import { createApp } from 'peprn'
import type { AppHandle } from 'peprn'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_ARP, DEFAULT_CHORD_PLACEMENTS } from '../../lib/addChord'

import addChord from './addChord'

// The argument boundary: real command lines through a real peprn 1.0 app.
// Expected values are worked out from what the 0.4 parser produced.

const mocks = vi.hoisted(() => ({
  addChord: vi.fn(() => ({ id: 'chord' })),
  phaseCount: vi.fn(),
  phaseExists: vi.fn(() => true),
}))

vi.mock('../../lib/addChord', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/addChord')>()),
  addChord: mocks.addChord,
}))
vi.mock('../../lib/util/phaseUtil', () => ({
  phaseCount: mocks.phaseCount,
  phaseExists: mocks.phaseExists,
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
    id: 'addChord-args',
    modules: { addChord },
    history: null,
  })
})

describe('addChord arguments', () => {
  it('runs the help example, --arp taking several values', async () => {
    await ok(
      'addChord Cm,3 --arp 0th half,eigth half,quarter --barName aphrodite:0 --tags x=1 y=2 z=3,4'
    )
    expect(mocks.addChord).toHaveBeenCalledWith(
      'Cm,3',
      'aphrodite',
      0,
      ['0th', 'half,eigth', 'half,quarter'],
      ['x=1', 'y=2', 'z=3,4'],
      undefined,
      undefined,
      false
    )
  })

  it('defaults arp, bar name and tags', async () => {
    await ok('addChord Cm,3')
    expect(mocks.addChord).toHaveBeenCalledWith(
      'Cm,3',
      'default',
      1,
      DEFAULT_ARP,
      [],
      undefined,
      undefined,
      false
    )
  })

  it('reads a single number for --arp as a chord placement', async () => {
    await ok('addChord Cm,3 --arp 2 --barName aphrodite:0')
    expect(mocks.addChord).toHaveBeenCalledWith(
      'Cm,3',
      'aphrodite',
      0,
      DEFAULT_CHORD_PLACEMENTS[2],
      [],
      undefined,
      undefined,
      false
    )
  })

  it('takes a number array for --arp', async () => {
    await ok('addChord Cm,3 --arp 0 0.5 1')
    expect(mocks.addChord).toHaveBeenCalledWith(
      'Cm,3',
      'default',
      1,
      [0, 0.5, 1],
      [],
      undefined,
      undefined,
      false
    )
  })

  it('rejects a single non-placement --arp value, as 0.4 did', async () => {
    const half = await run('addChord Cm,3 --arp half')
    expect(half.error?.message).toBe(
      'Arp must be a string array, number array, or the number 1, 2, or 3'
    )
    const four = await run('addChord Cm,3 --arp 4')
    expect(four.error?.message).toBe(
      'Arp must be a string array, number array, or the number 1, 2, or 3'
    )
    const mixed = await run('addChord Cm,3 --arp 0 half')
    expect(mixed.error?.message).toBe(
      'Arp must be a string array, number array, or the number 1, 2, or 3'
    )
    expect(mocks.addChord).not.toHaveBeenCalled()
  })

  it('takes tags through the -t alias, scale options and --addSlider true', async () => {
    await ok(
      'addChord Cm,3 -t a=1 b=2 --scaleTonic C --scaleName major --addSlider true'
    )
    expect(mocks.addChord).toHaveBeenCalledWith(
      'Cm,3',
      'default',
      1,
      DEFAULT_ARP,
      ['a=1', 'b=2'],
      'C',
      'major',
      true
    )
  })

  it('reads --addSlider false', async () => {
    await ok('addChord Cm,3 --addSlider false')
    expect(mocks.addChord).toHaveBeenCalledWith(
      'Cm,3',
      'default',
      1,
      DEFAULT_ARP,
      [],
      undefined,
      undefined,
      false
    )
  })

  it('creates a missing phase long enough for the bar', async () => {
    mocks.phaseExists.mockReturnValue(false)
    await ok('addChord Cm,3 --barName fresh:2')
    expect(mocks.phaseCount).toHaveBeenCalledWith('fresh', 3)
  })

  it('rejects a bad chord and a bad bar name', async () => {
    expect((await run('addChord Cm')).error?.message).toBe(
      'Chord must be a valid chord name with comma-separated octave'
    )
    expect((await run('addChord Cm,3 --barName nocolon')).error?.message).toBe(
      'Phase should match phaseName:barIndex; instead got nocolon'
    )
    expect(mocks.addChord).not.toHaveBeenCalled()
  })
})
