import { Data, Result, Schema } from "effect"
import { formText, parseIsoDate } from "./input.ts"
import * as Money from "./money.ts"

/** How the Owner earns a living: it says how stable their income is. */
export const EmploymentType = Schema.Literals([
  "permanent",
  "fixed_term",
  "public_sector",
  "self_employed",
  "retired",
  "not_employed",
])
export type EmploymentType = typeof EmploymentType.Type

export const employmentTypes: readonly EmploymentType[] = EmploymentType.literals

/** Above this, a count of people is a typo. */
export const maxPeople = 99
/** The most months the Owner can add to, or take from, the reserve months. */
export const maxAdjustmentMonths = 12

/** The Owner's circumstances that affect the advice. */
export interface FinancialProfile {
  readonly birthDate: Temporal.PlainDate
  readonly employmentType: EmploymentType
  readonly dependents: number
  /** How many people in the household earn an income, the Owner included. */
  readonly householdIncomes: number
  /** Months the Owner adds to, or takes from, the reserve months the Rule Set derives. */
  readonly adjustmentMonths: number
}

/**
 * What the Owner expects to spend in a month, standing in for history while
 * there is too little of it.
 */
export interface BaselineEstimate {
  readonly essential: Money.Money
  /** All Expenses, Essential ones included. */
  readonly total: Money.Money
}

export interface FinancialProfileForm {
  readonly profile: FinancialProfile
  /** `null` when history is long enough that no estimate is asked for. */
  readonly estimate: BaselineEstimate | null
}

export type FinancialProfileProblem =
  | { readonly field: "birthDate"; readonly problem: "required" | "invalid" | "under_age" }
  | { readonly field: "employmentType"; readonly problem: "required" }
  | { readonly field: "dependents"; readonly problem: "required" | "invalid" }
  | { readonly field: "householdIncomes"; readonly problem: "required" | "invalid" }
  | { readonly field: "adjustmentMonths"; readonly problem: "invalid" }
  | { readonly field: "essential"; readonly problem: "required" | "invalid" }
  | { readonly field: "total"; readonly problem: "required" | "invalid" | "below_essential" }

export class InvalidFinancialProfile extends Data.TaggedError("InvalidFinancialProfile")<{
  readonly problems: readonly FinancialProfileProblem[]
}> {}

const minimumAge = 18
/** Anyone born before this is a typo. */
const earliestBirthDate = Temporal.PlainDate.from("1900-01-01")
/** A thousand million euros a month: above this it's a typo, and soon too big to store. */
const maxEstimateCents = 100_000_000_000n

type Checked<A> = Result.Result<A, FinancialProfileProblem>

const checkBirthDate = (value: string, today: Temporal.PlainDate): Checked<Temporal.PlainDate> => {
  const fail = (problem: "required" | "invalid" | "under_age") =>
    Result.fail({ field: "birthDate", problem } as const)
  if (value === "") return fail("required")
  const date = parseIsoDate(value)
  if (
    date === undefined ||
    Temporal.PlainDate.compare(date, earliestBirthDate) < 0 ||
    Temporal.PlainDate.compare(date, today) > 0
  ) {
    return fail("invalid")
  }
  return date.until(today, { largestUnit: "years" }).years < minimumAge
    ? fail("under_age")
    : Result.succeed(date)
}

const checkEmploymentType = (value: string): Checked<EmploymentType> => {
  const decoded = Schema.decodeUnknownOption(EmploymentType)(value)
  return decoded._tag === "Some"
    ? Result.succeed(decoded.value)
    : Result.fail({ field: "employmentType", problem: "required" })
}

const checkPeople = (field: "dependents" | "householdIncomes", value: string): Checked<number> => {
  if (value === "") return Result.fail({ field, problem: "required" })
  return /^\d+$/.test(value) && Number(value) <= maxPeople
    ? Result.succeed(Number(value))
    : Result.fail({ field, problem: "invalid" })
}

const checkAdjustment = (value: string): Checked<number> => {
  if (value === "") return Result.succeed(0)
  return /^[+-]?\d+$/.test(value) && Math.abs(Number(value)) <= maxAdjustmentMonths
    ? Result.succeed(Number(value))
    : Result.fail({ field: "adjustmentMonths", problem: "invalid" })
}

const checkAmount = (field: "essential" | "total", value: string): Checked<Money.Money> => {
  if (value === "") return Result.fail({ field, problem: "required" })
  const amount = Money.parse(value, "EUR")
  return amount === undefined || amount.cents > maxEstimateCents
    ? Result.fail({ field, problem: "invalid" })
    : Result.succeed(amount)
}

const checkEstimate = (input: unknown) => {
  const essential = checkAmount("essential", formText(input, "essential"))
  const total = checkAmount("total", formText(input, "total"))
  const belowEssential =
    Result.isSuccess(essential) &&
    Result.isSuccess(total) &&
    Money.Order(total.success, essential.success) < 0
  return {
    essential,
    total: belowEssential
      ? Result.fail({ field: "total", problem: "below_essential" } as const)
      : total,
  }
}

/**
 * Checks what the Owner entered as their Financial Profile and, while history
 * is short, their estimate of a month's Expenses.
 */
export const decodeFinancialProfileForm = (
  input: unknown,
  { today, needsEstimate }: { today: Temporal.PlainDate; needsEstimate: boolean },
): Result.Result<FinancialProfileForm, InvalidFinancialProfile> => {
  const fields = {
    birthDate: checkBirthDate(formText(input, "birthDate"), today),
    employmentType: checkEmploymentType(formText(input, "employmentType")),
    dependents: checkPeople("dependents", formText(input, "dependents")),
    householdIncomes: checkPeople("householdIncomes", formText(input, "householdIncomes")),
    adjustmentMonths: checkAdjustment(formText(input, "adjustmentMonths")),
  }
  const amounts = needsEstimate ? checkEstimate(input) : undefined

  const profile = Result.all(fields)
  const estimate = amounts === undefined ? Result.succeed(null) : Result.all(amounts)
  if (Result.isSuccess(profile) && Result.isSuccess(estimate)) {
    return Result.succeed({ profile: profile.success, estimate: estimate.success })
  }
  const problems = [...Object.values(fields), ...Object.values(amounts ?? {})].flatMap(
    (checked: Checked<unknown>) => (Result.isFailure(checked) ? [checked.failure] : []),
  )
  return Result.fail(new InvalidFinancialProfile({ problems }))
}

/** How many complete calendar months of history replace the Owner's estimate. */
const monthsOfHistoryNeeded = 3

/** The first calendar month a history starting on `earliest` covers entirely. */
export const firstCompleteMonth = (earliest: Temporal.PlainDate): Temporal.PlainYearMonth =>
  earliest.day === 1 ? earliest.toPlainYearMonth() : earliest.toPlainYearMonth().add({ months: 1 })

/**
 * Whether there is enough history to do without the estimate: three complete
 * calendar months between the earliest Transaction and the month `today` is in.
 * A month the earliest Transaction only partly covers doesn't count.
 */
export const hasEnoughHistory = (
  earliest: Temporal.PlainDate | null,
  today: Temporal.PlainDate,
): boolean => {
  if (earliest === null) return false
  const enoughFrom = firstCompleteMonth(earliest).add({ months: monthsOfHistoryNeeded })
  return Temporal.PlainYearMonth.compare(today.toPlainYearMonth(), enoughFrom) >= 0
}
