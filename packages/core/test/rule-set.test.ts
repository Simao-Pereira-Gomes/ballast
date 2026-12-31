import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Money, RuleSet, defaultRuleSet } from "../src/index.ts"

/** The values the Owner approved: docs/research/0001-default-rule-set.md. */
describe("the default Rule Set", () => {
  it("is version 1", () => {
    expect(defaultRuleSet.version).toBe(1)
  })

  it("keeps a month of Expenses as Operating Cash and a month of Essential ones as Starter Reserve", () => {
    expect(defaultRuleSet.operatingCashMonths).toBe(1)
    expect(defaultRuleSet.starterReserveMonths).toBe(1)
  })

  it("starts the Reserve Target at six months, between three and twelve", () => {
    expect(defaultRuleSet.reserveMonths).toEqual({ base: 6, min: 3, max: 12 })
  })

  it("adds or takes months for the Financial Profile", () => {
    expect(defaultRuleSet.employmentMonths).toEqual({
      permanent: 0,
      public_sector: -1,
      fixed_term: 2,
      self_employed: 3,
      retired: 0,
      not_employed: 3,
    })
    expect(defaultRuleSet.dependentMonths).toEqual({ each: 1, max: 3 })
    expect(defaultRuleSet.incomeMonths).toEqual({ none: 3, one: 0, several: -1 })
  })

  it("treats a TAEG above 8% as High-Interest Debt, and a stock above 10% as concentrated", () => {
    expect(defaultRuleSet.highInterestAbove).toEqual({ basisPoints: 800 })
    expect(defaultRuleSet.concentrationLimit).toEqual({ basisPoints: 1_000 })
  })

  it("deducts 20% of what goes into a PPR, up to a cap by age", () => {
    expect(defaultRuleSet.ppr).toEqual({
      deductionRate: { basisPoints: 2_000 },
      caps: [
        { upToAge: 34, cap: Money.eur(40_000n) },
        { upToAge: 50, cap: Money.eur(35_000n) },
        { upToAge: null, cap: Money.eur(30_000n) },
      ],
      retiredCap: Money.eur(0n),
    })
  })

  it("holds 110 minus age in equity, between 20% and 90%", () => {
    expect(defaultRuleSet.targetAllocation).toEqual({
      equityBase: 110,
      minEquity: { basisPoints: 2_000 },
      maxEquity: { basisPoints: 9_000 },
    })
  })

  it("says what counts as Reserve and how much a bank deposit is guaranteed for", () => {
    expect(defaultRuleSet.reserveEligibility).toEqual({
      notes: [
        "deposits",
        "term_deposits_if_withdrawable",
        "savings_certificates_after_3_months",
        "treasury_certificates_after_1_year",
        "certificate_accounts_count_in_full",
        "money_market_funds_excluded",
      ],
      depositGuarantee: Money.eur(10_000_000n),
    })
  })

  it("survives being stored and read back", () => {
    const stored: unknown = JSON.parse(JSON.stringify(Schema.encodeSync(RuleSet)(defaultRuleSet)))

    expect(Schema.decodeUnknownSync(RuleSet)(stored)).toEqual(defaultRuleSet)
  })
})
