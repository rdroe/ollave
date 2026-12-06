import { createApp } from 'peprn'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { NoteByBar } from '../../lib/schemas'

// The argument boundary of `copy`, driven through a real peprn 1.0 app. The
// lib functions the command calls are mocked, and the arguments they receive
// are asserted. Every expected value below is what the 0.4 parser produced for
// the same command line.

const copyBarMock = vi.fn()
const setLatestMapMock = vi.fn()
const state: { notesByBar: Record<string, NoteByBar[]> } = { notesByBar: {} }

vi.mock('../../lib/util/barsUtil', () => ({
  copyBarNotesWithNoteIdsAndGroupIds: (...a: unknown[]) => copyBarMock(...a),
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
// copy.ts takes parseColonTag through phase.ts; the real implementation lives
// in lib/util and has no heavy import graph.
vi.mock('../phase/phase', async () => ({
  parseColonTag: (
    await vi.importActual<typeof import('../../lib/util/parseColonTag')>(
      '../../lib/util/parseColonTag'
    )
  ).parseColonTag,
}))

import copy from './copy'

const note = (name: string): NoteByBar => ({
  note: name,
  tags: [],
  tagsObj: { noteId: [name] },
})

const run = async (line: string) => {
  const app = await createApp({ id: 'copyArgs', modules: { copy }, history: null })
  const report = await app.run(line)
  const [task] = report.tasks
  expect(task.error).toBeNull()
  expect(task.status).toBe('ok')
  return task.result as Record<string, { formatted: Record<string, unknown> }>
}

beforeEach(() => {
  copyBarMock.mockReset()
  setLatestMapMock.mockReset()
  state.notesByBar = {}
})

describe('copy (bare)', () => {
  it('returns usage', async () => {
    const res = await run('copy')
    expect(res.copy.formatted.usage).toContain('copy bar <src> <dst>')
    expect(copyBarMock).not.toHaveBeenCalled()
  })
})

describe('copy bar', () => {
  it('copies one bar onto another (help example)', async () => {
    const res = await run('copy bar aphrodite:0 aphrodite:4')
    expect(copyBarMock.mock.calls).toEqual([
      ['aphrodite:0', 'aphrodite:4', undefined, false],
    ])
    expect(setLatestMapMock).toHaveBeenCalledWith('compiled')
    expect(res['copy bar'].formatted).toEqual({
      copied: 'aphrodite:0 -> aphrodite:4',
    })
  })

  it('--move moves instead', async () => {
    const res = await run('copy bar aphrodite:0 boethus:0 --move')
    expect(copyBarMock.mock.calls).toEqual([
      ['aphrodite:0', 'boethus:0', undefined, true],
    ])
    expect(res['copy bar'].formatted).toEqual({
      moved: 'aphrodite:0 -> boethus:0',
    })
  })

  it('-m is the alias of --move', async () => {
    await run('copy bar aphrodite:0 boethus:0 -m')
    expect(copyBarMock.mock.calls).toEqual([
      ['aphrodite:0', 'boethus:0', undefined, true],
    ])
  })

  it('--move before the positionals leaves them positional (boolean takes no value)', async () => {
    await run('copy bar --move aphrodite:0 boethus:0')
    expect(copyBarMock.mock.calls).toEqual([
      ['aphrodite:0', 'boethus:0', undefined, true],
    ])
  })
})

describe('copy bars', () => {
  it('copies a range onto consecutive bars (help example)', async () => {
    const res = await run('copy bars aphrodite:0-3 aphrodite:8')
    expect(copyBarMock.mock.calls).toEqual([
      ['aphrodite:0', 'aphrodite:8', undefined, false, false],
      ['aphrodite:1', 'aphrodite:9', undefined, false, false],
      ['aphrodite:2', 'aphrodite:10', undefined, false, false],
      ['aphrodite:3', 'aphrodite:11', undefined, false, false],
    ])
    expect(res['copy bars'].formatted.copied).toHaveLength(4)
  })

  it('--move moves the section into another phase (help example)', async () => {
    const res = await run('copy bars aphrodite:0-3 boethus:0 --move')
    expect(copyBarMock.mock.calls).toEqual([
      ['aphrodite:0', 'boethus:0', undefined, true, false],
      ['aphrodite:1', 'boethus:1', undefined, true, false],
      ['aphrodite:2', 'boethus:2', undefined, true, false],
      ['aphrodite:3', 'boethus:3', undefined, true, false],
    ])
    expect(res['copy bars'].formatted.moved).toHaveLength(4)
  })
})

describe('copy phase', () => {
  it('copies every populated bar to the same indexes (help example)', async () => {
    state.notesByBar = {
      'aphrodite:0': [note('a')],
      'aphrodite:1': [],
      'aphrodite:2': [note('b')],
      'boethus:0': [note('c')],
    }
    const res = await run('copy phase aphrodite boethus')
    expect(copyBarMock.mock.calls).toEqual([
      ['aphrodite:0', 'boethus:0', undefined, false, false],
      ['aphrodite:2', 'boethus:2', undefined, false, false],
    ])
    expect(res['copy phase'].formatted.copied).toEqual([
      'aphrodite:0 -> boethus:0',
      'aphrodite:2 -> boethus:2',
    ])
  })

  it('stringifies numeric phase names, which both parsers coerce to numbers', async () => {
    state.notesByBar = { '1:0': [note('a')] }
    await run('copy phase 1 2 -m')
    expect(copyBarMock.mock.calls).toEqual([['1:0', '2:0', undefined, true, false]])
  })

  it('reports an empty source phase', async () => {
    const res = await run('copy phase nothing boethus')
    expect(res['copy phase'].formatted).toEqual({
      error: 'no populated bars found in phase nothing',
    })
    expect(setLatestMapMock).not.toHaveBeenCalled()
  })
})
