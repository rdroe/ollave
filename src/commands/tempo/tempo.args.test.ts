import { createApp } from 'peprn'
import type { AppHandle } from 'peprn'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import tempo from './tempo'

// The argument boundary: real command lines through a real peprn 1.0 app.
// Expected values are worked out from what the 0.4 parser produced.

const mocks = vi.hoisted(() => ({
  addTempoSlider: vi.fn(),
  setAirSpeed: vi.fn(),
  playedMap: {} as Record<number, unknown[]>,
}))

vi.mock('../../lib/addTempoSlider', () => ({
  addTempoSlider: mocks.addTempoSlider,
}))
vi.mock('../../core/observables/masterTicksObservable', () => ({
  airSpeed: () => 12,
  exportableTick: () => 0,
  setAirSpeed: mocks.setAirSpeed,
  tempoFromAirSpeed: () => 14,
}))
vi.mock('../../core/mem', () => ({
  mem: () => ({ playedMap: mocks.playedMap }),
}))

let app: AppHandle

const run = async (line: string) => {
  const report = await app.run(line)
  const [task] = report.tasks
  if (!task) throw new Error('no task')
  if (task.status === 'error') throw task.error
  return task
}

beforeEach(async () => {
  vi.clearAllMocks()
  app = await createApp({ id: 'tempo-args', modules: { tempo }, history: null })
})

describe('tempo arguments', () => {
  it('sets the speed and adds a slider by default', async () => {
    await run('tempo 12')
    expect(mocks.setAirSpeed).toHaveBeenCalledWith(12)
    expect(mocks.addTempoSlider).toHaveBeenCalledWith('#controls-1')
  })

  it('--addSlider false adds no slider, as 0.4 parsed false to a boolean', async () => {
    await run('tempo 12 --addSlider false')
    expect(mocks.setAirSpeed).toHaveBeenCalledWith(12)
    expect(mocks.addTempoSlider).not.toHaveBeenCalled()
  })

  it('--addSlider null adds no slider either', async () => {
    await run('tempo 12 --addSlider null')
    expect(mocks.addTempoSlider).not.toHaveBeenCalled()
  })

  it('--addSlider true adds a slider', async () => {
    await run('tempo 12 --addSlider true')
    expect(mocks.addTempoSlider).toHaveBeenCalledTimes(1)
  })

  it('throws when the speed is not a number', async () => {
    await expect(run('tempo fast')).rejects.toThrow('Speed must be a number')
  })
})
