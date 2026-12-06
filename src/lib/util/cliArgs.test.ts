import { describe, expect, it } from 'vitest'

import { legacyLiteral, legacyOptionValue, scalarPositionals } from './cliArgs'

describe('scalarPositionals', () => {
  it('returns strings and numbers unchanged', () => {
    const positional: unknown[] = ['aphrodite:0', 4, '0th']
    expect(scalarPositionals(positional)).toBe(positional)
  })

  it('accepts an empty list', () => {
    expect(scalarPositionals([])).toEqual([])
  })

  it('names the position of a non-scalar', () => {
    expect(() => scalarPositionals(['a', { ref: 'el1' }])).toThrow(
      'Positional argument 2 must be a string or a number; got an object'
    )
  })

  it('rejects booleans, null and arrays', () => {
    expect(() => scalarPositionals([true])).toThrow('got a boolean')
    expect(() => scalarPositionals([null])).toThrow('got null')
    expect(() => scalarPositionals([[1]])).toThrow('got an array')
  })
})

describe('legacyOptionValue', () => {
  it('collapses a one-element array to its element', () => {
    expect(legacyOptionValue([0])).toBe(0)
    expect(legacyOptionValue(['0th'])).toBe('0th')
  })

  it('keeps arrays of several values', () => {
    expect(legacyOptionValue(['0th', 'half,eighth'])).toEqual([
      '0th',
      'half,eighth',
    ])
  })

  it('passes through scalars, undefined and empty arrays', () => {
    expect(legacyOptionValue('x')).toBe('x')
    expect(legacyOptionValue(undefined)).toBeUndefined()
    expect(legacyOptionValue([])).toEqual([])
  })
})

describe('legacyLiteral', () => {
  it('maps the strings true, false and null to their values, as 0.4 did', () => {
    expect(legacyLiteral('true')).toBe(true)
    expect(legacyLiteral('false')).toBe(false)
    expect(legacyLiteral('null')).toBeNull()
  })

  it('passes everything else through untouched', () => {
    expect(legacyLiteral('x')).toBe('x')
    expect(legacyLiteral('False')).toBe('False')
    expect(legacyLiteral(0)).toBe(0)
    expect(legacyLiteral(true)).toBe(true)
    expect(legacyLiteral(undefined)).toBeUndefined()
    expect(legacyLiteral(['false'])).toEqual(['false'])
  })
})
