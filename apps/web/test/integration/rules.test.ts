import { CategoryUnavailable, InvalidRule, Money, RuleNotFound } from "@ballast/core"
import type { OwnerId, StarterCategoryKey, Transaction } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { archiveAccount, createAccount } from "../../src/server/accounts.ts"
import { categorise, listCategories } from "../../src/server/categories.ts"
import { importStatement, undoImport } from "../../src/server/imports.ts"
import { confirmMatch } from "../../src/server/matches.ts"
import { createOwner } from "../../src/server/owners.ts"
import { previewReapplication, reapplyRules } from "../../src/server/reapplication.ts"
import {
  acceptRule,
  createRule,
  deleteRule,
  editRule,
  listRules,
  moveRule,
} from "../../src/server/rules.ts"
import {
  addManualTransaction,
  editManualTransaction,
  listTransactions,
} from "../../src/server/transactions.ts"
import { TestDatabase } from "./database.ts"
import { portuguese, workbookOf } from "./workbooks.ts"

const file = { name: "export.xls", bytes: workbookOf(portuguese) }

const categoryId = (owner: OwnerId, key: StarterCategoryKey) =>
  Effect.gen(function* () {
    const category = (yield* listCategories(owner)).find((c) => c.starterKey === key)
    return category === undefined ? yield* Effect.die(`no starter Category ${key}`) : category.id
  })

const addRule = (owner: OwnerId, pattern: string, key: StarterCategoryKey) =>
  Effect.gen(function* () {
    return yield* createRule(owner, { pattern, categoryId: yield* categoryId(owner, key) })
  })

const setUp = Effect.gen(function* () {
  const owner = yield* createOwner
  const account = yield* createAccount(owner, {
    name: "Santander",
    role: "operating_cash",
    currency: "EUR",
  })
  return { owner, account }
})

const line = (transactions: readonly Transaction[], description: string) => {
  const found = transactions.find((t) => t.description === description)
  if (found === undefined) throw new Error(`no line ${description}`)
  return found
}

const patterns = (owner: OwnerId) =>
  listRules(owner).pipe(Effect.map((rules) => rules.map((rule) => rule.pattern)))

/** A manual entry for the fixture's "Compra Supermercado Exemplo" line. */
const groceryEntry = (description = "Weekly shop") => ({
  date: "2026-09-01",
  amount: "23.47",
  direction: "outflow",
  description,
})

layer(TestDatabase)("Categorisation Rules", (it) => {
  it.effect("offers a Rule after a categorisation by hand, without creating it", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      yield* importStatement(owner, account.id, file)
      const groceries = yield* categoryId(owner, "groceries")
      const bought = line(yield* listTransactions(owner, account.id), "Compra Supermercado Exemplo")

      expect(yield* categorise(owner, bought.id, groceries)).toEqual({
        pattern: "supermercado exemplo",
        categoryId: groceries,
      })
      expect(yield* patterns(owner)).toEqual([])
      expect(yield* categorise(owner, bought.id, null)).toBeNull()
    }),
  )

  it.effect("puts an accepted Rule first and leaves past lines as they were", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      yield* addRule(owner, "compra", "shopping")
      yield* importStatement(owner, account.id, file)
      const groceries = yield* categoryId(owner, "groceries")
      const before = yield* listTransactions(owner, account.id)

      yield* acceptRule(owner, { pattern: "supermercado exemplo", categoryId: groceries })

      expect(yield* patterns(owner)).toEqual(["supermercado exemplo", "compra"])
      expect(yield* listTransactions(owner, account.id)).toEqual(before)
    }),
  )

  it.effect("offers nothing when a Rule already gives the line that Category", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      yield* addRule(owner, "supermercado", "groceries")
      yield* importStatement(owner, account.id, file)
      const bought = line(yield* listTransactions(owner, account.id), "Compra Supermercado Exemplo")

      expect(yield* categorise(owner, bought.id, yield* categoryId(owner, "groceries"))).toBeNull()
    }),
  )

  it.effect("creates, edits and deletes Rules", () =>
    Effect.gen(function* () {
      const { owner } = yield* setUp
      const rule = yield* addRule(owner, " continente ", "groceries")
      expect(yield* listRules(owner)).toEqual([rule])
      expect(rule).toMatchObject({
        ownerId: owner,
        pattern: "continente",
        categoryId: yield* categoryId(owner, "groceries"),
      })

      const restaurants = yield* categoryId(owner, "restaurants")
      yield* editRule(owner, rule.id, { pattern: "pingo doce", categoryId: restaurants })
      expect(yield* listRules(owner)).toEqual([
        { ...rule, pattern: "pingo doce", categoryId: restaurants },
      ])

      yield* deleteRule(owner, rule.id)
      expect(yield* listRules(owner)).toEqual([])
    }),
  )

  it.effect("keeps Rules in priority order and reorders them", () =>
    Effect.gen(function* () {
      const { owner } = yield* setUp
      yield* addRule(owner, "first", "groceries")
      const second = yield* addRule(owner, "second", "groceries")
      yield* addRule(owner, "third", "groceries")

      yield* moveRule(owner, second.id, "up")
      expect(yield* patterns(owner)).toEqual(["second", "first", "third"])
      // Already at the top.
      yield* moveRule(owner, second.id, "up")
      expect(yield* patterns(owner)).toEqual(["second", "first", "third"])
      yield* moveRule(owner, second.id, "down")
      expect(yield* patterns(owner)).toEqual(["first", "second", "third"])
    }),
  )

  it.effect("refuses incomplete Rules and keeps each Owner to their own", () =>
    Effect.gen(function* () {
      const { owner } = yield* setUp
      const { owner: other } = yield* setUp
      const rule = yield* addRule(owner, "continente", "groceries")
      const theirs = yield* categoryId(other, "groceries")

      expect(
        yield* createRule(owner, { pattern: " ", categoryId: "" }).pipe(Effect.flip),
      ).toBeInstanceOf(InvalidRule)
      expect(
        yield* createRule(owner, { pattern: "a", categoryId: theirs }).pipe(Effect.flip),
      ).toBeInstanceOf(CategoryUnavailable)
      expect(yield* listRules(other)).toEqual([])
      for (const attempt of [
        editRule(other, rule.id, { pattern: "a", categoryId: theirs }),
        moveRule(other, rule.id, "up"),
        deleteRule(other, rule.id),
        deleteRule(owner, "not-an-id"),
      ]) {
        expect(yield* attempt.pipe(Effect.flip)).toBeInstanceOf(RuleNotFound)
      }
      expect(yield* listRules(owner)).toEqual([rule])
    }),
  )

  it.effect("categorises imported Transactions by the first matching Rule", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      const specific = yield* addRule(owner, "supermercado exemplo", "groceries")
      const broad = yield* addRule(owner, "compra", "shopping")

      yield* importStatement(owner, account.id, file)

      const transactions = yield* listTransactions(owner, account.id)
      expect(line(transactions, "Compra Supermercado Exemplo")).toMatchObject({
        categoryId: specific.categoryId,
        categoryReason: { source: "rule", ruleId: specific.id },
      })
      expect(line(transactions, "Compra Padaria Central")).toMatchObject({
        categoryId: broad.categoryId,
        categoryReason: { source: "rule", ruleId: broad.id },
      })
      expect(line(transactions, "Renda Casa Exemplo")).toMatchObject({
        categoryId: null,
        categoryReason: { source: "none" },
      })
    }),
  )

  it.effect("does not apply Rules to manual entries", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      yield* addRule(owner, "shop", "groceries")

      const manual = yield* addManualTransaction(owner, account.id, groceryEntry())

      expect(manual).toMatchObject({ categoryId: null, categoryReason: { source: "none" } })
    }),
  )

  it.effect("records a Category set or removed by hand as manual", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      yield* addRule(owner, "supermercado", "groceries")
      yield* importStatement(owner, account.id, file)
      const current = listTransactions(owner, account.id).pipe(
        Effect.map((ts) => line(ts, "Compra Supermercado Exemplo")),
      )
      const { id } = yield* current

      yield* categorise(owner, id, yield* categoryId(owner, "restaurants"))
      expect((yield* current).categoryReason).toEqual({ source: "manual" })
      yield* categorise(owner, id, null)
      expect(yield* current).toMatchObject({
        categoryId: null,
        categoryReason: { source: "manual" },
      })
    }),
  )

  it.effect("forgets the reason when an edit leaves the Category no longer fitting", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      const manual = yield* addManualTransaction(owner, account.id, groceryEntry())
      yield* categorise(owner, manual.id, yield* categoryId(owner, "groceries"))

      const kept = yield* editManualTransaction(owner, manual.id, groceryEntry("Shop"))
      expect(kept.categoryReason).toEqual({ source: "manual" })

      yield* categorise(owner, manual.id, null)
      const still = yield* editManualTransaction(owner, manual.id, groceryEntry())
      expect(still.categoryReason).toEqual({ source: "manual" })
    }),
  )

  it.effect("keeps the Category when its Rule is deleted, marked as a deleted Rule", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      const rule = yield* addRule(owner, "supermercado", "groceries")
      yield* importStatement(owner, account.id, file)

      yield* deleteRule(owner, rule.id)

      expect(
        line(yield* listTransactions(owner, account.id), "Compra Supermercado Exemplo"),
      ).toMatchObject({
        categoryId: rule.categoryId,
        categoryReason: { source: "rule", ruleId: null },
      })
    }),
  )

  it.effect("keeps the reason through a Match, and restores the manual entry's on undo", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      const rule = yield* addRule(owner, "supermercado", "groceries")
      const manual = yield* addManualTransaction(owner, account.id, groceryEntry())
      yield* categorise(owner, manual.id, yield* categoryId(owner, "restaurants"))
      const { importId } = yield* importStatement(owner, account.id, file)
      const bank = line(yield* listTransactions(owner, account.id), "Compra Supermercado Exemplo")
      expect(bank.categoryReason).toEqual({ source: "rule", ruleId: rule.id })

      yield* confirmMatch(owner, manual.id, bank.id)
      const merged = line(yield* listTransactions(owner, account.id), "Compra Supermercado Exemplo")
      expect(merged).toMatchObject({
        amount: Money.eur(-2347n),
        categoryId: yield* categoryId(owner, "restaurants"),
        categoryReason: { source: "manual" },
      })

      yield* undoImport(owner, importId ?? "")
      expect(line(yield* listTransactions(owner, account.id), "Weekly shop")).toMatchObject({
        categoryId: yield* categoryId(owner, "restaurants"),
        categoryReason: { source: "manual" },
      })
    }),
  )

  it.effect("previews re-applying the Rules, and changes nothing until it is applied", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      const rule = yield* addRule(owner, "supermercado", "groceries")
      yield* importStatement(owner, account.id, file)
      yield* deleteRule(owner, rule.id)
      const bakery = yield* addRule(owner, "padaria", "restaurants")
      const before = yield* listTransactions(owner, account.id)

      expect(yield* previewReapplication(owner)).toEqual({ changed: 3, cleared: 1 })
      expect(yield* listTransactions(owner, account.id)).toEqual(before)

      expect(yield* reapplyRules(owner)).toEqual({ changed: 3, cleared: 1 })
      const after = yield* listTransactions(owner, account.id)
      expect(line(after, "Compra Supermercado Exemplo")).toMatchObject({
        categoryId: null,
        categoryReason: { source: "none" },
      })
      expect(line(after, "Compra Padaria Central")).toMatchObject({
        categoryId: bakery.categoryId,
        categoryReason: { source: "rule", ruleId: bakery.id },
      })
      expect(yield* previewReapplication(owner)).toEqual({ changed: 0, cleared: 0 })
    }),
  )

  it.effect("never overwrites what the Owner set or removed by hand", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      yield* importStatement(owner, account.id, file)
      const imported = yield* listTransactions(owner, account.id)
      const set = line(imported, "Compra Supermercado Exemplo")
      const removed = line(imported, "Compra Padaria Central")
      yield* categorise(owner, set.id, yield* categoryId(owner, "restaurants"))
      yield* categorise(owner, removed.id, null)
      yield* addRule(owner, "compra", "shopping")

      yield* reapplyRules(owner)

      const after = yield* listTransactions(owner, account.id)
      expect(line(after, set.description)).toMatchObject({
        categoryId: yield* categoryId(owner, "restaurants"),
        categoryReason: { source: "manual" },
      })
      expect(line(after, removed.description)).toMatchObject({
        categoryId: null,
        categoryReason: { source: "manual" },
      })
    }),
  )

  it.effect("re-applies to archived Accounts, only for the Owner asking", () =>
    Effect.gen(function* () {
      const { owner, account } = yield* setUp
      const { owner: other, account: theirs } = yield* setUp
      yield* importStatement(owner, account.id, file)
      yield* importStatement(other, theirs.id, file)
      yield* addRule(owner, "supermercado", "groceries")
      yield* addRule(other, "supermercado", "groceries")
      yield* archiveAccount(owner, account.id)

      expect(yield* reapplyRules(owner)).toEqual({ changed: 1, cleared: 0 })

      expect(
        line(yield* listTransactions(owner, account.id), "Compra Supermercado Exemplo").categoryId,
      ).toBe(yield* categoryId(owner, "groceries"))
      expect(
        line(yield* listTransactions(other, theirs.id), "Compra Supermercado Exemplo").categoryId,
      ).toBeNull()
    }),
  )
})
