/** What each Rule Set parameter is called, how it is grouped and how its value reads. */
import { Money, ruleSetFields, ruleSetValue } from "@ballast/core"
import type { ReserveEligibilityNote, RuleSet, RuleSetField, RuleSetProblem } from "@ballast/core"
import { m } from "@/paraglide/messages.js"
import { formatInterestRate, interestRateForInput } from "@/ui/account-terms.ts"
import { employmentLabel } from "@/ui/employment-type.ts"
import { amountForInput, formatMoney } from "@/ui/format.ts"
import { keepDecimal, keepDigits } from "@/ui/numeric-input.ts"

interface Parameter {
  readonly label: () => string
  readonly hint?: () => string
}

const parameters: Record<string, Parameter> = {
  operatingCashMonths: {
    label: m.rule_operating_months,
    hint: m.rule_operating_months_hint,
  },
  starterReserveMonths: { label: m.rule_starter_months, hint: m.rule_starter_months_hint },
  "reserveMonths.base": { label: m.rule_base_months, hint: m.rule_base_months_hint },
  "reserveMonths.min": { label: m.rule_min_months, hint: m.rule_min_months_hint },
  "reserveMonths.max": { label: m.rule_max_months, hint: m.rule_max_months_hint },
  "employmentMonths.permanent": { label: employmentLabel.permanent },
  "employmentMonths.fixed_term": { label: employmentLabel.fixed_term },
  "employmentMonths.public_sector": { label: employmentLabel.public_sector },
  "employmentMonths.self_employed": { label: employmentLabel.self_employed },
  "employmentMonths.retired": { label: employmentLabel.retired },
  "employmentMonths.not_employed": { label: employmentLabel.not_employed },
  "dependentMonths.each": { label: m.rule_dependent_each },
  "dependentMonths.max": { label: m.rule_dependent_max },
  "incomeMonths.none": { label: m.rule_income_none },
  "incomeMonths.one": { label: m.rule_income_one },
  "incomeMonths.several": { label: m.rule_income_several },
  highInterestAbove: { label: m.rule_high_interest, hint: m.rule_high_interest_hint },
  concentrationLimit: { label: m.rule_concentration, hint: m.rule_concentration_hint },
  "ppr.deductionRate": { label: m.rule_ppr_rate, hint: m.rule_ppr_rate_hint },
  "ppr.caps.0.upToAge": { label: m.rule_ppr_first_age },
  "ppr.caps.0.cap": { label: m.rule_ppr_first_cap },
  "ppr.caps.1.upToAge": { label: m.rule_ppr_second_age },
  "ppr.caps.1.cap": { label: m.rule_ppr_second_cap },
  "ppr.caps.2.cap": { label: m.rule_ppr_last_cap },
  "ppr.retiredCap": { label: m.rule_ppr_retired_cap },
  "targetAllocation.equityBase": { label: m.rule_equity_base, hint: m.rule_equity_base_hint },
  "targetAllocation.minEquity": { label: m.rule_equity_min },
  "targetAllocation.maxEquity": { label: m.rule_equity_max },
  "reserveEligibility.depositGuarantee": {
    label: m.rule_deposit_guarantee,
    hint: m.rule_deposit_guarantee_hint,
  },
}

export const parameterFor = ({ name }: RuleSetField): Parameter => {
  const parameter = parameters[name]
  if (parameter === undefined) throw new Error(`No label for the Rule Set field ${name}`)
  return parameter
}

const groupNames: readonly {
  readonly title: () => string
  readonly hint?: () => string
  /** The start of the names of the fields in it. */
  readonly prefixes: readonly string[]
  /** Whether its fields are listed as rows, label beside value. */
  readonly compact?: true
}[] = [
  { title: m.rule_group_operating, prefixes: ["operatingCashMonths"] },
  { title: m.allocation_starter_title, prefixes: ["starterReserveMonths"] },
  { title: m.allocation_debt_title, prefixes: ["highInterestAbove"] },
  { title: m.rule_group_reserve, compact: true, prefixes: ["reserveMonths."] },
  {
    title: m.rule_group_employment,
    compact: true,
    hint: m.rule_group_modifiers_hint,
    prefixes: ["employmentMonths."],
  },
  {
    title: m.rule_group_household,
    compact: true,
    hint: m.rule_group_modifiers_hint,
    prefixes: ["dependentMonths.", "incomeMonths."],
  },
  { title: m.rule_group_ppr, compact: true, hint: m.rule_group_ppr_hint, prefixes: ["ppr."] },
  {
    title: m.rule_group_investment,
    compact: true,
    hint: m.rule_group_later_hint,
    prefixes: ["targetAllocation.", "concentrationLimit"],
  },
  { title: m.rule_group_eligibility, compact: true, prefixes: ["reserveEligibility."] },
]

export const ruleSetGroups = groupNames.map(({ title, hint, prefixes, compact = false }) => ({
  title,
  hint,
  compact,
  fields: ruleSetFields.filter(({ name }) => prefixes.some((prefix) => name.startsWith(prefix))),
}))

/** A value as the form's field first shows it. */
export const valueForInput = (ruleSet: RuleSet, field: RuleSetField): string => {
  const value = ruleSetValue(ruleSet, field)
  if (field.kind === "percent") return interestRateForInput({ basisPoints: value })
  if (field.kind === "amount") return amountForInput(Money.eur(BigInt(value)))
  return `${value}`
}

/** A value as it is read. */
export const formatValue = (ruleSet: RuleSet, field: RuleSetField): string => {
  const value = ruleSetValue(ruleSet, field)
  if (field.kind === "percent") return formatInterestRate({ basisPoints: value })
  if (field.kind === "amount") return formatMoney(Money.eur(BigInt(value)))
  return `${value}`
}

/** Whether a field is small enough to be stepped through rather than typed. */
export const isStepped = ({ kind, max }: RuleSetField): boolean => kind === "count" && max <= 24

/** What a typed field keeps: digits, and for percentages and amounts two decimals. */
export const keptInput = ({ kind }: RuleSetField, text: string): string => {
  if (kind === "count") return keepDigits(text, 3)
  return keepDecimal(text, kind === "percent" ? 3 : 9)
}

/** A limit in the unit the field is typed in. */
const limit = ({ kind }: RuleSetField, value: number): string => {
  if (kind === "percent") return formatInterestRate({ basisPoints: value })
  if (kind === "amount") return formatMoney(Money.eur(BigInt(value)))
  return `${value}`
}

export const ruleSetProblemMessage = ({ problem }: RuleSetProblem, field: RuleSetField): string => {
  if (problem === "out_of_order") return m.rule_problem_out_of_order()
  if (problem === "invalid") return m.rule_problem_invalid()
  return m.rule_problem_out_of_range({
    min: limit(field, field.min),
    max: limit(field, field.max),
  })
}

export const eligibilityNote: Record<ReserveEligibilityNote, () => string> = {
  deposits: m.rule_note_deposits,
  term_deposits_if_withdrawable: m.rule_note_term_deposits,
  savings_certificates_after_3_months: m.rule_note_savings_certificates,
  treasury_certificates_after_1_year: m.rule_note_treasury_certificates,
  certificate_accounts_count_in_full: m.rule_note_certificate_accounts,
  money_market_funds_excluded: m.rule_note_money_market,
}
