import { createApp, createMemoryHistory, UnknownCommandError } from 'peprn'
import type { Module } from 'peprn'
import { describe, expect, it } from 'vitest'

import fakeCli, { registerApp } from './peprnApp'

// The fakeCli bridge, pinned to what 0.4's fakeCli did.

const modules: Record<string, Module> = {
  chord: {
    fn: () => ({ formatted: { usage: 'chord <sub>' } }),
    submodules: {
      progressions: { fn: () => ({ formatted: ['childmost'] }) },
      bare: {},
      boom: {
        fn: () => {
          throw new Error('boom')
        },
      },
    },
  },
  phase: {
    submodules: {
      $: {
        fn: ({ args }) => `phase ${args.wildcards[0]}`,
        submodules: {
          follows: { fn: ({ args }) => ['follows', ...args.positional] },
        },
      },
    },
  },
  outer: {
    // a command that runs another while it is itself running, as `song init`
    // does with `song track init`
    fn: async () => ({ inner: await fakeCli('chord progressions', 'bridge-nested') }),
  },
}

let next = 0
const register = async (id = `bridge-${next++}`) => {
  const app = await createApp({ id, modules, history: createMemoryHistory() })
  registerApp(app)
  return app
}

describe('fakeCli', () => {
  it("resolves to the childmost module's own value, not the composite", async () => {
    const app = await register()
    await expect(fakeCli('chord progressions', app.id)).resolves.toEqual({
      formatted: ['childmost'],
    })
  })

  it('resolves to the value of a top-level command run on its own', async () => {
    const app = await register()
    await expect(fakeCli('chord', app.id)).resolves.toEqual({
      formatted: { usage: 'chord <sub>' },
    })
  })

  it('keys wildcard paths as typed', async () => {
    const app = await register()
    await expect(fakeCli('phase aphrodite follows x', app.id)).resolves.toEqual([
      'follows',
      'x',
    ])
  })

  it('resolves to undefined when the childmost module has no fn, as 0.4 did', async () => {
    const app = await register()
    await expect(fakeCli('chord bare', app.id)).resolves.toBeUndefined()
  })

  it('never writes to history, as 0.4 never did', async () => {
    const app = await register()
    await fakeCli('chord progressions', app.id)
    expect(app.history?.entries).toEqual([])
    // the store is live: a user run is recorded
    await app.run('chord')
    expect(app.history?.entries).toEqual(['chord'])
  })

  it('completes when called from inside a running command', async () => {
    await register('bridge-nested')
    await expect(fakeCli('outer', 'bridge-nested')).resolves.toEqual({
      inner: { formatted: ['childmost'] },
    })
  })

  it('rethrows the error the command threw', async () => {
    const app = await register()
    await expect(fakeCli('chord boom', app.id)).rejects.toThrow('boom')
  })

  it('throws on an unknown command, where 0.4 resolved to undefined', async () => {
    const app = await register()
    await expect(fakeCli('nope', app.id)).rejects.toBeInstanceOf(
      UnknownCommandError
    )
  })

  it('rejects more than one command line', async () => {
    const app = await register()
    await expect(fakeCli('chord\nchord progressions', app.id)).rejects.toThrow(
      'fakeCli runs exactly one command line; "chord\nchord progressions" gave 2 tasks'
    )
  })

  it('rejects blank input', async () => {
    const app = await register()
    await expect(fakeCli('   ', app.id)).rejects.toThrow('gave 0 tasks')
  })

  it('throws when no app is registered under the id', async () => {
    await expect(fakeCli('chord', 'bridge-missing')).rejects.toThrow(
      'no peprn app registered as "bridge-missing"'
    )
  })
})
