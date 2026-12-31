import { CategoryUnavailable, InvalidCategory, Money } from "@ballast/core"
import type { OwnerId, StarterCategoryKey } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { createAccount } from "../../src/server/accounts.ts"
import {
  addCategory,
  categorise,
  changeCategory,
  countTransactionsByCategory,
  listCategories,
  removeCategory,
} from "../../src/server/categories.ts"
import { importStatement, undoImport } from "../../src/server/imports.ts"
import { confirmMatch } from "../../src/server/matches.ts"
import { createOwner } from "../../src/server/owners.ts"
import { createRule, listRules } from "../../src/server/rules.ts"
import { addManualTransaction, listTransactions } from "../../src/server/transactions.ts"
import { TestDatabase } from "./database.ts"
import { portuguese, workbookOf } from "./workbooks.ts"

const byKey = (owner: OwnerId, key: StarterCategoryKey) =>
  Effect.gen(function* () {
    const found = (yield* listCategories(owner)).find((c) => c.starterKey === key)
    return found ?? (yield* Effect.die(`no starter Category ${key}`))
  })

const byId = (owner: OwnerId, id: string) =>
  listCategories(owner).pipe(Effect.map((all) => all.find((c) => c.id === id)))

const openAccount = (owner: OwnerId) =>
  createAccount(owner, { name: "Santander", role: "operating_cash", currency: "EUR" })

/** A Transaction of money out in the given Category, on its own Account. */
const spentIn = (owner: OwnerId, categoryId: string) =>
  Effect.gen(function* () {
    const account = yield* openAccount(owner)
    const transaction = yield* addManualTransaction(owner, account.id, {
      date: "2026-10-30",
      amount: "12.34",
      direction: "outflow",
      description: "Market",
    })
    yield* categorise(owner, transaction.id, categoryId)
    const categoryNow = listTransactions(owner, account.id).pipe(Effect.map(([t]) => t?.categoryId))
    return categoryNow
  })

/** An imported line categorised by a Rule, and one by the same Rule's Category by hand. */
const ruledAndByHand = (owner: OwnerId, categoryId: string) =>
  Effect.gen(function* () {
    const account = yield* openAccount(owner)
    const rule = yield* createRule(owner, { pattern: "supermercado exemplo", categoryId })
    yield* importStatement(owner, account.id, {
      name: "export.xls",
      bytes: workbookOf(portuguese),
    })
    const imported = yield* listTransactions(owner, account.id)
    const ruled = imported.find((t) => t.categoryReason.source === "rule")
    const other = imported.find((t) => t.id !== ruled?.id)
    if (ruled === undefined || other === undefined) return yield* Effect.die("no lines")
    yield* categorise(owner, other.id, categoryId)
    const linesNow = listTransactions(owner, account.id).pipe(
      Effect.map((all) =>
        [ruled.id, other.id].map((id) => {
          const found = all.find((t) => t.id === id)
          return [found?.categoryId, found?.categoryReason]
        }),
      ),
    )
    return { rule, linesNow }
  })

const pets = { name: " Pets ", kind: "expense", parentId: null, essential: false } as const

layer(TestDatabase)("Editing Categories", (it) => {
  it.effect("adds a Category after the others, at the top level or under a parent", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const petsId = yield* addCategory(owner, pets)
      const foodId = yield* addCategory(owner, {
        ...pets,
        name: "Pet food",
        parentId: petsId,
        essential: true,
      })

      const categories = yield* listCategories(owner)
      expect(categories.slice(-2)).toMatchObject([
        { id: petsId, name: "Pets", parentId: null, essential: false, starterKey: null },
        { id: foodId, name: "Pet food", parentId: petsId, essential: true },
      ])
    }),
  )

  it.effect("gives a Revenue Category no Essential flag", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const id = yield* addCategory(owner, { ...pets, kind: "revenue", essential: true })

      expect((yield* byId(owner, id))?.essential).toBeNull()
    }),
  )

  it.effect("refuses a blank name, and a parent of the other kind", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const salary = yield* byKey(owner, "salary")

      expect(yield* Effect.flip(addCategory(owner, { ...pets, name: " " }))).toBeInstanceOf(
        InvalidCategory,
      )
      expect(
        yield* Effect.flip(addCategory(owner, { ...pets, parentId: salary.id })),
      ).toBeInstanceOf(CategoryUnavailable)
    }),
  )

  it.effect("renames, moves and changes the Essential default", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const restaurants = yield* byKey(owner, "restaurants")
      const leisure = yield* byKey(owner, "leisure")

      yield* changeCategory(owner, restaurants.id, {
        name: "Eating out",
        parentId: leisure.id,
        essential: true,
      })

      expect(yield* byId(owner, restaurants.id)).toEqual({
        ...restaurants,
        name: "Eating out",
        parentId: leisure.id,
        essential: true,
      })
    }),
  )

  it.effect("leaves a starter name following the language when none is given", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const rent = yield* byKey(owner, "rent")

      yield* changeCategory(owner, rent.id, { name: null, parentId: null, essential: true })

      expect(yield* byId(owner, rent.id)).toMatchObject({ name: null, parentId: null })
    }),
  )

  it.effect("refuses to make a Category its own descendant", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const food = yield* byKey(owner, "food")
      const groceries = yield* byKey(owner, "groceries")

      const error = yield* Effect.flip(
        changeCategory(owner, food.id, { name: null, parentId: groceries.id, essential: true }),
      )

      expect(error).toBeInstanceOf(InvalidCategory)
      expect((yield* byId(owner, food.id))?.parentId).toBeNull()
    }),
  )

  it.effect("never lets two moves made at once form a cycle", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const a = yield* addCategory(owner, { ...pets, name: "A" })
      const b = yield* addCategory(owner, { ...pets, name: "B" })
      const move = (id: string, parentId: string) =>
        changeCategory(owner, id, { name: null, parentId, essential: false }).pipe(
          Effect.as(true),
          Effect.catchTag("InvalidCategory", () => Effect.succeed(false)),
        )

      const moved = yield* Effect.all([move(a, b), move(b, a)], { concurrency: "unbounded" })

      expect(moved.filter(Boolean)).toHaveLength(1)
    }),
  )

  it.effect("moves a removed Category's subcategories up one level", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const food = yield* byKey(owner, "food")
      const groceries = yield* byKey(owner, "groceries")
      const organic = yield* addCategory(owner, { ...pets, parentId: groceries.id })

      yield* removeCategory(owner, groceries.id, null)
      expect((yield* byId(owner, organic))?.parentId).toBe(food.id)

      yield* removeCategory(owner, food.id, null)
      expect((yield* byId(owner, organic))?.parentId).toBeNull()
      expect(yield* byId(owner, food.id)).toBeUndefined()
    }),
  )

  it.effect("moves a removed Category's Transactions to the one the Owner picks", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const groceries = yield* byKey(owner, "groceries")
      const restaurants = yield* byKey(owner, "restaurants")
      const categoryNow = yield* spentIn(owner, groceries.id)
      expect((yield* countTransactionsByCategory(owner)).get(groceries.id)).toBe(1)

      yield* removeCategory(owner, groceries.id, restaurants.id)

      expect(yield* categoryNow).toBe(restaurants.id)
    }),
  )

  it.effect("leaves them uncategorised when the Owner picks none", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const groceries = yield* byKey(owner, "groceries")
      const categoryNow = yield* spentIn(owner, groceries.id)

      yield* removeCategory(owner, groceries.id, null)

      expect(yield* categoryNow).toBeNull()
    }),
  )

  it.effect("moves a removed Category's Rules with its Transactions", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const groceries = yield* byKey(owner, "groceries")
      const restaurants = yield* byKey(owner, "restaurants")
      const { rule, linesNow } = yield* ruledAndByHand(owner, groceries.id)

      yield* removeCategory(owner, groceries.id, restaurants.id)

      expect(yield* listRules(owner)).toEqual([{ ...rule, categoryId: restaurants.id }])
      expect(yield* linesNow).toEqual([
        [restaurants.id, { source: "rule", ruleId: rule.id }],
        [restaurants.id, { source: "manual" }],
      ])
    }),
  )

  it.effect("deletes a removed Category's Rules when uncategorising", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const groceries = yield* byKey(owner, "groceries")
      const { linesNow } = yield* ruledAndByHand(owner, groceries.id)

      yield* removeCategory(owner, groceries.id, null)

      expect(yield* listRules(owner)).toEqual([])
      expect(yield* linesNow).toEqual([
        [null, { source: "none" }],
        [null, { source: "manual" }],
      ])
    }),
  )

  it.effect("refuses to move Transactions to the other kind or to the removed Category", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const groceries = yield* byKey(owner, "groceries")
      const salary = yield* byKey(owner, "salary")
      const categoryNow = yield* spentIn(owner, groceries.id)

      for (const target of [salary.id, groceries.id]) {
        expect(yield* Effect.flip(removeCategory(owner, groceries.id, target))).toBeInstanceOf(
          CategoryUnavailable,
        )
      }
      expect(yield* categoryNow).toBe(groceries.id)
    }),
  )

  it.effect("moves the Category a merged manual entry gets back when its Import is undone", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const account = yield* openAccount(owner)
      const { importId } = yield* importStatement(owner, account.id, {
        name: "export.xls",
        bytes: workbookOf(portuguese),
      })
      const [bank] = yield* listTransactions(owner, account.id)
      if (bank === undefined) throw new Error("the Import created no Transactions")
      const manual = yield* addManualTransaction(owner, account.id, {
        date: bank.date.toString(),
        amount: Money.formatForInput(bank.amount, "en"),
        direction: bank.amount.cents < 0n ? "outflow" : "inflow",
        description: "Typed in",
      })
      const categories = yield* listCategories(owner)
      const [from, to] = categories.filter((c) => c.kind === "expense" && c.parentId !== null)
      if (from === undefined || to === undefined) throw new Error("too few Categories")
      yield* categorise(owner, manual.id, from.id)
      yield* confirmMatch(owner, manual.id, bank.id)

      yield* removeCategory(owner, from.id, to.id)
      yield* undoImport(owner, importId ?? "")

      const restored = yield* listTransactions(owner, account.id)
      expect(restored.map((t) => t.categoryId)).toEqual([to.id])
    }),
  )

  it.effect("keeps one Owner from editing or counting another's Categories", () =>
    Effect.gen(function* () {
      const mine = yield* createOwner
      const theirs = yield* createOwner
      const groceries = yield* byKey(mine, "groceries")
      const before = yield* listCategories(mine)
      yield* spentIn(mine, groceries.id)

      for (const attempt of [
        changeCategory(theirs, groceries.id, { name: "Mine now", parentId: null, essential: true }),
        removeCategory(theirs, groceries.id, null),
        addCategory(theirs, { ...pets, parentId: groceries.id }),
        removeCategory(theirs, (yield* byKey(theirs, "groceries")).id, groceries.id),
        changeCategory(theirs, "not-a-uuid", { name: null, parentId: null, essential: true }),
      ]) {
        expect(yield* Effect.flip(attempt)).toBeInstanceOf(CategoryUnavailable)
      }
      expect(yield* listCategories(mine)).toEqual(before)
      expect((yield* countTransactionsByCategory(theirs)).size).toBe(0)
    }),
  )
})
