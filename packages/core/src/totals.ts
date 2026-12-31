import { resolveEssential } from "./category.ts"
import type { Category, CategoryId } from "./category.ts"
import * as Money from "./money.ts"
import * as Share from "./share.ts"
import { directionOf } from "./transaction.ts"
import type { Transaction } from "./transaction.ts"

/** Whether a Transaction is a Refund: money in, categorised into an Expense Category. */
export const isRefund = (
  transaction: Pick<Transaction, "amount">,
  category: Pick<Category, "kind"> | undefined,
): boolean => category?.kind === "expense" && directionOf(transaction) === "inflow"

/** Whether a Transaction counts towards Expenses: money out, or a Refund taking away from them. */
const isExpense = (
  transaction: Pick<Transaction, "amount">,
  category: Pick<Category, "kind"> | undefined,
): boolean => directionOf(transaction) === "outflow" || isRefund(transaction, category)

/** The Category a Transaction is in; `undefined` for an uncategorised one. */
const categoryOf = (
  { categoryId }: Pick<Transaction, "categoryId">,
  byId: ReadonlyMap<CategoryId, Category>,
): Category | undefined => {
  if (categoryId === null) return undefined
  const category = byId.get(categoryId)
  if (category === undefined) throw new Error(`totals: unknown Category ${categoryId}`)
  return category
}

export interface CategoryTotal {
  /** `null` for the uncategorised Transactions. */
  readonly categoryId: CategoryId | null
  readonly total: Money.Money
}

export interface MonthTotals {
  readonly month: Temporal.PlainYearMonth
  readonly revenue: Money.Money
  /** Net of Refunds, so negative when a month's Refunds outweigh its spending. */
  readonly expenses: Money.Money
  /** The Expenses of the Transactions directly in each Category; subcategories are not added up. */
  readonly expensesByCategory: readonly CategoryTotal[]
  /** Revenue minus Expenses. */
  readonly netSavings: Money.Money
  /** Net Savings as a share of Revenue; `null` when there is no Revenue. */
  readonly savingsRate: Share.Share | null
}

/** One month's running totals. */
interface Tally {
  revenue: Money.Money
  readonly expenses: Map<CategoryId | null, Money.Money>
}

/**
 * A row for each Category with an amount in it or below it, its total including
 * its subcategories', in the order the Categories are given; then the
 * uncategorised row, if any.
 */
const rollUp = (
  amounts: Iterable<readonly [Category | undefined, Money.Money]>,
  categories: readonly Category[],
  byId: ReadonlyMap<CategoryId, Category>,
): readonly CategoryTotal[] => {
  const rows = new Map<CategoryId | null, Money.Money>()
  const addTo = (categoryId: CategoryId | null, amount: Money.Money) =>
    rows.set(categoryId, Money.add(rows.get(categoryId) ?? Money.eur(0n), amount))

  for (const [category, amount] of amounts) {
    if (category === undefined) addTo(null, amount)
    for (
      let current = category;
      current !== undefined;
      current = current.parentId === null ? undefined : byId.get(current.parentId)
    ) {
      addTo(current.id, amount)
    }
  }

  return [...categories.map((category) => category.id), null].flatMap((categoryId) => {
    const total = rows.get(categoryId)
    return total === undefined ? [] : [{ categoryId, total }]
  })
}

/** The Revenue of these Transactions by Category, rolled up as Expenses are. */
export const revenueByCategory = (
  transactions: readonly Transaction[],
  categories: readonly Category[],
): readonly CategoryTotal[] => {
  const byId = new Map(categories.map((category) => [category.id, category]))
  return rollUp(
    transactions.flatMap((transaction) => {
      const category = categoryOf(transaction, byId)
      return isExpense(transaction, category) ? [] : [[category, transaction.amount] as const]
    }),
    categories,
    byId,
  )
}

const sum = (amounts: Iterable<Money.Money>): Money.Money =>
  [...amounts].reduce(Money.add, Money.eur(0n))

/**
 * Revenue and Expenses for each month that has Transactions, oldest first.
 * A Refund counts as a negative Expense in the month it arrives. Transfers
 * are neither, so the caller leaves their Transactions out.
 */
export const monthlyTotals = (
  transactions: readonly Transaction[],
  categories: readonly Category[],
): readonly MonthTotals[] => {
  const byId = new Map(categories.map((category) => [category.id, category]))
  const months = new Map<string, Tally>()
  for (const transaction of transactions) {
    const key = transaction.date.toString().slice(0, 7)
    const month = months.get(key) ?? {
      revenue: Money.eur(0n),
      expenses: new Map<CategoryId | null, Money.Money>(),
    }
    months.set(key, month)

    const { categoryId, amount } = transaction
    if (isExpense(transaction, categoryOf(transaction, byId))) {
      const total = month.expenses.get(categoryId) ?? Money.eur(0n)
      month.expenses.set(categoryId, Money.subtract(total, amount))
    } else {
      month.revenue = Money.add(month.revenue, amount)
    }
  }

  return [...months]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([key, { revenue, expenses }]) => {
      const spent = sum(expenses.values())
      const netSavings = Money.subtract(revenue, spent)
      return {
        month: Temporal.PlainYearMonth.from(key),
        revenue,
        expenses: spent,
        expensesByCategory: [...expenses].map(([categoryId, total]) => ({ categoryId, total })),
        netSavings,
        savingsRate: revenue.cents === 0n ? null : Share.of(netSavings.cents, revenue.cents),
      }
    })
}

export interface ExpenseBreakdown {
  /** Net of Refunds. */
  readonly total: Money.Money
  /**
   * A row for each Category with Expenses in it or below it, its total including
   * its subcategories', in the order the Categories are given; then the
   * uncategorised row, if any.
   */
  readonly byCategory: readonly CategoryTotal[]
  readonly essential: Money.Money
  readonly nonEssential: Money.Money
  /** The Expenses with no Category and no override to say whether they are Essential. */
  readonly uncategorised: Money.Money
}

/**
 * The Expenses of these Transactions, by Category and by Essential. The caller
 * picks the period and leaves out Transfers.
 */
export const expenseBreakdown = (
  transactions: readonly Transaction[],
  categories: readonly Category[],
): ExpenseBreakdown => {
  const byId = new Map(categories.map((category) => [category.id, category]))
  const expenseAmounts: (readonly [Category | undefined, Money.Money])[] = []
  let total = Money.eur(0n)
  let essential = Money.eur(0n)
  let nonEssential = Money.eur(0n)
  let uncategorised = Money.eur(0n)
  for (const transaction of transactions) {
    const category = categoryOf(transaction, byId)
    if (!isExpense(transaction, category)) continue
    const spent = Money.subtract(Money.eur(0n), transaction.amount)
    total = Money.add(total, spent)

    const flag = resolveEssential(transaction, category ?? null).essential
    if (flag === true) essential = Money.add(essential, spent)
    else if (flag === false) nonEssential = Money.add(nonEssential, spent)
    else uncategorised = Money.add(uncategorised, spent)

    expenseAmounts.push([category, spent])
  }

  return {
    total,
    byCategory: rollUp(expenseAmounts, categories, byId),
    essential,
    nonEssential,
    uncategorised,
  }
}
