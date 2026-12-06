import { createApp } from 'peprn'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { NoteByBar } from '../../lib/schemas'

// The argument boundary of `arrange`, driven through a real peprn 1.0 app.
// caculateNoteDelay (the only lib parser the command calls) is mocked with a
// fixed vocabulary and its arguments asserted; the notes it re-times live in a
// mocked mem(). Every expected value below is what the 0.4 parser produced for
// the same command line: numeric tokens (including '-32') as numbers, every
// other token as a string, all of them positional.

const DELAYS: Record<string, number> = {
  '0th': 0,
  quarter: 96,
  half: 192,
  'quarter,eighth': 144,
  'half,quarter': 288,
}
const delayMock = vi.fn((arp: (string | number)[], idx: number) => {
  const token = arp[idx]
  return typeof token === 'string' ? DELAYS[token] ?? NaN : NaN
})
const setLatestMapMock = vi.fn()
const state: { notesByBar: Record<string, NoteByBar[]> } = { notesByBar: {} }

vi.mock('../../lib/addChord', () => ({
  caculateNoteDelay: (arp: (string | number)[], idx: number) =>
    delayMock(arp, idx),
}))
vi.mock('../../core/observables', () => ({
  setLatestMap: async (...a: unknown[]) => setLatestMapMock(...a),
}))
vi.mock('../../lib/mapSongToTicks', () => ({
  mapSongToMidiTicks: () => 'compiled',
}))
vi.mock('../../core/mem', () => ({
  mem: () => state,
}))

import arrange from './arrange'

const note = (
  name: string,
  noteId: string,
  groupId: string | number,
  barDelay = 0
): NoteByBar => ({
  note: name,
  tags: [],
  tagsObj: { noteId: [noteId], groupId: [groupId], barDelay: [barDelay] },
})

const delays = (notes: NoteByBar[]) => notes.map((n) => n.tagsObj.barDelay?.[0])

const run = async (line: string) => {
  const app = await createApp({
    id: 'arrangeArgs',
    modules: { arrange },
    history: null,
  })
  const report = await app.run(line)
  const [task] = report.tasks
  expect(task.error).toBeNull()
  expect(task.status).toBe('ok')
  return task.result as Record<string, { formatted: Record<string, unknown> }>
}

beforeEach(() => {
  delayMock.mockClear()
  setLatestMapMock.mockReset()
  state.notesByBar = {}
})

describe('arrange (bare)', () => {
  it('returns usage', async () => {
    const res = await run('arrange')
    expect(res.arrange.formatted.usage).toContain('arrange group <groupId>')
  })
})

describe('arrange group', () => {
  it('re-times a group from a fraction pattern (help example)', async () => {
    // c3 < e3 < g3 by pitch, so the pattern lands in that order
    const notes = [
      note('g3', 'n3', '90fe82'),
      note('c3', 'n1', '90fe82'),
      note('e3', 'n2', '90fe82'),
    ]
    const other = note('c4', 'n4', 'other', 7)
    state.notesByBar = { 'aphrodite:0': [...notes, other] }

    const res = await run('arrange group 90fe82 0th quarter half')

    expect(delayMock.mock.calls).toEqual([
      [['0th'], 0],
      [['quarter'], 0],
      [['half'], 0],
    ])
    expect(delays([notes[1], notes[2], notes[0]])).toEqual([0, 96, 192])
    expect(other.tagsObj.barDelay).toEqual([7])
    expect(setLatestMapMock).toHaveBeenCalledWith('compiled')
    expect(res['arrange group'].formatted).toEqual({
      group: '90fe82',
      notesArranged: 3,
    })
  })

  it('takes numeric pattern tokens as ticks without parsing them', async () => {
    const notes = [note('c3', 'n1', 'g1'), note('e3', 'n2', 'g1')]
    state.notesByBar = { 'aphrodite:0': notes }

    await run('arrange group g1 0 48')

    expect(delayMock).not.toHaveBeenCalled()
    expect(delays(notes)).toEqual([0, 48])
  })

  it('matches an all-digit group id, which both parsers coerce to a number', async () => {
    const notes = [note('c3', 'n1', '123'), note('e3', 'n2', '123')]
    state.notesByBar = { 'aphrodite:0': notes }

    const res = await run('arrange group 123 0 32')

    expect(delays(notes)).toEqual([0, 32])
    expect(res['arrange group'].formatted.group).toBe('123')
  })

  it('reports a group with no notes', async () => {
    const res = await run('arrange group missing 0th')
    expect(res['arrange group'].formatted).toEqual({
      error: 'no notes found for group missing',
    })
  })
})

describe('arrange bar', () => {
  it('applies the pattern to every group in the bar (help example)', async () => {
    const g1 = [note('c3', 'a1', 'g1'), note('e3', 'a2', 'g1'), note('g3', 'a3', 'g1')]
    const g2 = [note('d3', 'b1', 'g2', 10), note('f3', 'b2', 'g2', 10)]
    state.notesByBar = { 'aphrodite:0': [...g1, ...g2] }

    const res = await run('arrange bar aphrodite:0 0th quarter quarter,eighth')

    expect(delays(g1)).toEqual([0, 96, 144])
    // each group keeps its own start
    expect(delays(g2)).toEqual([10, 106])
    expect(res['arrange bar'].formatted).toEqual({
      bar: 'aphrodite:0',
      notesArranged: 5,
    })
  })
})

describe('arrange phase', () => {
  it('applies the pattern to every bar of the phase (help example)', async () => {
    const bar0 = [note('c3', 'a1', 'g1'), note('e3', 'a2', 'g1')]
    const bar1 = [note('c3', 'b1', 'g2'), note('e3', 'b2', 'g2')]
    const elsewhere = [note('c3', 'c1', 'g3'), note('e3', 'c2', 'g3')]
    state.notesByBar = {
      'aphrodite:0': bar0,
      'aphrodite:1': bar1,
      'aphrodite:2': [],
      'boethus:0': elsewhere,
    }

    const res = await run('arrange phase aphrodite 0th half')

    expect(delays(bar0)).toEqual([0, 192])
    expect(delays(bar1)).toEqual([0, 192])
    expect(delays(elsewhere)).toEqual([0, 0])
    expect(res['arrange phase'].formatted).toEqual({
      phase: 'aphrodite',
      bars: 2,
      notesArranged: 4,
    })
  })

  it('reads a multi-fraction token as one token', async () => {
    const bar0 = [note('c3', 'a1', 'g1'), note('e3', 'a2', 'g1')]
    state.notesByBar = { 'aphrodite:0': bar0 }

    await run('arrange phase aphrodite 0th half,quarter')

    expect(delayMock.mock.calls).toEqual([
      [['0th'], 0],
      [['half,quarter'], 0],
    ])
    expect(delays(bar0)).toEqual([0, 288])
  })
})

describe('arrange shift', () => {
  it('moves every note in a bar later (help example)', async () => {
    const bar0 = [note('c3', 'a1', 'g1', 0), note('e3', 'a2', 'g2', 10)]
    state.notesByBar = { 'aphrodite:0': bar0 }

    const res = await run('arrange shift aphrodite:0 64')

    expect(delays(bar0)).toEqual([64, 74])
    expect(res['arrange shift'].formatted).toEqual({
      shifted: 'aphrodite:0',
      notes: 2,
      ticks: 64,
    })
  })

  it('reads a negative tick amount as a number, not a flag (help example)', async () => {
    const group = [note('c3', 'a1', '90fe82', 40), note('e3', 'a2', '90fe82', 10)]
    state.notesByBar = { 'aphrodite:0': group }

    const res = await run('arrange shift 90fe82 -32')

    // clamped at zero
    expect(delays(group)).toEqual([8, 0])
    expect(res['arrange shift'].formatted.ticks).toBe(-32)
  })

  it('reports a tick amount that is not a number', async () => {
    state.notesByBar = { 'aphrodite:0': [note('c3', 'a1', 'g1')] }
    const res = await run('arrange shift aphrodite:0 lots')
    expect(res['arrange shift'].formatted).toEqual({
      error: "'lots' is not a tick amount",
    })
  })
})
