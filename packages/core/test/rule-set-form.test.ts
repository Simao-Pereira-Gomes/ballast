import { Result } from "effect"
import { describe, expect, it } from "vitest"
import {
  Money,
  changedFields,
  decodeRuleSetForm,
  defaultRuleSet,
  nextVersion,
  ruleSetFields,
  ruleSetValue,
} from "../src/index.ts"
import type { RuleSet } from "../src/index.ts"

/** What the form submits when the Owner changes nothing but `changes`. */
const formFor = (changes: Record<string, string> = {}) => ({
  ...Object.fromEntries(
    ruleSetFields.map((field) => {
      const value = ruleSetValue(defaultRuleSet, field)
      return [field.name, field.kind === "count" ? `${value}` : `${value / 100}`]
    }),
  ),
  ...changes,
})

const decode = (changes: Record<string, string> = {}) =>
  decodeRuleSetForm(formFor(changes), defaultRuleSet)

const edited = (changes: Record<string, string>): RuleSet => Result.getOrThrow(decode(changes))

const problemsWith = (changes: Record<string, string>) =>
  Result.match(decode(changes), {
    onSuccess: () => [],
    onFailure: (error) => error.problems,
  })

describe("decodeRuleSetForm", () => {
  it("has a field for every number in the Rule Set but its version", () => {
    // Each number the schema holds, named as the fields are.
    const namesIn = (value: unknown, path: readonly string[]): readonly string[] => {
      if (typeof value === "bigint" || typeof value === "number") {
        const last = path.at(-1)
        return [(last === "cents" || last === "basisPoints" ? path.slice(0, -1) : path).join(".")]
      }
      if (typeof value !== "object" || value === null) return []
      return Object.entries(value).flatMap(([key, inner]) => namesIn(inner, [...path, key]))
    }
    const { version: _, ...parameters } = defaultRuleSet

    expect(ruleSetFields.map((field) => field.name).toSorted()).toEqual(
      namesIn(parameters, []).toSorted(),
    )
  })

  it("reads an unchanged form back as the same Rule Set", () => {
    expect(edited({})).toEqual(defaultRuleSet)
  })

  it("reads months, percentages with a comma and amounts", () => {
    const ruleSet = edited({
      "reserveMonths.base": "8",
      "employmentMonths.public_sector": "-2",
      highInterestAbove: "7,5",
      "ppr.caps.0.cap": "450,50",
      "ppr.caps.0.upToAge": "30",
    })

    expect(ruleSet.reserveMonths).toEqual({ base: 8, min: 3, max: 12 })
    expect(ruleSet.employmentMonths.public_sector).toBe(-2)
    expect(ruleSet.highInterestAbove).toEqual({ basisPoints: 750 })
    expect(ruleSet.ppr.caps[0]).toEqual({ upToAge: 30, cap: Money.eur(45_050n) })
  })

  it.each([
    ["reserveMonths.base", "", "invalid"],
    ["reserveMonths.base", "2.5", "invalid"],
    ["reserveMonths.max", "25", "out_of_range"],
    ["employmentMonths.retired", "-13", "out_of_range"],
    ["dependentMonths.max", "-1", "out_of_range"],
    ["dependentMonths.each", "-1", "out_of_range"],
    ["highInterestAbove", "101", "out_of_range"],
    ["ppr.retiredCap", "-1", "invalid"],
  ])("refuses %s given as %j", (field, text, problem) => {
    expect(problemsWith({ [field]: text })).toEqual([{ field, problem }])
  })

  it.each([
    [{ "reserveMonths.min": "7" }, "reserveMonths.base"],
    [{ "reserveMonths.max": "5" }, "reserveMonths.max"],
    [{ "targetAllocation.minEquity": "95" }, "targetAllocation.maxEquity"],
    [{ "ppr.caps.1.upToAge": "34" }, "ppr.caps.1.upToAge"],
  ])("refuses values out of order: %j", (changes, field) => {
    expect(problemsWith(changes)).toEqual([{ field, problem: "out_of_order" }])
  })
})

describe("nextVersion", () => {
  it("numbers a change one above the current version", () => {
    const next = nextVersion(defaultRuleSet, edited({ "reserveMonths.base": "8" }))

    expect(next?.version).toBe(2)
    expect(next?.reserveMonths.base).toBe(8)
    expect(defaultRuleSet.reserveMonths.base).toBe(6)
  })

  it("is nothing when no value differs", () => {
    expect(nextVersion(defaultRuleSet, edited({}))).toBeNull()
  })

  it("restores an earlier version's values as a new one", () => {
    const second = nextVersion(defaultRuleSet, edited({ "reserveMonths.base": "8" }))
    if (second === null) throw new Error("expected a version")

    expect(nextVersion(second, defaultRuleSet)).toEqual({ ...defaultRuleSet, version: 3 })
  })

  it("names what changed between two versions", () => {
    const changed = edited({ "reserveMonths.base": "8", concentrationLimit: "15" })

    expect(changedFields(defaultRuleSet, changed)).toEqual([
      "reserveMonths.base",
      "concentrationLimit",
    ])
  })
})
