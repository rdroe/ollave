/**
 * Narrowing helpers for peprn 1.0 argument records.
 *
 * peprn 1.0 hands a command `args.positional: unknown[]` and
 * `args.options: Record<string, unknown>`. 0.4.x typed positionals as
 * `(string | number)[]` and gave an option its value as a scalar when one was
 * supplied and as an array when several were. These helpers restore those two
 * guarantees at the boundary, so the body of a command can stay as it was.
 */

export type CliScalar = string | number

const describe = (value: unknown): string => {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'an array'
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`
}

/**
 * The positionals as 0.4.x typed them: every entry a string or a number.
 *
 * Throws on anything else. No 0.4.x input could produce one; under 1.0 it
 * takes an `@handle` that resolved to a non-scalar.
 */
export const scalarPositionals = (positional: readonly unknown[]): CliScalar[] => {
  positional.forEach((value, index) => {
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new Error(
        `Positional argument ${index + 1} must be a string or a number; got ${describe(value)}`
      )
    }
  })
  return positional as CliScalar[]
}

/**
 * The 0.4.x shape of an option that may take several values.
 *
 * 0.4.x let ANY option collect every token up to the next flag: one token came
 * back as a scalar, several as an array. 1.0 gives an option exactly one value
 * unless it is declared `array: true`, and then always an array. So an option
 * that used to accept several values is now declared `array: true`, and its
 * value is read through this: a one-element array collapses to its element,
 * everything else passes through untouched.
 *
 * Not for options 0.4.x itself declared `array: true` — those were always
 * arrays and still are.
 */
export const legacyOptionValue = (value: unknown): unknown =>
  Array.isArray(value) && value.length === 1 ? value[0] : value

/**
 * An option value with 0.4.x's literal parsing restored.
 *
 * 0.4.x JSON-parsed the value tokens `true`, `false` and `null` into real
 * values; 1.0 leaves them as strings, so `--addSlider false` would be truthy.
 * Those three strings map back to their values; everything else passes
 * through untouched.
 */
export const legacyLiteral = (value: unknown): unknown => {
  if (value === 'true') return true
  if (value === 'false') return false
  if (value === 'null') return null
  return value
}
