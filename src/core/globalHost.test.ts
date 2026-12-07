import { describe, expect, it } from 'vitest'

import { globalHost } from './globalHost'
import { mem } from './mem'
import { realtimeMode } from './observables/masterTicksObservable'

/**
 * test/setup.ts provides a `window`, as a browser does. With one present,
 * globalHost has to be that object and nothing else: the app reads
 * `window.realtimeTickRef.mode` directly, and `window.mem__` is what the
 * console and a second copy of the module share. The other half, no `window`
 * at all, is importHygiene.subpaths.test.ts.
 */
describe('globalHost where a window exists', () => {
  it('is the window itself', () => {
    expect(globalHost).toBe(window)
  })

  it('publishes mem on window', () => {
    expect(window.mem__).toBe(mem())
  })

  it('publishes the tick state the app reads on window', () => {
    expect(window.realtimeTickRef).toBeDefined()
    window.realtimeTickRef.mode = true
    expect(realtimeMode()).toBe(true)
    window.realtimeTickRef.mode = false
    expect(realtimeMode()).toBe(false)
  })
})
