import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
  AccountId,
  CategoryId,
  Money,
  OwnerId,
  TransactionId,
  monthlyTotals,
  revenueByCategory,
  withoutTransfers,
} from "../src/index.ts"
import type { Category, CategoryKind, Transaction } from "../src/index.ts"

const owner = Schema.decodeSync(OwnerId)("00000000-0000-4000-8000-000000000001")
const checking = Schema.decodeSync(AccountId)("00000000-0000-4000-8000-0000000000a1")

const category = (n: number, kind: CategoryKind): Category => ({
  id: Schema.decodeSync(CategoryId)(`00000000-0000-4000-8000-0000000000c${n}`),
  ownerId: owner,
  parentId: null,
  kind,
  starterKey: null,
  name: `Category ${n}`,
  essential: kind === "expense" ? false : null,
})

const clothing = category(1, "expense")
const salary = category(2, "revenue")
const categories = [clothing, salary]

const transaction = (
  n: number,
  date: string,
  cents: bigint,
  into: Category | null,
): Transaction => ({
  id: Schema.decodeSync(TransactionId)(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`),
  ownerId: owner,
  accountId: checking,
  date: Temporal.PlainDate.from(date),
  amount: Money.eur(cents),
  description: "synthetic",
  source: "manual",
  importId: null,
  notes: null,
  categoryId: into?.id ?? null,
  essentialOverride: null,
  categoryReason: into === null ? { source: "none" } : { source: "manual" },
})

/** The totals with months as ISO text and amounts as cents, to compare by value. */
const totalsOf = (transactions: readonly Transaction[]) =>
  monthlyTotals(transactions, categories).map((totals) => ({
    month: totals.month.toString(),
    revenue: totals.revenue.cents,
    expenses: totals.expenses.cents,
    byCategory: totals.expensesByCategory.map(({ categoryId, total }) => [categoryId, total.cents]),
  }))

describe("Refunds in monthly totals", () => {
  it("takes a Refund off its Category's Expenses and keeps it out of Revenue", () => {
    expect(
      totalsOf([
        transaction(1, "2026-03-02", -8000n, clothing),
        transaction(2, "2026-03-20", 3000n, clothing),
        transaction(3, "2026-03-25", 100_000n, salary),
      ]),
    ).toEqual([
      { month: "2026-03", revenue: 100_000n, expenses: 5000n, byCategory: [[clothing.id, 5000n]] },
    ])
  })

  it("reduces Expenses in the month the Refund arrives, not the month of the Expense", () => {
    expect(
      totalsOf([
        transaction(2, "2026-04-03", 3000n, clothing),
        transaction(1, "2026-03-28", -8000n, clothing),
      ]),
    ).toEqual([
      { month: "2026-03", revenue: 0n, expenses: 8000n, byCategory: [[clothing.id, 8000n]] },
      { month: "2026-04", revenue: 0n, expenses: -3000n, byCategory: [[clothing.id, -3000n]] },
    ])
  })
})

describe("uncategorised Transactions in monthly totals", () => {
  it("counts money in as Revenue and money out as uncategorised Expense", () => {
    expect(
      totalsOf([
        transaction(1, "2026-03-02", -1500n, null),
        transaction(2, "2026-03-03", 700n, null),
      ]),
    ).toEqual([{ month: "2026-03", revenue: 700n, expenses: 1500n, byCategory: [[null, 1500n]] }])
  })
})

describe("Net Savings and the savings rate", () => {
  const savingsOf = (transactions: readonly Transaction[]) =>
    monthlyTotals(transactions, categories).map((totals) => ({
      netSavings: totals.netSavings.cents,
      savingsRate: totals.savingsRate?.basisPoints ?? null,
    }))

  it("is Revenue minus Expenses, and its share of Revenue", () => {
    expect(
      savingsOf([
        transaction(1, "2026-03-25", 300_000n, salary),
        transaction(2, "2026-03-26", -200_000n, clothing),
      ]),
    ).toEqual([{ netSavings: 100_000n, savingsRate: 3333 }])
  })

  it("is negative when a month spends more than it earns", () => {
    expect(
      savingsOf([
        transaction(1, "2026-03-25", 1000n, salary),
        transaction(2, "2026-03-26", -2500n, clothing),
      ]),
    ).toEqual([{ netSavings: -1500n, savingsRate: -15_000 }])
  })

  it("has no savings rate without Revenue", () => {
    expect(savingsOf([transaction(1, "2026-03-02", -1500n, clothing)])).toEqual([
      { netSavings: -1500n, savingsRate: null },
    ])
  })

  it("leaves Transfers out of Revenue and Expenses, once the caller drops their lines", () => {
    const out = transaction(1, "2026-03-02", -50_000n, null)
    const into = transaction(2, "2026-03-03", 50_000n, null)
    const family = transaction(3, "2026-03-04", -2000n, null)

    expect(
      totalsOf(withoutTransfers([out, into, family], [{ outflowId: out.id, inflowId: into.id }])),
    ).toEqual([{ month: "2026-03", revenue: 0n, expenses: 2000n, byCategory: [[null, 2000n]] }])
  })
})

describe("Revenue by Category", () => {
  it("adds subcategories into their parent, lists uncategorised last and leaves Refunds out", () => {
    const bonus: Category = { ...category(3, "revenue"), parentId: salary.id }

    expect(
      revenueByCategory(
        [
          transaction(1, "2026-03-01", 500n, null),
          transaction(2, "2026-03-02", 20_000n, bonus),
          transaction(3, "2026-03-03", 100_000n, salary),
          transaction(4, "2026-03-04", 3000n, clothing),
          transaction(5, "2026-03-05", -8000n, clothing),
        ],
        [...categories, bonus],
      ).map(({ categoryId, total }) => [categoryId, total.cents]),
    ).toEqual([
      [salary.id, 120_000n],
      [bonus.id, 20_000n],
      [null, 500n],
    ])
  })
})
