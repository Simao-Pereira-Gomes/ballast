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
    const category = categoryId === null ? undefined : byId.get(categoryId)
    if (categoryId !== null && category === undefined) {
      throw new Error(`monthlyTotals: unknown Category ${categoryId}`)
    }
    if (directionOf(transaction) === "inflow" && !isRefund(transaction, category)) {
      month.revenue = Money.add(month.revenue, amount)
    } else {
      const total = month.expenses.get(categoryId) ?? Money.eur(0n)
      month.expenses.set(categoryId, Money.subtract(total, amount))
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
