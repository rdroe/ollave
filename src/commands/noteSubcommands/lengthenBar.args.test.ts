import { createApp } from 'peprn'
import type { AppHandle } from 'peprn'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { lengthenBar, lengthenBarFn } from './lengthenBar'

// The argument boundary: real command lines through a real peprn 1.0 app.
// Expected values are worked out from what the 0.4 parser produced.

type FakeNote = { tagsObj: Record<string, unknown[]> }

const mocks = vi.hoisted(() => {
  const state: { notesByBar: Record<string, FakeNote[]> } = { notesByBar: {} }
  const midiAt = vi.fn((_bar: string, percent: number) => percent * 10)
  return {
    state,
    mem: vi.fn(() => state),
    midiAt,
    midiAtBarUtil: vi.fn(() => midiAt),
    getNoteByBar: vi.fn((_mem: unknown, noteId: string): FakeNote | undefined =>
      Object.values(state.notesByBar)
        .flat()
        .find((note) => note.tagsObj.noteId?.[0] === noteId)
    ),
  }
})

vi.mock('../../core/mem', () => ({ mem: mocks.mem }))
vi.mock('../../lib/mapSongToTicks', () => ({
  midiAtBarUtil: mocks.midiAtBarUtil,
}))
vi.mock('../../lib/util/notesUtil', () => ({
  getNoteByBar: mocks.getNoteByBar,
}))

let app: AppHandle
let first: FakeNote
let second: FakeNote

const run = async (line: string) => {
  const report = await app.run(line)
  const [task] = report.tasks
  if (!task) throw new Error('no task')
  return task
}

beforeEach(async () => {
  vi.clearAllMocks()
  first = { tagsObj: { noteId: ['abc'], barId: ['bar1'] } }
  second = {
    tagsObj: {
      noteId: ['def'],
      barId: ['bar1'],
      duration: [600],
      barDelay: [500],
    },
  }
  mocks.state.notesByBar = { bar1: [first, second] }
  app = await createApp({
    id: 'lengthenBar-args',
    modules: { lengthenBar },
    history: null,
  })
})

describe('lengthenBar arguments', () => {
  it('keeps the module fn and the named export the same function', () => {
    expect(lengthenBar.fn).toBe(lengthenBarFn)
  })

  it('takes several --noteIds and a numeric --amount', async () => {
    const task = await run('lengthenBar --noteIds abc def --amount 2')
    expect(task.status).toBe('ok')
    expect(mocks.getNoteByBar).toHaveBeenCalledWith(mocks.mem, 'abc')
    expect(mocks.midiAt).toHaveBeenCalledWith('bar1', 100)
    expect(mocks.midiAt).toHaveBeenCalledWith('bar1', 0)
    // bar length 1000, amount 2: sliderMax 1999
    expect(first.tagsObj.sliderMax).toEqual([1999])
    expect(first.tagsObj.duration).toEqual([128])
    expect(second.tagsObj.sliderMax).toEqual([1999])
    expect(second.tagsObj.duration).toEqual([1100])
  })

  it('takes the options in either order', async () => {
    const task = await run('lengthenBar --amount 0.5 --noteIds def')
    expect(task.status).toBe('ok')
    expect(mocks.getNoteByBar).toHaveBeenCalledWith(mocks.mem, 'def')
    // bar length 1000, amount 0.5: sliderMax 499
    expect(second.tagsObj.sliderMax).toEqual([499])
    expect(second.tagsObj.duration).toEqual([-1])
  })

  it('rejects a missing or non-numeric amount', async () => {
    expect((await run('lengthenBar --noteIds abc')).status).toBe('error')
    expect((await run('lengthenBar --noteIds abc --amount lots')).status).toBe(
      'error'
    )
    expect(mocks.getNoteByBar).not.toHaveBeenCalled()
  })

  it('reports an unknown note', async () => {
    const task = await run('lengthenBar --noteIds nope --amount 2')
    expect(task.error?.message).toBe('note nope not found')
  })
})
