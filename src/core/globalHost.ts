/**
 * The object ollave publishes its shared state on: `window` in a browser,
 * where the app and the console read some of it (`window.realtimeTickRef`,
 * `window.mem__`). Where there is no `window` (node, server rendering) it is a
 * private object, so importing an ollave module, or calling into one, never
 * needs a browser global.
 *
 * In a browser this is `window` itself, so every `globalHost.x` is the same
 * property on the same object that `window.x` was.
 */
export const globalHost: Window & typeof globalThis =
  typeof window !== 'undefined' ? window : ({} as Window & typeof globalThis)
