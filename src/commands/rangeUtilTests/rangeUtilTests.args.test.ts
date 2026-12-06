import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'peprn'
import type { AppHandle } from 'peprn'

// The range test commands call straight into open-range; stub it so the
// assertions are about what the command line hands the body, not about ranges.
const openRange = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
  conversionStore: {} as Record<string, unknown>,
  registerRange: vi.fn(),
  registerReadableRange: vi.fn(),
  updateRange: vi.fn(),
  updateRangeInputInner: vi.fn(),
}))

vi.mock('open-range', () => {
  const noopSubscribe = () => () => undefined
  return {
    store: openRange.store,
    conversionStore: openRange.conversionStore,
    accessConversionStore: () => ({}),
    registerRange: openRange.registerRange,
    registerReadableRange: openRange.registerReadableRange,
    updateRange: openRange.updateRange,
    updateRangeInputInner: openRange.updateRangeInputInner,
    subscribeToRangeConvertedEndLoading: noopSubscribe,
    subscribeToRangeConvertedNextLeftRangeEndLoading: noopSubscribe,
    subscribeToRangeConvertedNextLeftRangeStartLoading: noopSubscribe,
    subscribeToRangeConvertedNextRightRangeEndLoading: noopSubscribe,
    subscribeToRangeConvertedNextRightRangeStartLoading: noopSubscribe,
    subscribeToRangeConvertedStartLoading: noopSubscribe,
    subscribeToRangeConvertedViewableRangeEndLoading: noopSubscribe,
    subscribeToRangeConvertedViewableRangeStartLoading: noopSubscribe,
    subscribeToRangeEndLoading: noopSubscribe,
    subscribeToRangeInputChanged: noopSubscribe,
    subscribeToRangeNextLeftRange: noopSubscribe,
    subscribeToRangeNextRightRange: noopSubscribe,
    subscribeToRangeStartLoading: noopSubscribe,
    subscribeToRangeViewableRange: noopSubscribe,
  }
})

import { testRangeInner, testRangeUtil, testReadableRange } from './rangeUtilTests'

// testRangeUtil renders its results into the DOM; the suite runs under node.
class FakeElement {
  id = ''
  style: Record<string, string> = {}
  innerHTML = ''
  scrollTop = 0
  children: FakeElement[] = []
  set textContent(text: string) {
    this.innerHTML = text
  }
  appendChild(child: FakeElement) {
    this.children.push(child)
  }
}

let app: AppHandle

const run = async (line: string) => {
  const report = await app.run(line)
  const [task] = report.tasks
  if (!task) throw new Error(`no task for ${line}`)
  return task
}

beforeEach(async () => {
  vi.clearAllMocks()
  // the input subcommands log the current input before updating it
  openRange.store['testRange'] = { input: 0 }
  openRange.conversionStore['testReadableRange'] = { input: '0' }
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  const elements = new Map<string, FakeElement>()
  vi.stubGlobal('document', {
    body: new FakeElement(),
    getElementById: (id: string) => elements.get(id) ?? null,
    createElement: () => new FakeElement(),
  })
  app = await createApp({
    id: 'rangeUtilTests-args',
    modules: {
      testRange: testRangeInner,
      testReadableRange,
      testRangeUtil,
    },
  })
})

describe('testRange', () => {
  it('registers the range when run bare (ancestralDepth 0)', async () => {
    const task = await run('testRange')
    expect(task.status).toBe('ok')
    expect(openRange.registerRange).toHaveBeenCalledTimes(1)
    expect(openRange.registerRange.mock.calls[0]?.[0]).toBe('testRange')
    expect(openRange.registerRange.mock.calls[0]?.[1]).toBe(0)
  })

  it('input passes its numeric positional and the parent does not re-register', async () => {
    const task = await run('testRange input 5')
    expect(task.status).toBe('ok')
    expect(openRange.updateRangeInputInner).toHaveBeenCalledWith('testRange', 5)
    // the parent sits at ancestralDepth 1, so it only reads the store
    expect(openRange.registerRange).not.toHaveBeenCalled()
  })

  it('input passes negative and decimal numbers as numbers', async () => {
    await run('testRange input -3')
    await run('testRange input 2.5')
    expect(openRange.updateRangeInputInner.mock.calls).toEqual([
      ['testRange', -3],
      ['testRange', 2.5],
    ])
  })

  it('cleanup does not re-register the parent', async () => {
    const task = await run('testRange cleanup')
    expect(task.status).toBe('ok')
    expect(openRange.registerRange).not.toHaveBeenCalled()
    expect(task.result?.['testRange cleanup']).toMatchObject({ countAfter: 0 })
    expect(task.result?.['testRange']).toEqual({ formatted: { input: 0 } })
  })
})

describe('testReadableRange', () => {
  it('registers the readable range when run bare', async () => {
    const task = await run('testReadableRange')
    expect(task.status).toBe('ok')
    expect(openRange.registerReadableRange).toHaveBeenCalledTimes(1)
    expect(openRange.registerReadableRange.mock.calls[0]?.[0]).toBe(
      'testReadableRange'
    )
  })

  it('input stringifies its first positional', async () => {
    await run('testReadableRange input 20')
    await run('testReadableRange input abc')
    expect(openRange.updateRange.mock.calls).toEqual([
      ['testReadableRange', '20'],
      ['testReadableRange', 'abc'],
    ])
    expect(openRange.registerReadableRange).not.toHaveBeenCalled()
  })
})

describe('testRangeUtil', () => {
  it('runs only the named test', async () => {
    openRange.registerRange.mockImplementation((rangeId: string) => {
      openRange.store[rangeId] = {
        viewableRange: [95, 105],
        nextLeftRange: [80, 95],
        nextRightRange: [105, 120],
      }
    })
    const task = await run('testRangeUtil registerRange')
    expect(task.status).toBe('ok')
    expect(openRange.registerRange).toHaveBeenCalledTimes(1)
    expect(openRange.registerRange.mock.calls[0]?.[0]).toBe(
      'testRangeUtil-basic-numeric-range'
    )
    expect(openRange.registerReadableRange).not.toHaveBeenCalled()
    const result = task.result?.['testRangeUtil'] as {
      formatted: Record<string, { success: boolean }>
    }
    expect(Object.keys(result.formatted)).toEqual(['registerRangeBasicNumeric'])
    expect(result.formatted.registerRangeBasicNumeric?.success).toBe(true)
  })

  it('cleanup leaves the parent at ancestralDepth 1, returning stored results', async () => {
    const task = await run('testRangeUtil cleanup')
    expect(task.status).toBe('ok')
    expect(openRange.registerRange).not.toHaveBeenCalled()
    expect(openRange.registerReadableRange).not.toHaveBeenCalled()
    expect(task.result?.['testRangeUtil cleanup']).toMatchObject({
      countBefore: 0,
      countAfter: 0,
    })
    expect(task.result?.['testRangeUtil']).toHaveProperty('formatted')
  })
})
