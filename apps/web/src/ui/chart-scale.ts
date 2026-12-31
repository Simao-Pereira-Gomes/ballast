/** Where a bar sits along its axis, in percent of the axis from its low end. */
export interface Bar {
  readonly start: number
  readonly size: number
}

export interface BarScale {
  /** Where zero sits, in percent of the axis from its low end. */
  readonly zero: number
  /** Where an amount sits, in percent of the axis from its low end. */
  readonly at: (cents: bigint) => number
  /** The bar from zero to an amount. */
  readonly bar: (cents: bigint) => Bar
}

export interface ChartScale extends BarScale {
  /** Round amounts in cents at which to draw gridlines, lowest first, zero included. */
  readonly ticks: readonly bigint[]
}

/** About how many gridline steps an axis has. */
const steps = 3n

/** The smallest of 1, 2 or 5 times a power of ten that is at least `cents`, from one euro up. */
const roundStep = (cents: bigint): bigint => {
  for (let magnitude = 100n; ; magnitude *= 10n) {
    for (const factor of [1n, 2n, 5n]) {
      if (factor * magnitude >= cents) return factor * magnitude
    }
  }
}

const lowestOf = (amounts: readonly bigint[]) =>
  amounts.reduce((low, cents) => (cents < low ? cents : low), 0n)

const highestOf = (amounts: readonly bigint[]) =>
  amounts.reduce((high, cents) => (cents > high ? cents : high), 0n)

/** Positions along an axis from `bottom` to `top`; only these are floating point. */
const between = (bottom: bigint, top: bigint): BarScale => {
  const percent = (cents: bigint) => (Number(cents) * 100) / Number(top - bottom || 1n)
  const zero = percent(-bottom)
  return {
    zero,
    at: (cents) => zero + percent(cents),
    bar: (cents) =>
      cents < 0n
        ? { start: zero - percent(-cents), size: percent(-cents) }
        : { start: zero, size: percent(cents) },
  }
}

/** Bars sharing one zero, the largest filling what room its side of zero has. */
export const barScale = (amounts: readonly bigint[]): BarScale =>
  between(lowestOf(amounts), highestOf(amounts))

/**
 * The axis for a set of amounts in cents. It always includes zero, so that
 * negative amounts hang below it.
 */
export const chartScale = (amounts: readonly bigint[]): ChartScale => {
  const lowest = lowestOf(amounts)
  const highest = highestOf(amounts)
  const step = roundStep((highest - lowest + steps - 1n) / steps)
  const bottom = -((-lowest + step - 1n) / step) * step
  const rounded = ((highest + step - 1n) / step) * step
  const top = rounded === bottom ? step : rounded

  const ticks: bigint[] = []
  for (let tick = bottom; tick <= top; tick += step) ticks.push(tick)

  return { ticks, ...between(bottom, top) }
}
