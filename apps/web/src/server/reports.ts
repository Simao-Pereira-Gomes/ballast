import { expenseBreakdown, monthlyTotals, withoutTransfers } from "@ballast/core"
import type { OwnerId } from "@ballast/core"
import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { listCategories } from "./categories.ts"
import { CurrentOwner } from "./owners.ts"
import { listReviewItems } from "./review.ts"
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
 * month's unreviewed lines are those with no Category or in a suggestion the
 * Owner hasn't decided, so its figures may still change.
 */
export const monthlyReport = (ownerId: OwnerId, today: Temporal.PlainDate) =>
  Effect.gen(function* () {
    const transactions = yield* listReportedTransactions(ownerId)
    const suggested = new Set(
      (yield* listReviewItems(ownerId)).flatMap((item) => {
        if (item.kind === "match") return [item.manual.id, item.imported.id]
        if (item.kind === "transfer") return [item.outflow.id, item.inflow.id]
        return []
      }),
    )
    const unreviewed = Map.groupBy(
      transactions.filter((t) => t.categoryId === null || suggested.has(t.id)),
      monthOf,
    )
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

/**
 * Expenses by Category and by Essential over a month or a range of months. The
 * month `today` falls in unless another is chosen; `to` defaults to `from`, and
 * a range given backwards is turned around.
 */
export const expenseReport = (ownerId: OwnerId, today: Temporal.PlainDate, period: Period) =>
  Effect.gen(function* () {
    const currentMonth = today.toString().slice(0, 7)
    const start = period.from ?? currentMonth
    const end = period.to ?? start
    const [from, to] = start <= end ? [start, end] : [end, start]
    const inPeriod = (yield* listReportedTransactions(ownerId)).filter(
      (t) => monthOf(t) >= from && monthOf(t) <= to,
    )
    const categories = yield* listCategories(ownerId)

    return { currentMonth, from, to, categories, ...expenseBreakdown(inPeriod, categories) }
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
    }
  })
