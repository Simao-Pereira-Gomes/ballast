/**
 * The Rule Set: the parameters encoding mainstream financial guidance that the
 * Owner is advised under. Versions are immutable: a change is a new version.
 * The default values and their sources are in
 * docs/research/0001-default-rule-set.md.
 */
import { Schema } from "effect"
import { Currency, eur } from "./money.ts"

const Months = Schema.Int
const Age = Schema.Int
const Amount = Schema.Struct({ cents: Schema.BigIntFromString, currency: Currency })
const Proportion = Schema.Struct({ basisPoints: Schema.Int })

/** What counts towards the Reserve, as codes the interface explains. */
export const ReserveEligibilityNote = Schema.Literals([
  "deposits",
  "term_deposits_if_withdrawable",
  "savings_certificates_after_3_months",
  "treasury_certificates_after_1_year",
  "certificate_accounts_count_in_full",
  "money_market_funds_excluded",
])
export type ReserveEligibilityNote = typeof ReserveEligibilityNote.Type

/**
 * Stored versions are immutable and read back with this schema, so a parameter
 * added later must be optional or have a default for older ones.
 */
export const RuleSet = Schema.Struct({
  version: Schema.Int,
  /** Months of all Expenses kept as Operating Cash. */
  operatingCashMonths: Months,
  /** Months of the Essential Baseline filled before High-Interest Debt is paid down. */
  starterReserveMonths: Months,
  /**
   * The Reserve Target's months: `base`, plus what the Financial Profile and
   * the Owner's adjustment add, kept between `min` and `max`.
   */
  reserveMonths: Schema.Struct({ base: Months, min: Months, max: Months }),
  employmentMonths: Schema.Struct({
    permanent: Months,
    fixed_term: Months,
    public_sector: Months,
    self_employed: Months,
    retired: Months,
    not_employed: Months,
  }),
  dependentMonths: Schema.Struct({ each: Months, max: Months }),
  /** By how many people in the household earn an income. */
  incomeMonths: Schema.Struct({ none: Months, one: Months, several: Months }),
  /** A Liability is High-Interest Debt when its rate is strictly above this. */
  highInterestAbove: Proportion,
  /** The largest share of all Investment any single stock should be. */
  concentrationLimit: Proportion,
  ppr: Schema.Struct({
    deductionRate: Proportion,
    /**
     * The most that can be deducted in a year, by age on 1 January. Youngest
     * band first; the last one has no upper age.
     */
    caps: Schema.Array(Schema.Struct({ upToAge: Schema.NullOr(Age), cap: Amount })),
    retiredCap: Amount,
  }),
  /** The equity share is `equityBase` minus the age, in percent, within the limits. */
  targetAllocation: Schema.Struct({
    equityBase: Schema.Int,
    minEquity: Proportion,
    maxEquity: Proportion,
  }),
  reserveEligibility: Schema.Struct({
    notes: Schema.Array(ReserveEligibilityNote),
    /** Per depositor per bank. */
    depositGuarantee: Amount,
  }),
})
export type RuleSet = typeof RuleSet.Type

const euros = (amount: bigint) => eur(amount * 100n)

/** Version 1: mainstream Portuguese and EU guidance as of 31 December 2026. */
export const defaultRuleSet: RuleSet = {
  version: 1,
  operatingCashMonths: 1,
  starterReserveMonths: 1,
  reserveMonths: { base: 6, min: 3, max: 12 },
  employmentMonths: {
    permanent: 0,
    fixed_term: 2,
    public_sector: -1,
    self_employed: 3,
    retired: 0,
    not_employed: 3,
  },
  dependentMonths: { each: 1, max: 3 },
  incomeMonths: { none: 3, one: 0, several: -1 },
  highInterestAbove: { basisPoints: 800 },
  concentrationLimit: { basisPoints: 1_000 },
  ppr: {
    deductionRate: { basisPoints: 2_000 },
    caps: [
      { upToAge: 34, cap: euros(400n) },
      { upToAge: 50, cap: euros(350n) },
      { upToAge: null, cap: euros(300n) },
    ],
    retiredCap: euros(0n),
  },
  targetAllocation: {
    equityBase: 110,
    minEquity: { basisPoints: 2_000 },
    maxEquity: { basisPoints: 9_000 },
  },
  reserveEligibility: {
    notes: ReserveEligibilityNote.literals,
    depositGuarantee: euros(100_000n),
  },
}
