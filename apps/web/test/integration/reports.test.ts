import type { OwnerId } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { archiveAccount, createAccount } from "../../src/server/accounts.ts"
import { categorise, listCategories } from "../../src/server/categories.ts"
import { addHolding } from "../../src/server/holdings.ts"
import { createOwner } from "../../src/server/owners.ts"
import { expenseReport, monthlyReport, trendReport } from "../../src/server/reports.ts"
import { addManualTransaction } from "../../src/server/transactions.ts"
import { linkTransfer } from "../../src/server/transfers.ts"
import { TestDatabase } from "./database.ts"

const openAccount = (owner: OwnerId, name: string, role = "operating_cash") =>
  createAccount(owner, { name, role, currency: "EUR" })

const add = (
  owner: OwnerId,
  accountId: string,
  date: string,
  direction: "inflow" | "outflow",
  amount: string,
) => addManualTransaction(owner, accountId, { date, amount, direction, description: direction })

const today = Temporal.PlainDate.from("2026-11-15")

/** The report with amounts as cents, to compare by value. */
const report = (owner: OwnerId) =>
  monthlyReport(owner, today).pipe(
    Effect.map((months) =>
      months.map((m) => ({
        month: m.month,
        inProgress: m.inProgress,
        unreviewed: m.unreviewed,
        revenue: m.revenue.cents,
        expenses: m.expenses.cents,
        netSavings: m.netSavings.cents,
        savingsRate: m.savingsRate?.basisPoints ?? null,
      })),
    ),
  )

layer(TestDatabase)("The monthly report", (it) => {
  it.effect("shows each month's figures newest first, marking the current one", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const account = yield* openAccount(owner, "Current")
      const categories = yield* listCategories(owner)
      const salary = categories.find((c) => c.starterKey === "salary")?.id ?? ""
      const clothing = categories.find((c) => c.starterKey === "clothing")?.id ?? ""
      const pay = yield* add(owner, account.id, "2026-10-25", "inflow", "1000.00")
      const spent = yield* add(owner, account.id, "2026-10-26", "outflow", "250.00")
      const refund = yield* add(owner, account.id, "2026-11-02", "inflow", "30.00")
      yield* categorise(owner, pay.id, salary)
      yield* categorise(owner, spent.id, clothing)
      yield* categorise(owner, refund.id, clothing)
      yield* add(owner, account.id, "2026-11-03", "outflow", "10.00")

      expect(yield* report(owner)).toEqual([
        {
          month: "2026-11",
          inProgress: true,
          unreviewed: 1,
          revenue: 0n,
          expenses: -2000n,
          netSavings: 2000n,
          savingsRate: null,
        },
        {
          month: "2026-10",
          inProgress: false,
          unreviewed: 0,
          revenue: 100_000n,
          expenses: 25_000n,
          netSavings: 75_000n,
          savingsRate: 7500,
        },
      ])
      expect(yield* report(yield* createOwner)).toEqual([])
    }),
  )

  it.effect("leaves out Transfers and Market Gains, and keeps archived Accounts", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const current = yield* openAccount(owner, "Current")
      const broker = yield* openAccount(owner, "Broker", "investment")
      const out = yield* add(owner, current.id, "2026-10-01", "outflow", "500.00")
      const into = yield* add(owner, broker.id, "2026-10-02", "inflow", "500.00")
      yield* linkTransfer(owner, out.id, into.id)
      yield* add(owner, current.id, "2026-10-03", "outflow", "20.00")
      yield* addHolding(owner, broker.id, {
        kind: "stock",
        name: "Synthetic",
        ticker: "",
        index: "",
        assetClass: "",
        units: "",
        value: "900.00",
        valuedOn: "2026-10-31",
      })
      yield* archiveAccount(owner, current.id)

      expect(yield* report(owner)).toEqual([
        // Archived, its uncategorised line is no longer waiting for review.
        expect.objectContaining({ revenue: 0n, expenses: 2000n, unreviewed: 0 }),
      ])
    }),
  )

  it.effect("counts the lines of an undecided suggestion as unreviewed", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const current = yield* openAccount(owner, "Current")
      const savings = yield* openAccount(owner, "Savings")
      const salary = (yield* listCategories(owner)).find((c) => c.starterKey === "salary")?.id ?? ""
      yield* add(owner, current.id, "2026-10-01", "outflow", "50.00")
      const into = yield* add(owner, savings.id, "2026-10-02", "inflow", "50.00")
      yield* categorise(owner, into.id, salary)

      // A suggested Transfer: `out` is uncategorised and `into` isn't, but both are waiting.
      expect(yield* report(owner)).toEqual([expect.objectContaining({ unreviewed: 2 })])
    }),
  )
})

/** The breakdown with rows named by starter Category and amounts as cents. */
const expenses = (owner: OwnerId, period: { from?: string; to?: string }) =>
  expenseReport(owner, today, period).pipe(
    Effect.map((r) => ({
      from: r.from,
      to: r.to,
      rows: r.byCategory.map((row) => [
        r.categories.find((c) => c.id === row.categoryId)?.starterKey ?? null,
        row.total.cents,
      ]),
      essential: r.essential.cents,
      nonEssential: r.nonEssential.cents,
      uncategorised: r.uncategorised.cents,
    })),
  )

layer(TestDatabase)("The Expense breakdown", (it) => {
  it.effect("covers the last twelve months unless a month or range is chosen", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const current = yield* openAccount(owner, "Current")
      const savings = yield* openAccount(owner, "Savings")
      const categories = yield* listCategories(owner)
      const groceries = categories.find((c) => c.starterKey === "groceries")?.id ?? ""
      const september = yield* add(owner, current.id, "2026-09-30", "outflow", "7.00")
      const october = yield* add(owner, current.id, "2026-10-31", "outflow", "40.00")
      yield* categorise(owner, september.id, groceries)
      yield* categorise(owner, october.id, groceries)
      yield* add(owner, current.id, "2026-11-01", "outflow", "5.00")
      const out = yield* add(owner, current.id, "2026-11-02", "outflow", "500.00")
      const into = yield* add(owner, savings.id, "2026-11-02", "inflow", "500.00")
      yield* linkTransfer(owner, out.id, into.id)

      expect(yield* expenses(owner, { from: "2026-11" })).toEqual({
        from: "2026-11",
        to: "2026-11",
        rows: [[null, 500n]],
        essential: 0n,
        nonEssential: 0n,
        uncategorised: 500n,
      })
      expect(yield* expenses(owner, {})).toMatchObject({
        from: "2025-12",
        to: "2026-11",
        essential: 4700n,
        uncategorised: 500n,
      })
      expect(yield* expenses(owner, { from: "2026-10" })).toMatchObject({
        from: "2026-10",
        to: "2026-10",
        essential: 4000n,
        uncategorised: 0n,
      })
      const range = {
        from: "2026-09",
        to: "2026-11",
        rows: [
          ["food", 4700n],
          ["groceries", 4700n],
          [null, 500n],
        ],
        essential: 4700n,
        nonEssential: 0n,
        uncategorised: 500n,
      }
      expect(yield* expenses(owner, { from: "2026-09", to: "2026-11" })).toEqual(range)
      expect(yield* expenses(owner, { from: "2026-11", to: "2026-09" })).toEqual(range)
      expect(yield* expenses(yield* createOwner, { from: "2026-09" })).toMatchObject({ rows: [] })
    }),
  )
})

/** The trend with amounts as cents, to compare by value. */
const trend = (owner: OwnerId, period: { from?: string; to?: string }) =>
  trendReport(owner, today, period).pipe(
    Effect.map((months) =>
      months.map((m) => ({
        month: m.month,
        inProgress: m.inProgress,
        revenue: m.revenue.cents,
        expenses: m.expenses.cents,
        netSavings: m.netSavings.cents,
      })),
    ),
  )

layer(TestDatabase)("The trend over time", (it) => {
  it.effect("lists every month of the period oldest first, empty ones at zero", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const account = yield* openAccount(owner, "Current")
      yield* add(owner, account.id, "2026-09-10", "inflow", "100.00")
      yield* add(owner, account.id, "2026-11-03", "outflow", "40.00")

      expect(yield* trend(owner, { from: "2026-09", to: "2026-11" })).toEqual([
        {
          month: "2026-09",
          inProgress: false,
          revenue: 10_000n,
          expenses: 0n,
          netSavings: 10_000n,
        },
        { month: "2026-10", inProgress: false, revenue: 0n, expenses: 0n, netSavings: 0n },
        { month: "2026-11", inProgress: true, revenue: 0n, expenses: 4000n, netSavings: -4000n },
      ])
    }),
  )

  it.effect("covers the twelve months ending now unless another period is chosen", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner

      const months = yield* trend(owner, {})

      expect(months).toHaveLength(12)
      expect([months[0]?.month, months.at(-1)?.month]).toEqual(["2025-12", "2026-11"])
      const breakdown = yield* expenseReport(owner, today, {})
      expect([breakdown.from, breakdown.to]).toEqual(["2025-12", "2026-11"])
    }),
  )

  it.effect("ends twelve months at `to` on its own, and keeps the newest of a huge period", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner

      const ending = yield* trend(owner, { to: "2020-03" })
      expect([ending[0]?.month, ending.at(-1)?.month]).toEqual(["2019-04", "2020-03"])

      const huge = yield* trend(owner, { from: "0000-01", to: "9999-12" })
      expect(huge).toHaveLength(120)
      expect([huge[0]?.month, huge.at(-1)?.month]).toEqual(["9990-01", "9999-12"])
    }),
  )

  it.effect("breaks each month's Revenue and Expenses down by Category", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const account = yield* openAccount(owner, "Current")
      yield* add(owner, account.id, "2026-10-10", "inflow", "100.00")
      yield* add(owner, account.id, "2026-11-03", "outflow", "40.00")

      const months = yield* trendReport(owner, today, { from: "2026-10", to: "2026-11" })

      expect(
        months.map((m) => ({
          revenue: m.revenueByCategory.map(({ categoryId, total }) => [categoryId, total.cents]),
          expenses: m.expensesByCategory.map(({ categoryId, total }) => [categoryId, total.cents]),
        })),
      ).toEqual([
        { revenue: [[null, 10_000n]], expenses: [] },
        { revenue: [], expenses: [[null, 4000n]] },
      ])
    }),
  )
})
