import {
  CategoryUnavailable,
  EssentialUnavailable,
  OwnerId,
  TransactionNotFound,
} from "@ballast/core"
import type { Category, StarterCategoryKey } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { expect } from "vitest"
import { createAccount } from "../../src/server/accounts.ts"
import { categorise, listCategories, setEssentialOverride } from "../../src/server/categories.ts"
import { createOwner } from "../../src/server/owners.ts"
import { ensureStarterCategories } from "../../src/server/starter-categories.ts"
import {
  addManualTransaction,
  editManualTransaction,
  listTransactions,
} from "../../src/server/transactions.ts"
import { TestDatabase } from "./database.ts"

const openAccount = (owner: OwnerId) =>
  createAccount(owner, { name: "Santander", role: "operating_cash", currency: "EUR" })

const entry = (direction: "inflow" | "outflow") => ({
  date: "2026-10-30",
  amount: "12.34",
  direction,
  description: "Market",
})

const find = (categories: readonly Category[], key: StarterCategoryKey) => {
  const category = categories.find((c) => c.starterKey === key)
  if (category === undefined) throw new Error(`no starter Category ${key}`)
  return category
}

const setUp = (direction: "inflow" | "outflow" = "outflow") =>
  Effect.gen(function* () {
    const owner = yield* createOwner
    const account = yield* openAccount(owner)
    const transaction = yield* addManualTransaction(owner, account.id, entry(direction))
    const categories = yield* listCategories(owner)
    return { owner, account, transaction, categories }
  })

const categoryOfOnly = (owner: OwnerId, accountId: Parameters<typeof listTransactions>[1]) =>
  listTransactions(owner, accountId).pipe(Effect.map(([t]) => t?.categoryId))

const overrideOfOnly = (owner: OwnerId, accountId: Parameters<typeof listTransactions>[1]) =>
  listTransactions(owner, accountId).pipe(Effect.map(([t]) => t?.essentialOverride))

layer(TestDatabase)("Categories", (it) => {
  it.effect("overrides one Transaction's Essential flag, and goes back to the default", () =>
    Effect.gen(function* () {
      const { owner, account, transaction } = yield* setUp()

      yield* setEssentialOverride(owner, transaction.id, true)
      expect(yield* overrideOfOnly(owner, account.id)).toBe(true)

      yield* setEssentialOverride(owner, transaction.id, false)
      expect(yield* overrideOfOnly(owner, account.id)).toBe(false)

      yield* setEssentialOverride(owner, transaction.id, null)
      expect(yield* overrideOfOnly(owner, account.id)).toBeNull()
    }),
  )

  it.effect("keeps the override through a Category change and a turn into Revenue", () =>
    Effect.gen(function* () {
      const { owner, account, transaction, categories } = yield* setUp()
      yield* categorise(owner, transaction.id, find(categories, "groceries").id)
      yield* setEssentialOverride(owner, transaction.id, false)

      yield* categorise(owner, transaction.id, find(categories, "restaurants").id)
      yield* categorise(owner, transaction.id, null)
      yield* editManualTransaction(owner, transaction.id, entry("inflow"))
      yield* categorise(owner, transaction.id, find(categories, "salary").id)

      expect(yield* overrideOfOnly(owner, account.id)).toBe(false)
    }),
  )

  it.effect("refuses an override on money in that isn't a Refund, but lets it be cleared", () =>
    Effect.gen(function* () {
      const { owner, account, transaction, categories } = yield* setUp("inflow")
      const refused = () => Effect.flip(setEssentialOverride(owner, transaction.id, true))

      expect(yield* refused()).toBeInstanceOf(EssentialUnavailable)
      yield* categorise(owner, transaction.id, find(categories, "salary").id)
      expect(yield* refused()).toBeInstanceOf(EssentialUnavailable)

      yield* categorise(owner, transaction.id, find(categories, "groceries").id)
      yield* setEssentialOverride(owner, transaction.id, true)
      yield* categorise(owner, transaction.id, find(categories, "salary").id)
      yield* setEssentialOverride(owner, transaction.id, null)
      expect(yield* overrideOfOnly(owner, account.id)).toBeNull()
    }),
  )

  it.effect("keeps one Owner from overriding another's Transaction", () =>
    Effect.gen(function* () {
      const mine = yield* setUp()
      const theirs = yield* setUp()

      const error = yield* Effect.flip(
        setEssentialOverride(theirs.owner, mine.transaction.id, true),
      )

      expect(error).toBeInstanceOf(TransactionNotFound)
      expect(yield* overrideOfOnly(mine.owner, mine.account.id)).toBeNull()
    }),
  )

  it.effect("gives a new Owner the starter hierarchy with its Essential defaults", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const categories = yield* listCategories(owner)

      expect(categories.every((c) => c.ownerId === owner && c.name === null)).toBe(true)
      expect(find(categories, "rent").parentId).toBe(find(categories, "housing").id)
      expect(find(categories, "rent").essential).toBe(true)
      expect(find(categories, "restaurants").essential).toBe(false)
      expect(find(categories, "salary")).toMatchObject({ kind: "revenue", essential: null })
    }),
  )

  it.effect("seeds an Owner only once", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const before = yield* listCategories(owner)

      yield* ensureStarterCategories(owner)

      expect(yield* listCategories(owner)).toEqual(before)
    }),
  )

  it.effect("seeds an Owner who existed before there were Categories", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient
      const [row] = yield* sql<{ id: string }>`INSERT INTO owner DEFAULT VALUES RETURNING id`
      const owner = yield* Schema.decodeUnknownEffect(OwnerId)(row?.id)

      yield* ensureStarterCategories(owner)

      expect(find(yield* listCategories(owner), "groceries").essential).toBe(true)
    }),
  )

  it.effect("sets, changes and clears a Transaction's Category", () =>
    Effect.gen(function* () {
      const { owner, account, transaction, categories } = yield* setUp()
      const groceries = find(categories, "groceries").id
      const restaurants = find(categories, "restaurants").id

      yield* categorise(owner, transaction.id, groceries)
      expect(yield* categoryOfOnly(owner, account.id)).toBe(groceries)

      yield* categorise(owner, transaction.id, restaurants)
      expect(yield* categoryOfOnly(owner, account.id)).toBe(restaurants)

      yield* categorise(owner, transaction.id, null)
      expect(yield* categoryOfOnly(owner, account.id)).toBeNull()
    }),
  )

  it.effect("refuses a Revenue Category for money out", () =>
    Effect.gen(function* () {
      const { owner, transaction, categories } = yield* setUp()

      const error = yield* Effect.flip(
        categorise(owner, transaction.id, find(categories, "salary").id),
      )

      expect(error).toBeInstanceOf(CategoryUnavailable)
    }),
  )

  it.effect("keeps one Owner from using another's Transaction or Category", () =>
    Effect.gen(function* () {
      const mine = yield* setUp()
      const theirs = yield* setUp()
      const groceries = find(mine.categories, "groceries").id

      expect(
        yield* Effect.flip(categorise(theirs.owner, mine.transaction.id, null)),
      ).toBeInstanceOf(TransactionNotFound)
      expect(
        yield* Effect.flip(categorise(theirs.owner, theirs.transaction.id, groceries)),
      ).toBeInstanceOf(CategoryUnavailable)
    }),
  )

  it.effect("clears a Category the Transaction's new direction no longer fits", () =>
    Effect.gen(function* () {
      const { owner, account, transaction, categories } = yield* setUp("inflow")

      yield* categorise(owner, transaction.id, find(categories, "salary").id)
      yield* editManualTransaction(owner, transaction.id, entry("outflow"))

      expect(yield* categoryOfOnly(owner, account.id)).toBeNull()
    }),
  )

  it.effect("keeps a Category that still fits after an edit", () =>
    Effect.gen(function* () {
      const { owner, account, transaction, categories } = yield* setUp()
      const groceries = find(categories, "groceries").id

      yield* categorise(owner, transaction.id, groceries)
      yield* editManualTransaction(owner, transaction.id, entry("inflow"))

      expect(yield* categoryOfOnly(owner, account.id)).toBe(groceries)
    }),
  )
})
