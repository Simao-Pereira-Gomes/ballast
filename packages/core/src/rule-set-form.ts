/**
 * Editing the Rule Set: which of its numbers the Owner can change, the checks
 * on what they type, and when a change makes a new version.
 */
import { Data, Result, Schema } from "effect"
import { formText } from "./input.ts"
import * as Money from "./money.ts"
import { RuleSet } from "./rule-set.ts"

/** A whole number, a percentage held as basis points, or an amount held as cents. */
export type RuleSetFieldKind = "count" | "percent" | "amount"

export interface RuleSetField {
  /** Where the value sits in the Rule Set, dot separated; also its form field. */
  readonly name: string
  readonly kind: RuleSetFieldKind
  /** The limits, in the unit the value is held in. */
  readonly min: number
  readonly max: number
}

const count = (name: string, min: number, max: number): RuleSetField => ({
  name,
  kind: "count",
  min,
  max,
})
const months = (name: string) => count(name, 0, 24)
const adjustment = (name: string) => count(name, -12, 12)
const percent = (name: string): RuleSetField => ({ name, kind: "percent", min: 0, max: 10_000 })
const amount = (name: string): RuleSetField => ({
  name,
  kind: "amount",
  min: 0,
  max: 100_000_000_00,
})

export const ruleSetFields: readonly RuleSetField[] = [
  months("operatingCashMonths"),
  months("starterReserveMonths"),
  months("reserveMonths.base"),
  months("reserveMonths.min"),
  months("reserveMonths.max"),
  adjustment("employmentMonths.permanent"),
  adjustment("employmentMonths.fixed_term"),
  adjustment("employmentMonths.public_sector"),
  adjustment("employmentMonths.self_employed"),
  adjustment("employmentMonths.retired"),
  adjustment("employmentMonths.not_employed"),
  // Dependents only ever add: a negative cap would take months from someone with none.
  count("dependentMonths.each", 0, 12),
  count("dependentMonths.max", 0, 12),
  adjustment("incomeMonths.none"),
  adjustment("incomeMonths.one"),
  adjustment("incomeMonths.several"),
  percent("highInterestAbove"),
  percent("concentrationLimit"),
  percent("ppr.deductionRate"),
  count("ppr.caps.0.upToAge", 0, 120),
  amount("ppr.caps.0.cap"),
  count("ppr.caps.1.upToAge", 0, 120),
  amount("ppr.caps.1.cap"),
  amount("ppr.caps.2.cap"),
  amount("ppr.retiredCap"),
  count("targetAllocation.equityBase", 0, 200),
  percent("targetAllocation.minEquity"),
  percent("targetAllocation.maxEquity"),
  amount("reserveEligibility.depositGuarantee"),
]

const objectAt = (value: unknown): object => {
  if (typeof value !== "object" || value === null) throw new Error("rule set: no such field")
  return value
}

/** What holds the value of `field` in a Rule Set or its stored form, and under which key. */
const slot = (ruleSet: unknown, { name, kind }: RuleSetField): [object, string] => {
  const keys = name.split(".")
  if (kind === "percent") keys.push("basisPoints")
  if (kind === "amount") keys.push("cents")
  const last = keys.pop() ?? ""
  let holder = objectAt(ruleSet)
  for (const key of keys) holder = objectAt(Reflect.get(holder, key))
  return [holder, last]
}

/** A field's value in the unit it is held in: a count, basis points or cents. */
export const ruleSetValue = (ruleSet: RuleSet, field: RuleSetField): number =>
  Number(Reflect.get(...slot(ruleSet, field)))

export type RuleSetProblem = {
  readonly field: string
  readonly problem: "invalid" | "out_of_range" | "out_of_order"
}

export class InvalidRuleSet extends Data.TaggedError("InvalidRuleSet")<{
  readonly problems: readonly RuleSetProblem[]
}> {}

const wholeNumber = /^-?\d{1,4}$/

/** A number with up to two decimals, as hundredths: cents, or basis points. */
const hundredths = (text: string): number | undefined => {
  const money = Money.parse(text, "EUR")
  return money && Number(money.cents)
}

// Percentages too: one above 100 is read, so it can be told it is out of range.
const read: Record<RuleSetFieldKind, (text: string) => number | undefined> = {
  count: (text) => (wholeNumber.test(text) ? Number(text) : undefined),
  percent: hundredths,
  amount: hundredths,
}

/** Pairs that must not cross, each with the field blamed when they do. */
const orders: readonly {
  readonly lower: string
  readonly upper: string
  readonly blame: string
  readonly strictly?: true
}[] = [
  { lower: "reserveMonths.min", upper: "reserveMonths.base", blame: "reserveMonths.base" },
  { lower: "reserveMonths.base", upper: "reserveMonths.max", blame: "reserveMonths.max" },
  {
    lower: "targetAllocation.minEquity",
    upper: "targetAllocation.maxEquity",
    blame: "targetAllocation.maxEquity",
  },
  {
    lower: "ppr.caps.0.upToAge",
    upper: "ppr.caps.1.upToAge",
    blame: "ppr.caps.1.upToAge",
    strictly: true,
  },
]

/** Another version was saved since the one the Owner was editing. */
export class StaleRuleSet extends Data.TaggedError("StaleRuleSet") {}

/** `base` with the submitted values; its version number is left as it was. */
export const decodeRuleSetForm = (
  input: unknown,
  base: RuleSet,
): Result.Result<RuleSet, InvalidRuleSet> => {
  // A deep copy in the stored form, where amounts are text.
  const draft: unknown = JSON.parse(JSON.stringify(Schema.encodeSync(RuleSet)(base)))
  const values = new Map<string, number>()
  const problems: RuleSetProblem[] = []
  for (const field of ruleSetFields) {
    const value = read[field.kind](formText(input, field.name))
    if (value === undefined) problems.push({ field: field.name, problem: "invalid" })
    else if (value < field.min || value > field.max) {
      problems.push({ field: field.name, problem: "out_of_range" })
    } else {
      values.set(field.name, value)
      Reflect.set(...slot(draft, field), field.kind === "amount" ? `${value}` : value)
    }
  }
  for (const { lower, upper, blame, strictly } of orders) {
    const low = values.get(lower)
    const high = values.get(upper)
    if (low === undefined || high === undefined) continue
    if (low > high || (strictly && low === high)) {
      problems.push({ field: blame, problem: "out_of_order" })
    }
  }
  return problems.length > 0
    ? Result.fail(new InvalidRuleSet({ problems }))
    : Result.succeed(Schema.decodeUnknownSync(RuleSet)(draft))
}

/** The names of the fields whose values differ between two Rule Sets. */
export const changedFields = (before: RuleSet, after: RuleSet): readonly string[] =>
  ruleSetFields
    .filter((field) => ruleSetValue(before, field) !== ruleSetValue(after, field))
    .map((field) => field.name)

/** `values` as the version after `current`; `null` when they would change nothing. */
export const nextVersion = (current: RuleSet, values: RuleSet): RuleSet | null =>
  changedFields(current, values).length === 0 ? null : { ...values, version: current.version + 1 }
