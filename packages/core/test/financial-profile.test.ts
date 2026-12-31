import { Result } from "effect"
import { describe, expect, it } from "vitest"
import { Money, decodeFinancialProfileForm, hasEnoughHistory } from "../src/index.ts"

const today = Temporal.PlainDate.from("2026-12-31")

const profile = {
  birthDate: "1990-05-20",
  employmentType: "permanent",
  dependents: "1",
  householdIncomes: "2",
  adjustmentMonths: "-2",
}

const estimate = { essential: "1200", total: "1800,50" }

const problemsOf = (input: unknown, needsEstimate = false) => {
  const result = decodeFinancialProfileForm(input, { today, needsEstimate })
  return Result.isFailure(result) ? result.failure.problems : []
}

describe("decodeFinancialProfileForm", () => {
  it("accepts a profile with its estimate while history is short", () => {
    const decoded = decodeFinancialProfileForm(
      { ...profile, ...estimate },
      { today, needsEstimate: true },
    )

    expect(Result.getOrThrow(decoded)).toEqual({
      profile: {
        birthDate: Temporal.PlainDate.from("1990-05-20"),
        employmentType: "permanent",
        dependents: 1,
        householdIncomes: 2,
        adjustmentMonths: -2,
      },
      estimate: { essential: Money.eur(120_000n), total: Money.eur(180_050n) },
    })
  })

  it("asks for no estimate once history is long enough, whatever was submitted", () => {
    const decoded = decodeFinancialProfileForm(
      { ...profile, essential: "not an amount" },
      { today, needsEstimate: false },
    )

    expect(Result.getOrThrow(decoded).estimate).toBeNull()
  })

  it("adds no months when the adjustment is left empty", () => {
    const decoded = decodeFinancialProfileForm(
      { ...profile, adjustmentMonths: " " },
      { today, needsEstimate: false },
    )

    expect(Result.getOrThrow(decoded).profile.adjustmentMonths).toBe(0)
  })

  it("names every field that is missing", () => {
    expect(problemsOf({}, true)).toEqual([
      { field: "birthDate", problem: "required" },
      { field: "employmentType", problem: "required" },
      { field: "dependents", problem: "required" },
      { field: "householdIncomes", problem: "required" },
      { field: "essential", problem: "required" },
      { field: "total", problem: "required" },
    ])
  })

  it.each([
    ["2008-12-31", []],
    ["2009-01-01", [{ field: "birthDate", problem: "under_age" }]],
    ["2027-01-01", [{ field: "birthDate", problem: "invalid" }]],
    ["1899-12-31", [{ field: "birthDate", problem: "invalid" }]],
    ["1990-02-30", [{ field: "birthDate", problem: "invalid" }]],
  ])("takes a birth date of %s only from an adult", (birthDate, problems) => {
    expect(problemsOf({ ...profile, birthDate })).toEqual(problems)
  })

  it.each(["-1", "1.5", "two", "100"])("rejects %s dependents or incomes", (count) => {
    expect(problemsOf({ ...profile, dependents: count, householdIncomes: count })).toEqual([
      { field: "dependents", problem: "invalid" },
      { field: "householdIncomes", problem: "invalid" },
    ])
  })

  it("accepts no dependents and no incomes", () => {
    expect(problemsOf({ ...profile, dependents: "0", householdIncomes: "0" })).toEqual([])
  })

  it.each([
    ["-12", []],
    ["+12", []],
    ["-13", [{ field: "adjustmentMonths", problem: "invalid" }]],
    ["13", [{ field: "adjustmentMonths", problem: "invalid" }]],
    ["1.5", [{ field: "adjustmentMonths", problem: "invalid" }]],
  ])("adjusts by at most twelve whole months: %s", (adjustmentMonths, problems) => {
    expect(problemsOf({ ...profile, adjustmentMonths })).toEqual(problems)
  })

  it("rejects amounts it can't read", () => {
    expect(problemsOf({ ...profile, essential: "-5", total: "1.000,00" }, true)).toEqual([
      { field: "essential", problem: "invalid" },
      { field: "total", problem: "invalid" },
    ])
  })

  it("rejects an amount too large to be a month's Expenses", () => {
    const huge = "9".repeat(20)

    expect(problemsOf({ ...profile, essential: huge, total: huge }, true)).toEqual([
      { field: "essential", problem: "invalid" },
      { field: "total", problem: "invalid" },
    ])
  })

  it("rejects a total below the Essential figure it includes", () => {
    expect(problemsOf({ ...profile, essential: "1200", total: "1199,99" }, true)).toEqual([
      { field: "total", problem: "below_essential" },
    ])
    expect(problemsOf({ ...profile, essential: "1200", total: "1200" }, true)).toEqual([])
  })
})

describe("hasEnoughHistory", () => {
  const enough = (earliest: string | null, on: string) =>
    hasEnoughHistory(
      earliest === null ? null : Temporal.PlainDate.from(earliest),
      Temporal.PlainDate.from(on),
    )

  it("takes three complete calendar months before the current one", () => {
    expect(enough("2026-01-01", "2026-03-31")).toBe(false)
    expect(enough("2026-01-01", "2026-04-01")).toBe(true)
  })

  it("leaves out the month the earliest Transaction only partly covers", () => {
    expect(enough("2026-01-02", "2026-04-30")).toBe(false)
    expect(enough("2026-01-02", "2026-05-01")).toBe(true)
  })

  it("is never met without Transactions", () => {
    expect(enough(null, "2026-12-31")).toBe(false)
  })
})
