import { createApp } from 'peprn'
import type { AppHandle } from 'peprn'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The argument boundary of `chord`: real command lines through a real peprn
// 1.0 app, asserting what reaches the library. Every expectation below is
// what the 0.4 parser produced for the same line.

const phrase = {
  bars: [],
  violations: [],
  legal: true,
  cadence: null,
  fromKey: 'C major',
  toKey: 'C major',
  summary: '',
  meter: '4/4',
  notes: [],
}

const lib = vi.hoisted(() => ({
  nextChord: vi.fn((..._a: unknown[]) => ['X']),
  nextChordDetail: vi.fn((..._a: unknown[]) => []),
  randomProgression: vi.fn((..._a: unknown[]) => ['C']),
  pivotSuggestions: vi.fn((..._a: unknown[]) => []),
  mixtureSuggestions: vi.fn((..._a: unknown[]) => []),
  composeProgression: vi.fn((..._a: unknown[]): unknown => undefined),
  composeModulation: vi.fn((..._a: unknown[]): unknown => undefined),
  composeSpan: vi.fn((..._a: unknown[]): unknown => undefined),
  realizeProgression: vi.fn((..._a: unknown[]) => ({
    chords: [],
    legal: true,
    violations: [],
  })),
  detectCadences: vi.fn((..._a: unknown[]) => []),
  chordGraphCreate: vi.fn((..._a: unknown[]) => ({})),
}))

vi.mock('../../lib/nextChord', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  nextChord: lib.nextChord,
  nextChordDetail: lib.nextChordDetail,
}))
vi.mock('../../lib/randomProgression', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  randomProgression: lib.randomProgression,
}))
vi.mock('../../lib/pivots', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  pivotSuggestions: lib.pivotSuggestions,
}))
vi.mock('../../lib/mixture', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  mixtureSuggestions: lib.mixtureSuggestions,
}))
vi.mock('../../lib/composeProgression', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  composeProgression: lib.composeProgression,
  composeModulation: lib.composeModulation,
  composeSpan: lib.composeSpan,
}))
vi.mock('../../lib/partWriting', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  realizeProgression: lib.realizeProgression,
}))
vi.mock('../../lib/cadence', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  detectCadences: lib.detectCadences,
}))
vi.mock('../../lib/util/graphUtil', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  chordGraphCreate: lib.chordGraphCreate,
}))

import { mem } from '../../core/mem'
import { parseFigure } from '../../lib/figuredBass'
import { spanById } from '../../lib/spans'

import chord from './chord'

let app: AppHandle

const run = async (line: string) => {
  const report = await app.run(line)
  const task = report.tasks[0]
  if (!task) throw new Error(`no task for ${line}`)
  expect(task.error).toBeNull()
  expect(task.status).toBe('ok')
  return task
}

beforeEach(async () => {
  vi.clearAllMocks()
  lib.composeProgression.mockReturnValue(phrase)
  lib.composeModulation.mockReturnValue(phrase)
  lib.composeSpan.mockReturnValue(phrase)
  mem().phases = {}
  app = await createApp({ id: 'chord-args-test', modules: { chord } })
})

describe('chord next', () => {
  it('takes the chord positionally and the key from --tonic/--scale', async () => {
    await run('chord next Am --tonic A --scale minor')
    expect(lib.nextChord).toHaveBeenCalledWith('Am,3', 'A', 'minor')
    expect(lib.nextChordDetail).not.toHaveBeenCalled()
  })

  it('accepts the short aliases -t and -k', async () => {
    await run('chord next Am -t A -k minor')
    expect(lib.nextChord).toHaveBeenCalledWith('Am,3', 'A', 'minor')
  })

  it('--detail and -d switch to the detail call', async () => {
    await run('chord next Am --tonic A --scale minor --detail')
    await run('chord next Am -d -t A -k minor')
    expect(lib.nextChordDetail).toHaveBeenNthCalledWith(1, 'Am,3', 'A', 'minor', {})
    expect(lib.nextChordDetail).toHaveBeenNthCalledWith(2, 'Am,3', 'A', 'minor', {})
  })

  it('a boolean flag before the chord leaves the chord positional', async () => {
    await run('chord next --detail Am --tonic A --scale minor')
    expect(lib.nextChordDetail).toHaveBeenCalledWith('Am,3', 'A', 'minor', {})
  })

  it('--prev takes one chord', async () => {
    await run('chord next Bdim --detail --prev F --tonic A --scale minor')
    expect(lib.nextChordDetail).toHaveBeenCalledWith('Bdim,3', 'A', 'minor', {
      prev: ['F'],
    })
  })

  it('--prev takes every chord up to the next flag, as 0.4 did', async () => {
    await run('chord next Bdim -d -p F Am --tonic A --scale minor')
    expect(lib.nextChordDetail).toHaveBeenCalledWith('Bdim,3', 'A', 'minor', {
      prev: ['F', 'Am'],
    })
  })

  it('a valueless --prev is no context at all, as under 0.4', async () => {
    await run('chord next Bdim --detail --prev --tonic A --scale minor')
    expect(lib.nextChordDetail).toHaveBeenCalledWith('Bdim,3', 'A', 'minor', {})
  })

  it('--mixture / -m implies the detail call with mixture included', async () => {
    await run('chord next C --tonic C --scale major --mixture')
    await run('chord next C -m -t C -k major')
    for (const n of [1, 2]) {
      expect(lib.nextChordDetail).toHaveBeenNthCalledWith(n, 'C,3', 'C', 'major', {
        include: ['mixture'],
      })
    }
  })

  it('--smooth / -s ranks by voice leading from the chord itself', async () => {
    await run('chord next C --smooth --tonic C --scale major')
    await run('chord next C -s -t C -k major')
    for (const n of [1, 2]) {
      expect(lib.nextChordDetail).toHaveBeenNthCalledWith(n, 'C,3', 'C', 'major', {
        rankBy: 'voiceLeading',
        fromVoicing: ['C3', 'E3', 'G3'],
      })
    }
  })

  it('--phase / -f names the phase whose key is used', async () => {
    mem().phases.alpha = {
      id: 1,
      name: 'alpha',
      scaleTonic: 'C',
      scaleName: 'major',
      'follows-ids': [],
      barSizeMultiplier: null,
    }
    mem().phases.omega = {
      id: 2,
      name: 'omega',
      scaleTonic: 'A',
      scaleName: 'minor',
      'follows-ids': [],
      barSizeMultiplier: null,
    }
    await run('chord next C --phase alpha')
    await run('chord next C -f alpha')
    await run('chord next C')
    expect(lib.nextChord).toHaveBeenNthCalledWith(1, 'C,3', 'C', 'major')
    expect(lib.nextChord).toHaveBeenNthCalledWith(2, 'C,3', 'C', 'major')
    expect(lib.nextChord).toHaveBeenNthCalledWith(3, 'C,3', 'A', 'minor')
  })
})

describe('chord sketch', () => {
  it('the help example: --length 8 --seed 42', async () => {
    await run('chord sketch C --length 8 --seed 42 --tonic C --scale major')
    expect(lib.randomProgression).toHaveBeenCalledWith('C,3', 'C', 'major', 8, {
      seed: 42,
    })
  })

  it('-l, -e and -o arrive as numbers', async () => {
    await run('chord sketch C -l 4 -e 7 -o 10 -t C -k major')
    expect(lib.randomProgression).toHaveBeenCalledWith('C,3', 'C', 'major', 4, {
      seed: 7,
      weights: { dotted: 10 },
    })
  })

  it('defaults the length to 8 with no options', async () => {
    await run('chord sketch Am -t A -k minor')
    expect(lib.randomProgression).toHaveBeenCalledWith('Am,3', 'A', 'minor', 8, {})
  })
})

describe('chord pivots / mixture / progressions', () => {
  it('pivots takes the chord positionally', async () => {
    await run('chord pivots Am -t A -k minor')
    expect(lib.pivotSuggestions).toHaveBeenCalledWith('Am', 'A', 'minor')
  })

  it('mixture takes the key from the flags', async () => {
    await run('chord mixture --tonic C --scale major')
    expect(lib.mixtureSuggestions).toHaveBeenCalledWith('C', 'major')
  })

  it('progressions takes tonic and scale positionally', async () => {
    const task = await run('chord progressions A minor')
    expect(lib.chordGraphCreate).toHaveBeenCalledWith('A', 'minor')
    // 1.0's result is composite, childmost first; 0.4's fakeCli handed back
    // only the childmost entry, which is what getTriadByRomanNumeral reads
    expect(Object.keys(task.result ?? {})).toEqual(['chord progressions', 'chord'])
    expect(task.result?.['chord progressions']).toEqual({ formatted: [{}] })
  })

  it('progressions falls back to --tonic/--scale', async () => {
    await run('chord progressions --tonic C --scale major')
    expect(lib.chordGraphCreate).toHaveBeenCalledWith('C', 'major')
  })
})

describe('chord cadence', () => {
  it('the help example: --to PAC --bars 4', async () => {
    await run('chord cadence C --to PAC --bars 4 -t C -k major')
    expect(lib.composeProgression).toHaveBeenCalledWith('C', 'PAC', 4, 'C', 'major', {})
  })

  it('aliases -c, -b and -r; --meter is passed through', async () => {
    await run('chord cadence Am -c phrygian-half -b 3 -r 3/4 -t A -k minor')
    expect(lib.composeProgression).toHaveBeenCalledWith(
      'Am',
      'phrygian-half',
      3,
      'A',
      'minor',
      { meter: '3/4' }
    )
  })

  it('defaults to PAC over four bars', async () => {
    await run('chord cadence C -t C -k major')
    expect(lib.composeProgression).toHaveBeenCalledWith('C', 'PAC', 4, 'C', 'major', {})
  })
})

describe('chord modulate', () => {
  it('the help example: a quoted --key', async () => {
    await run('chord modulate Am --key "C major" --bars 4 -t A -k minor')
    expect(lib.composeModulation).toHaveBeenCalledWith(
      'Am',
      'PAC',
      4,
      'A',
      'minor',
      'C',
      'major',
      {}
    )
  })

  it('-y for --key, and --diatonic / -i drop the chromatic pivots', async () => {
    await run('chord modulate C -y "Db major" --diatonic -t C -k major')
    await run('chord modulate C --key "Db major" -i -t C -k major')
    for (const n of [1, 2]) {
      expect(lib.composeModulation).toHaveBeenNthCalledWith(
        n,
        'C',
        'PAC',
        4,
        'C',
        'major',
        'Db',
        'major',
        { extraPivots: [] }
      )
    }
  })
})

describe('chord realize', () => {
  it('the help example: one comma-separated positional', async () => {
    await run('chord realize C,F,G,C -t C -k major')
    expect(lib.realizeProgression).toHaveBeenCalledWith(['C', 'F', 'G', 'C'], {
      key: { tonic: 'C', mode: 'major' },
    })
  })

  it('takes several positionals too', async () => {
    await run('chord realize C F G C -t C -k major')
    expect(lib.realizeProgression).toHaveBeenCalledWith(['C', 'F', 'G', 'C'], {
      key: { tonic: 'C', mode: 'major' },
    })
  })

  it('--figures / -g is one comma-separated string', async () => {
    await run('chord realize C,F,G,C --figures 6,53,53,53 -t C -k major')
    await run('chord realize C,F,G,C -g 6,53,53,53 -t C -k major')
    const figures = ['6', '53', '53', '53'].map((f) => parseFigure(f) ?? undefined)
    for (const n of [1, 2]) {
      expect(lib.realizeProgression).toHaveBeenNthCalledWith(n, ['C', 'F', 'G', 'C'], {
        key: { tonic: 'C', mode: 'major' },
        figures,
      })
    }
  })

  it('the help example: --span / -n realizes a named span', async () => {
    await run('chord realize --span fauxbourdon -t C -k major')
    await run('chord realize -n fauxbourdon -t C -k major')
    for (const n of [1, 2]) {
      expect(lib.composeSpan).toHaveBeenNthCalledWith(
        n,
        spanById('fauxbourdon'),
        'C',
        'major',
        {}
      )
    }
    expect(lib.realizeProgression).not.toHaveBeenCalled()
  })
})

describe('chord analyze', () => {
  it('the help example: one comma-separated positional', async () => {
    await run('chord analyze C,F,Dm,G,C -t C -k major')
    expect(lib.detectCadences).toHaveBeenCalledWith(
      ['C', 'F', 'Dm', 'G', 'C'],
      'C',
      'major'
    )
  })
})
