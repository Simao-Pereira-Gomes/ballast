/**
 * Advice computed from the Rule Set, the Financial Profile and the Owner's
 * history. Results are structured: the interface words the explanation.
 */
import type { AccountId, AccountRole, AccountSummary } from "./account.ts"
import { resolveEssential } from "./category.ts"
import type { Category } from "./category.ts"
import { firstCompleteMonth, hasEnoughHistory } from "./financial-profile.ts"
import type { EmploymentType, FinancialProfile } from "./financial-profile.ts"
import type { InterestRate } from "./interest-rate.ts"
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

/** What both baselines are worked out from. */
export interface History {
  readonly transactions: readonly Transaction[]
  readonly transfers: readonly TransferPair[]
  readonly categories: readonly Category[]
  /** The Liability Accounts repaid in instalments. */
  readonly instalmentAccounts: ReadonlySet<AccountId>
  readonly today: Temporal.PlainDate
}

/**
 * What left the Owner's hands over the complete months of history, line by
 * line and split by where it comes from; `null` while history is short.
 */
const expenseSumsOf = ({
  transactions,
  transfers,
  categories,
  instalmentAccounts,
  today,
}: History) => {
  const earliest = earliestOf(transactions)
  if (earliest === null || !hasEnoughHistory(earliest, today)) return null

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
  const nonEssential: Money.Money[] = []
  // Lines on a loan itself (interest, fees) are left out: its instalments pay them.
  const own = withoutTransfers(transactions, transfers).filter(
    (t) => inPeriod(t) && !instalmentAccounts.has(t.accountId),
  )
  for (const transaction of own) {
    const category =
      transaction.categoryId === null ? null : (byId.get(transaction.categoryId) ?? null)
    const spent = Money.negate(transaction.amount)
    // Money in is an Expense only as a Refund, into an Expense Category.
    const isExpense = category === null ? spent.cents > 0n : category.kind === "expense"
    if (!isExpense) continue
    const flag = resolveEssential(transaction, category).essential
    if (flag === true) essential.push(spent)
    else if (flag === null && category === null) uncategorised.push(spent)
    else nonEssential.push(spent)
  }

  const payments = new Set(transfers.map((transfer) => transfer.inflowId))
  const instalments = transactions
    .filter((t) => payments.has(t.id) && instalmentAccounts.has(t.accountId) && inPeriod(t))
    .map((t) => t.amount)

  return {
    months,
    from,
    to,
    essential: total(essential),
    uncategorised: total(uncategorised),
    nonEssential: total(nonEssential),
    instalments: total(instalments),
  }
}

const notBelowZero = (amount: Money.Money) => (amount.cents < 0n ? zero : amount)

/**
 * The Essential Baseline from every Transaction of the Owner's and the
 * Transfers among them; `null` when history is short and there is no estimate.
 */
export const essentialBaseline = ({
  estimate,
  ...history
}: History & { readonly estimate: Money.Money | null }): EssentialBaseline | null => {
  const sums = expenseSumsOf(history)
  if (sums === null) {
    return estimate === null ? null : { source: "estimate", amount: estimate }
  }

  const { from, to, months } = sums
  const parts = {
    essential: monthly(sums.essential, months),
    uncategorised: monthly(sums.uncategorised, months),
    instalments: monthly(sums.instalments, months),
  }
  return {
    source: "history",
    amount: notBelowZero(total(Object.values(parts))),
    months,
    from,
    to,
    ...parts,
  }
}

/** A month of all Expenses, what Operating Cash is sized on. */
export type TotalBaseline =
  | { readonly source: "estimate"; readonly amount: Money.Money }
  | {
      readonly source: "history"
      readonly amount: Money.Money
      readonly months: number
      readonly from: Temporal.PlainYearMonth
      readonly to: Temporal.PlainYearMonth
    }

/** Every Expense and loan instalment, averaged over the same months. */
export const totalBaseline = ({
  estimate,
  ...history
}: History & { readonly estimate: Money.Money | null }): TotalBaseline | null => {
  const sums = expenseSumsOf(history)
  if (sums === null) {
    return estimate === null ? null : { source: "estimate", amount: estimate }
  }

  const { essential, uncategorised, nonEssential, instalments, months, from, to } = sums
  const sum = total([essential, uncategorised, nonEssential, instalments])
  return { source: "history", amount: notBelowZero(monthly(sum, months)), months, from, to }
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

/** How much Operating Cash should hold, and why. */
export interface OperatingCashTarget {
  readonly months: number
  readonly baseline: TotalBaseline
  readonly amount: Money.Money
  readonly provisional: boolean
}

export const operatingCashTarget = (
  ruleSet: RuleSet,
  baseline: TotalBaseline,
): OperatingCashTarget => ({
  months: ruleSet.operatingCashMonths,
  baseline,
  amount: Money.eur(baseline.amount.cents * BigInt(ruleSet.operatingCashMonths)),
  provisional: baseline.source === "estimate",
})

/** One step of the Allocation Waterfall that money fills up to a target. */
export interface AllocationStep<Target> {
  readonly target: Target
  readonly current: Money.Money
  /** How much is missing; zero once the target is met. */
  readonly gap: Money.Money
  /** The Accounts whose balances make up `current`. */
  readonly accounts: readonly AccountSummary[]
}

/** The first slice of the Reserve, filled before any debt is paid down. */
export interface StarterReserve {
  /** Months of the Essential Baseline it holds. */
  readonly months: number
  readonly target: Money.Money
  readonly current: Money.Money
  readonly gap: Money.Money
  /** Whether the target rests on the Owner's estimate. */
  readonly provisional: boolean
}

export interface HighInterestDebt {
  /** A rate strictly above this is what counts. */
  readonly threshold: InterestRate
  /** Owed on Liabilities rated above the Rule Set's threshold. */
  readonly owed: Money.Money
  /** How much of it the Reserve can pay now, without touching the Starter Reserve. */
  readonly payable: Money.Money
  /** What would still be owed after that. */
  readonly remaining: Money.Money
  /** The Liabilities that make up `owed`, the dearest first. */
  readonly accounts: readonly AccountSummary[]
  /** Liabilities owing money with no rate recorded, so not known to be High-Interest Debt. */
  readonly unrated: readonly AccountSummary[]
}

/** Where the Owner's money stands against the Allocation Waterfall right now. */
export interface AllocationStatus {
  readonly operatingCash: AllocationStep<OperatingCashTarget>
  readonly starterReserve: StarterReserve
  readonly highInterestDebt: HighInterestDebt
  /** `current` is what stays in the Reserve once the payable debt is paid. */
  readonly reserve: AllocationStep<ReserveTarget> & {
    /** The part of the Reserve's money that goes to High-Interest Debt first. */
    readonly usedOnDebt: Money.Money
    /** The part of `current` that is Operating Cash above its target. */
    readonly aboveOperatingCash: Money.Money
  }
  /** What is left over once both are met: the amount to move into Investment. */
  readonly surplus: Money.Money
}

const gapTo = (target: Money.Money, current: Money.Money) =>
  notBelowZero(Money.subtract(target, current))

const smaller = (a: Money.Money, b: Money.Money) => (a.cents < b.cents ? a : b)

/** What a Liability owes: its balance with the sign flipped. */
const owedOn = (account: AccountSummary) => Money.negate(account.balance)

/** `accounts` are the Owner's active ones; archived ones are left to the caller. */
export const allocationStatus = ({
  ruleSet,
  accounts,
  operatingCash,
  reserve,
}: {
  readonly ruleSet: RuleSet
  readonly accounts: readonly AccountSummary[]
  readonly operatingCash: OperatingCashTarget
  readonly reserve: ReserveTarget
}): AllocationStatus => {
  const withRole = (role: AccountRole) => accounts.filter((account) => account.role === role)
  const operatingAccounts = withRole("operating_cash")
  const reserveAccounts = withRole("reserve")
  const balanceOf = (held: readonly AccountSummary[]) =>
    total(held.map((account) => account.balance))

  const operatingCurrent = balanceOf(operatingAccounts)
  const aboveOperatingCash = notBelowZero(Money.subtract(operatingCurrent, operatingCash.amount))
  const operatingGap = gapTo(operatingCash.amount, operatingCurrent)
  const saved = Money.add(balanceOf(reserveAccounts), aboveOperatingCash)

  const starterTarget = smaller(
    Money.eur(reserve.baseline.amount.cents * BigInt(ruleSet.starterReserveMonths)),
    reserve.amount,
  )
  const starterCurrent = smaller(notBelowZero(saved), starterTarget)

  // A card cleared every month is not debt to pay down, whatever its rate.
  const debts = withRole("liability").filter(
    (account) => !account.paidInFull && owedOn(account).cents > 0n,
  )
  const dear = debts
    .flatMap((account) => {
      const rate = account.interestRate?.basisPoints
      return rate !== undefined && rate > ruleSet.highInterestAbove.basisPoints
        ? [{ account, rate }]
        : []
    })
    .toSorted((a, b) => b.rate - a.rate)
    .map(({ account }) => account)
  const owed = total(dear.map(owedOn))
  const payable = smaller(notBelowZero(Money.subtract(saved, starterTarget)), owed)
  const reserveCurrent = Money.subtract(saved, payable)

  return {
    operatingCash: {
      target: operatingCash,
      current: operatingCurrent,
      gap: operatingGap,
      accounts: operatingAccounts,
    },
    starterReserve: {
      months: ruleSet.starterReserveMonths,
      target: starterTarget,
      current: starterCurrent,
      gap: gapTo(starterTarget, starterCurrent),
      provisional: reserve.provisional,
    },
    highInterestDebt: {
      threshold: ruleSet.highInterestAbove,
      owed,
      payable,
      remaining: Money.subtract(owed, payable),
      accounts: dear,
      unrated: debts.filter((account) => account.interestRate === null),
    },
    reserve: {
      usedOnDebt: payable,
      target: reserve,
      current: reserveCurrent,
      gap: gapTo(reserve.amount, reserveCurrent),
      accounts: reserveAccounts,
      aboveOperatingCash,
    },
    surplus: notBelowZero(
      Money.subtract(Money.subtract(reserveCurrent, reserve.amount), operatingGap),
    ),
  }
}
