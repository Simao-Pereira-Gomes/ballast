import {
  Money,
  expenseBreakdown,
  monthlyTotals,
  revenueByCategory,
  withoutTransfers,
} from "@ballast/core"
import type { OwnerId } from "@ballast/core"
import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { listCategories } from "./categories.ts"
import { CurrentOwner } from "./owners.ts"
import { listReviewLines } from "./review.ts"
import { columns, decodeRows } from "./transactions.ts"
import { listTransfers } from "./transfers.ts"

/** Every Transaction of the Owner's, archived Accounts included: history still counts. */
const listAllTransactions = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    return yield* decodeRows(
      yield* sql`
        SELECT ${sql.literal(columns)}
        FROM transaction
        WHERE owner_id = ${ownerId}
        ORDER BY transaction.date, created_at, id
      `,
    )
  })

const monthOf = (transaction: { readonly date: Temporal.PlainDate }) =>
  transaction.date.toString().slice(0, 7)

/** The Owner's Transactions as reports count them: Transfers are neither Revenue nor Expense. */
const listReportedTransactions = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    return withoutTransfers(yield* listAllTransactions(ownerId), yield* listTransfers(ownerId))
  })

/**
 * Revenue, Expenses, Net Savings and savings rate for each month with
 * Transactions, newest first. The month `today` falls in is in progress. A
 * month's unreviewed lines are those waiting in the Review Queue, so its figures
 * may still change.
 */
export const monthlyReport = (ownerId: OwnerId, today: Temporal.PlainDate) =>
  Effect.gen(function* () {
    const transactions = yield* listReportedTransactions(ownerId)
    const unreviewed = Map.groupBy(yield* listReviewLines(ownerId), monthOf)
    const current = today.toString().slice(0, 7)

    return monthlyTotals(transactions, yield* listCategories(ownerId))
      .toReversed()
      .map(({ month, revenue, expenses, netSavings, savingsRate }) => {
        const key = month.toString()
        return {
          month: key,
          inProgress: key === current,
          unreviewed: unreviewed.get(key)?.length ?? 0,
          revenue,
          expenses,
          netSavings,
          savingsRate,
        }
      })
  })

/** The months, as `YYYY-MM`, the Owner asked to see; either may be left out. */
export interface Period {
  readonly from?: string | undefined
  readonly to?: string | undefined
}

/** How many months the charts and the breakdown cover when the Owner has not chosen. */
const defaultMonths = 12

/** The most months the charts draw; a longer period keeps its newest. */
const chartMonths = 120

/**
 * The first and last month to report: the twelve ending in the month `today`
 * falls in unless others are chosen. `to` defaults to `from`, `to` on its own
 * ends twelve months, and a range given backwards is turned around.
 */
const resolvePeriod = (today: Temporal.PlainDate, period: Period) => {
  const current = today.toPlainYearMonth()
  const end = period.to ?? period.from ?? current.toString()
  const start =
    period.from ??
    Temporal.PlainYearMonth.from(end)
      .subtract({ months: defaultMonths - 1 })
      .toString()
  const [from, to] = start <= end ? [start, end] : [end, start]
  return { currentMonth: current.toString(), from, to }
}

/** Expenses by Category and by Essential over a month or a range of months. */
export const expenseReport = (ownerId: OwnerId, today: Temporal.PlainDate, period: Period) =>
  Effect.gen(function* () {
    const { currentMonth, from, to } = resolvePeriod(today, period)
    const inPeriod = (yield* listReportedTransactions(ownerId)).filter(
      (t) => monthOf(t) >= from && monthOf(t) <= to,
    )
    const categories = yield* listCategories(ownerId)

    return { currentMonth, from, to, categories, ...expenseBreakdown(inPeriod, categories) }
  })

/** Every month from `from` to `to`, both included, up to the newest `chartMonths`. */
const monthsBetween = (from: string, to: string): readonly string[] => {
  const last = Temporal.PlainYearMonth.from(to)
  const span = Temporal.PlainYearMonth.from(from).until(last, { largestUnit: "months" }).months
  const count = Math.min(span + 1, chartMonths)
  return Array.from({ length: count }, (_, index) =>
    last.subtract({ months: count - 1 - index }).toString(),
  )
}

/**
 * Revenue, Expenses and Net Savings for every month of the period, oldest first:
 * a month with no Transactions is there at zero, so the charts keep their time axis.
 * Each month also carries both by Category.
 */
export const trendReport = (ownerId: OwnerId, today: Temporal.PlainDate, period: Period) =>
  Effect.gen(function* () {
    const { currentMonth, from, to } = resolvePeriod(today, period)
    const transactions = yield* listReportedTransactions(ownerId)
    const categories = yield* listCategories(ownerId)
    const totals = new Map(
      monthlyTotals(transactions, categories).map((total) => [total.month.toString(), total]),
    )
    const byMonth = Map.groupBy(transactions, monthOf)
    const none = Money.eur(0n)

    return monthsBetween(from, to).map((month) => {
      const { revenue = none, expenses = none, netSavings = none } = totals.get(month) ?? {}
      const inMonth = byMonth.get(month) ?? []
      return {
        month,
        inProgress: month === currentMonth,
        revenue,
        expenses,
        netSavings,
        revenueByCategory: revenueByCategory(inMonth, categories),
        expensesByCategory: expenseBreakdown(inMonth, categories).byCategory,
      }
    })
  })

/** The zone whose calendar says which month is in progress; the server itself may run in UTC. */
const timeZone = "Europe/Lisbon"

export const reportsOfCurrentOwner = (period: Period) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    const today = Temporal.Now.plainDateISO(timeZone)
    return {
      months: yield* monthlyReport(owner.id, today),
      expenses: yield* expenseReport(owner.id, today, period),
      trend: yield* trendReport(owner.id, today, period),
    }
  })
