/**
 * The peprn 0.4.x parsed-argument shape, restated as ollave's own type.
 *
 * peprn 1.0 removed `ParsedCli`: arguments are now an `Args` record whose
 * options are NAMESPACED under `options` and whose positionals are `unknown[]`
 * named `positional`. This file is deliberately NOT that. It reproduces the
 * OLD shape so the modules that still speak it keep compiling while the
 * migration proceeds file by file.
 *
 * Two reasons it exists rather than importing from peprn:
 *
 *  1. It is the seam. Every remaining reference to this type is a site the
 *     semantic pass still has to convert; when the last one goes, so does this
 *     file. Grep for `LegacyParsedCli` to see how much is left.
 *  2. peprn's types were leaking into ollave's own published `.d.ts` — 16 of
 *     them — which is why a peprn major forced an ollave major at all. Naming
 *     the contract here is the first step in ending that.
 */

type ParsedArg = string | number | boolean | (string | number | boolean)[]

export type LegacyParsedCli = {
  _: string[]
  positionalNonCommands: (string | number)[]
  'c:c': string[]
  commands: string[]
  'c:n': string[]
  names: string[]
  temp?: ParsedArg
  moduleNames: string[]
  rawIn: string | string[]
  [optName: string]: ParsedArg | undefined
}

/** Just the positional list — by far the most-referenced part of the shape. */
export type LegacyPositionals = LegacyParsedCli['positionalNonCommands']
