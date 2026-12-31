import { describe, expect, it } from "vitest"
import { barScale, chartScale } from "./chart-scale.ts"

describe("chartScale", () => {
  it("spans from zero to a round step above the largest amount", () => {
    const scale = chartScale([0n, 123_456n])

    expect(scale.ticks).toEqual([0n, 50_000n, 100_000n, 150_000n])
    expect(scale.zero).toBe(0)
    expect(scale.bar(75_000n)).toEqual({ start: 0, size: 50 })
  })

  it("hangs negative amounts below zero on the same scale", () => {
    const scale = chartScale([-5_000n, 10_000n])

    expect(scale.ticks).toEqual([-5_000n, 0n, 5_000n, 10_000n])
    expect(scale.zero).toBeCloseTo(100 / 3)
    expect(scale.bar(-5_000n)).toEqual({ start: 0, size: scale.zero })
    expect(scale.bar(10_000n).start).toBe(scale.zero)
  })

  it("still has an axis when every amount is zero", () => {
    const scale = chartScale([0n, 0n])

    expect(scale.ticks).toEqual([0n, 100n])
    expect(scale.bar(0n)).toEqual({ start: 0, size: 0 })
  })
})

describe("barScale", () => {
  it("lets the largest amount fill the axis, with negative ones left of zero", () => {
    const scale = barScale([-2_500n, 7_500n])

    expect(scale.zero).toBe(25)
    expect(scale.at(-2_500n)).toBe(0)
    expect(scale.at(7_500n)).toBe(100)
    expect(scale.bar(7_500n)).toEqual({ start: 25, size: 75 })
    expect(scale.bar(-2_500n)).toEqual({ start: 0, size: 25 })
  })

  it("draws nothing when every amount is zero", () => {
    expect(barScale([0n]).bar(0n)).toEqual({ start: 0, size: 0 })
  })
})
