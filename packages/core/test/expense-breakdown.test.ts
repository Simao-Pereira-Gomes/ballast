import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
  AccountId,
  CategoryId,
  Money,
  OwnerId,
  TransactionId,
  expenseBreakdown,
} from "../src/index.ts"
import type { Category, CategoryKind, Transaction } from "../src/index.ts"

const owner = Schema.decodeSync(OwnerId)("00000000-0000-4000-8000-000000000001")
const checking = Schema.decodeSync(AccountId)("00000000-0000-4000-8000-0000000000a1")

const category = (
  n: number,
  kind: CategoryKind,
  essential: boolean | null,
  parent: Category | null = null,
): Category => ({
  id: Schema.decodeSync(CategoryId)(`00000000-0000-4000-8000-0000000000c${n}`),
  ownerId: owner,
  parentId: parent?.id ?? null,
  kind,
  starterKey: null,
  name: `Category ${n}`,
  essential,
})

const food = category(1, "expense", true)
const groceries = category(2, "expense", true, food)
const restaurants = category(3, "expense", false, food)
const takeaway = category(4, "expense", false, restaurants)
const clothing = category(5, "expense", false)
const salary = category(6, "revenue", null)
const categories = [food, groceries, restaurants, takeaway, clothing, salary]

const line = (
  n: number,
  cents: bigint,
  into: Category | null,
  essentialOverride: boolean | null = null,
): Transaction => ({
  id: Schema.decodeSync(TransactionId)(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`),
  ownerId: owner,
  accountId: checking,
  date: Temporal.PlainDate.from("2026-03-02"),
  amount: Money.eur(cents),
  description: "synthetic",
  source: "manual",
  importId: null,
  notes: null,
  categoryId: into?.id ?? null,
  essentialOverride,
  categoryReason: into === null ? { source: "none" } : { source: "manual" },
})

const rowsOf = (transactions: readonly Transaction[]) =>
  expenseBreakdown(transactions, categories).byCategory.map(({ categoryId, total }) => [
    categoryId,
    total.cents,
  ])

const splitOf = (transactions: readonly Transaction[]) => {
  const { total, essential, nonEssential, uncategorised } = expenseBreakdown(
    transactions,
    categories,
  )
  return {
    total: total.cents,
    essential: essential.cents,
    nonEssential: nonEssential.cents,
    uncategorised: uncategorised.cents,
  }
}

describe("Expenses by Category", () => {
  it("adds each subcategory, however deep, into every Category above it", () => {
    expect(
      rowsOf([
        line(1, -100n, food),
        line(2, -200n, groceries),
        line(3, -400n, takeaway),
        line(4, -800n, clothing),
      ]),
    ).toEqual([
      [food.id, 700n],
      [groceries.id, 200n],
      [restaurants.id, 400n],
      [takeaway.id, 400n],
      [clothing.id, 800n],
    ])
  })

  it("gives the uncategorised Expenses a row of their own, last", () => {
    expect(rowsOf([line(1, -500n, null), line(2, -800n, clothing)])).toEqual([
      [clothing.id, 800n],
      [null, 500n],
    ])
  })

  it("leaves out Revenue, categorised or not", () => {
    expect(rowsOf([line(1, 1000n, salary), line(2, 2000n, null)])).toEqual([])
  })

  it("takes a Refund off its Category and the ones above, below zero if need be", () => {
    const transactions = [line(1, -1000n, groceries), line(2, 1500n, groceries)]

    expect(rowsOf(transactions)).toEqual([
      [food.id, -500n],
      [groceries.id, -500n],
    ])
    expect(splitOf(transactions)).toMatchObject({ total: -500n, essential: -500n })
  })
})

describe("Essential and non-Essential Expenses", () => {
  it("follows the Category's flag, with uncategorised Expenses apart", () => {
    expect(
      splitOf([line(1, -200n, groceries), line(2, -400n, restaurants), line(3, -800n, null)]),
    ).toEqual({ total: 1400n, essential: 200n, nonEssential: 400n, uncategorised: 800n })
  })

  it("lets a Transaction's override win over its Category", () => {
    expect(splitOf([line(1, -200n, groceries, false), line(2, -400n, clothing, true)])).toEqual({
      total: 600n,
      essential: 400n,
      nonEssential: 200n,
      uncategorised: 0n,
    })
  })

  it("nets an overridden Refund in the bucket its override names", () => {
    expect(splitOf([line(1, -1000n, clothing), line(2, 300n, clothing, true)])).toEqual({
      total: 700n,
      essential: -300n,
      nonEssential: 1000n,
      uncategorised: 0n,
    })
  })

  it("honours an override kept on an uncategorised Expense", () => {
    expect(splitOf([line(1, -200n, null, true)])).toMatchObject({
      essential: 200n,
      uncategorised: 0n,
    })
  })
})
