/**
 * Advice computed from the Rule Set, the Financial Profile and the Owner's
 * history. Results are structured: the interface words the explanation.
 */
import type { AccountId } from "./account.ts"
import { resolveEssential } from "./category.ts"
import type { Category } from "./category.ts"
import { firstCompleteMonth, hasEnoughHistory } from "./financial-profile.ts"
import type { EmploymentType, FinancialProfile } from "./financial-profile.ts"
import * as Money from "./money.ts"
import type { RuleSet } from "./rule-set.ts"
import type { Transaction } from "./transaction.ts"
import { withoutTransfers } from "./transfer.ts"
import type { TransferPair } from "./transfer.ts"

/**
 * The monthly Essential Expense figure the Reserve Target is built on: the
 * Owner's estimate while history is short, else the average of up to the last
 * twelve complete months, split by where it comes from. It takes the trailing
 * months only until there is a Forecast to compare them with.
 */
export type EssentialBaseline =
  | { readonly source: "estimate"; readonly amount: Money.Money }
  | {
      readonly source: "history"
      /** The sum of the three parts, never below zero. */
      readonly amount: Money.Money
      readonly months: number
      readonly from: Temporal.PlainYearMonth
      readonly to: Temporal.PlainYearMonth
      /** Monthly Expenses marked Essential, net of Refunds. */
      readonly essential: Money.Money
      /** Monthly spending with no Category, counted until it is reviewed. */
      readonly uncategorised: Money.Money
      /** Monthly payments into Liabilities repaid in instalments. */
      readonly instalments: Money.Money
    }

const mostMonths = 12

const zero = Money.eur(0n)

const total = (amounts: readonly Money.Money[]) => amounts.reduce(Money.add, zero)

/** An amount split over `months`, rounded half away from zero to the cent. */
const monthly = ({ cents }: Money.Money, months: number): Money.Money => {
  const size = cents < 0n ? -cents : cents
  const rounded = (size * 2n + BigInt(months)) / (BigInt(months) * 2n)
  return Money.eur(cents < 0n ? -rounded : rounded)
}

const earliestOf = (transactions: readonly Transaction[]): Temporal.PlainDate | null =>
  transactions.reduce<Temporal.PlainDate | null>(
    (earliest, { date }) =>
      earliest === null || Temporal.PlainDate.compare(date, earliest) < 0 ? date : earliest,
    null,
  )

/** The first and last of the complete months averaged over, given enough history. */
const monthsAveraged = (earliest: Temporal.PlainDate, today: Temporal.PlainDate) => {
  const to = today.toPlainYearMonth().subtract({ months: 1 })
  const firstComplete = firstCompleteMonth(earliest)
  const oldest = to.subtract({ months: mostMonths - 1 })
  const from = Temporal.PlainYearMonth.compare(firstComplete, oldest) < 0 ? oldest : firstComplete
  return { from, to, months: from.until(to, { largestUnit: "months" }).months + 1 }
}

/**
 * The Essential Baseline from every Transaction of the Owner's and the
 * Transfers among them; `null` when history is short and there is no estimate.
 */
export const essentialBaseline = ({
  transactions,
  transfers,
  categories,
  instalmentAccounts,
  estimate,
  today,
}: {
  readonly transactions: readonly Transaction[]
  readonly transfers: readonly TransferPair[]
  readonly categories: readonly Category[]
  /** The Liability Accounts repaid in instalments. */
  readonly instalmentAccounts: ReadonlySet<AccountId>
  readonly estimate: Money.Money | null
  readonly today: Temporal.PlainDate
}): EssentialBaseline | null => {
  const earliest = earliestOf(transactions)
  if (earliest === null || !hasEnoughHistory(earliest, today)) {
    return estimate === null ? null : { source: "estimate", amount: estimate }
  }

  const { from, to, months } = monthsAveraged(earliest, today)
  const inPeriod = ({ date }: Transaction) => {
    const month = date.toPlainYearMonth()
    return (
      Temporal.PlainYearMonth.compare(month, from) >= 0 &&
      Temporal.PlainYearMonth.compare(month, to) <= 0
    )
  }

  const byId = new Map(categories.map((category) => [category.id, category]))
  const essential: Money.Money[] = []
  const uncategorised: Money.Money[] = []
  // Lines on a loan itself (interest, fees) are left out: its instalments pay them.
  const expenses = withoutTransfers(transactions, transfers).filter(
    (t) => inPeriod(t) && !instalmentAccounts.has(t.accountId),
  )
  for (const transaction of expenses) {
    const category =
      transaction.categoryId === null ? null : (byId.get(transaction.categoryId) ?? null)
    const flag = resolveEssential(transaction, category).essential
    const spent = Money.negate(transaction.amount)
    if (flag === true) essential.push(spent)
    else if (flag === null && category === null && spent.cents > 0n) uncategorised.push(spent)
  }

  const payments = new Set(transfers.map((transfer) => transfer.inflowId))
  const instalments = transactions
    .filter((t) => payments.has(t.id) && instalmentAccounts.has(t.accountId) && inPeriod(t))
    .map((t) => t.amount)

  const parts = {
    essential: monthly(total(essential), months),
    uncategorised: monthly(total(uncategorised), months),
    instalments: monthly(total(instalments), months),
  }
  const sum = total(Object.values(parts))
  return {
    source: "history",
    amount: sum.cents < 0n ? zero : sum,
    months,
    from,
    to,
    ...parts,
  }
}

/** The Reserve Target and every step that led to it. */
export interface ReserveTarget {
  readonly baseMonths: number
  readonly employment: { readonly employmentType: EmploymentType; readonly months: number }
  readonly dependents: {
    readonly count: number
    readonly months: number
    /** Whether more dependents would have added nothing. */
    readonly atMost: boolean
  }
  readonly incomes: { readonly count: number; readonly months: number }
  readonly adjustmentMonths: number
  /** The months after the Rule Set's limits. */
  readonly months: number
  readonly limit: "minimum" | "maximum" | null
  readonly baseline: EssentialBaseline
  readonly amount: Money.Money
  /** Whether it rests on the Owner's estimate rather than history. */
  readonly provisional: boolean
}

export const reserveTarget = (
  ruleSet: RuleSet,
  profile: FinancialProfile,
  baseline: EssentialBaseline,
): ReserveTarget => {
  const { reserveMonths, dependentMonths, incomeMonths } = ruleSet
  const employment = {
    employmentType: profile.employmentType,
    months: ruleSet.employmentMonths[profile.employmentType],
  }
  const uncapped = profile.dependents * dependentMonths.each
  const dependents = {
    count: profile.dependents,
    months: Math.min(uncapped, dependentMonths.max),
    atMost: uncapped > dependentMonths.max,
  }
  const count = profile.householdIncomes
  const incomes = {
    count,
    months: count === 0 ? incomeMonths.none : count === 1 ? incomeMonths.one : incomeMonths.several,
  }
  const sum =
    reserveMonths.base +
    employment.months +
    dependents.months +
    incomes.months +
    profile.adjustmentMonths
  const months = Math.min(Math.max(sum, reserveMonths.min), reserveMonths.max)

  return {
    baseMonths: reserveMonths.base,
    employment,
    dependents,
    incomes,
    adjustmentMonths: profile.adjustmentMonths,
    months,
    limit: months > sum ? "minimum" : months < sum ? "maximum" : null,
    baseline,
    amount: Money.eur(baseline.amount.cents * BigInt(months)),
    provisional: baseline.source === "estimate",
  }
}
