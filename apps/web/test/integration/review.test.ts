import { Money } from "@ballast/core"
import type { OwnerId } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { archiveAccount, createAccount } from "../../src/server/accounts.ts"
import { categorise, categoriseMany, listCategories } from "../../src/server/categories.ts"
import { importStatement } from "../../src/server/imports.ts"
import { rejectMatch } from "../../src/server/matches.ts"
import { createOwner } from "../../src/server/owners.ts"
import { listReviewItems, reviewCount } from "../../src/server/review.ts"
import { addManualTransaction, listTransactions } from "../../src/server/transactions.ts"
import { TestDatabase } from "./database.ts"
import { portuguese, workbookOf } from "./workbooks.ts"

const openAccount = (owner: OwnerId, name = "Santander") =>
  createAccount(owner, { name, role: "operating_cash", currency: "EUR" })

const spend = (owner: OwnerId, accountId: string, date: string, description: string) =>
  addManualTransaction(owner, accountId, {
    date,
    amount: "12.34",
    direction: "outflow",
    description,
  })

/** The descriptions of the uncategorised lines waiting, in queue order. */
const waiting = (owner: OwnerId) =>
  listReviewItems(owner).pipe(
    Effect.map((items) =>
      items.flatMap((item) =>
        item.kind === "uncategorised" ? [item.transaction.description] : [],
      ),
    ),
  )

layer(TestDatabase)("Review Queue", (it) => {
  it.effect("lists uncategorised Transactions on active Accounts, newest first", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const current = yield* openAccount(owner)
      const savings = yield* openAccount(owner, "Savings")
      const closed = yield* openAccount(owner, "Closed")
      yield* spend(owner, current.id, "2026-10-01", "Oldest")
      yield* spend(owner, savings.id, "2026-10-03", "Newest")
      const categorised = yield* spend(owner, current.id, "2026-10-02", "Categorised")
      yield* spend(owner, closed.id, "2026-10-04", "Archived")
      yield* archiveAccount(owner, closed.id)
      const [category] = yield* listCategories(owner)
      yield* categorise(owner, categorised.id, category?.id ?? "")

      expect(yield* waiting(owner)).toEqual(["Newest", "Oldest"])
      expect(yield* waiting(yield* createOwner)).toEqual([])
    }),
  )

  it.effect("leaves a line in a suggested Match to that decision, until it is rejected", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const account = yield* openAccount(owner)
      yield* importStatement(owner, account.id, {
        name: "export.xls",
        bytes: workbookOf(portuguese),
      })
      const [bank] = yield* listTransactions(owner, account.id)
      if (bank === undefined) throw new Error("the Import created no Transactions")
      const imported = (yield* waiting(owner)).length
      const manual = yield* addManualTransaction(owner, account.id, {
        date: bank.date.toString(),
        amount: Money.formatForInput(bank.amount, "en"),
        direction: bank.amount.cents < 0n ? "outflow" : "inflow",
        description: "Typed by hand",
      })

      const items = yield* listReviewItems(owner)
      expect(items.filter((item) => item.kind === "match")).toHaveLength(1)
      expect(yield* waiting(owner)).toHaveLength(imported - 1)
      // One item per uncategorised line, plus the Match.
      expect(items).toHaveLength(imported)

      yield* rejectMatch(owner, manual.id, bank.id)
      expect(yield* waiting(owner)).toHaveLength(imported + 1)
    }),
  )

  it.effect("categorises several lines in one action", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const account = yield* openAccount(owner)
      const first = yield* spend(owner, account.id, "2026-10-01", "CONTINENTE")
      const second = yield* spend(owner, account.id, "2026-10-02", "CONTINENTE")
      yield* spend(owner, account.id, "2026-10-03", "Other")
      const [category] = yield* listCategories(owner)

      yield* categoriseMany(owner, [first.id, second.id], category?.id ?? "")

      expect(yield* waiting(owner)).toEqual(["Other"])
    }),
  )

  it.effect("changes none of the lines when one of them can't take the Category", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const stranger = yield* createOwner
      const account = yield* openAccount(owner)
      const spent = yield* spend(owner, account.id, "2026-10-01", "Spent")
      const received = yield* addManualTransaction(owner, account.id, {
        date: "2026-10-02",
        amount: "5",
        direction: "inflow",
        description: "Received",
      })
      const categories = yield* listCategories(owner)
      const salary = categories.find((c) => c.starterKey === "salary")?.id ?? ""

      const unfitting = yield* Effect.flip(categoriseMany(owner, [received.id, spent.id], salary))
      const notTheirs = yield* Effect.flip(categoriseMany(stranger, [spent.id, received.id], null))

      expect(unfitting._tag).toBe("CategoryUnavailable")
      expect(notTheirs._tag).toBe("TransactionNotFound")
      expect(yield* waiting(owner)).toEqual(["Received", "Spent"])
    }),
  )

  it.effect("counts each waiting line once, however many suggestions it is in", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const current = yield* openAccount(owner, "Current")
      const savings = yield* openAccount(owner, "Savings")
      const other = yield* openAccount(owner, "Other")
      // One money out with two possible other sides: two suggestions, three lines.
      yield* spend(owner, current.id, "2026-10-01", "Out")
      for (const account of [savings, other]) {
        yield* addManualTransaction(owner, account.id, {
          date: "2026-10-01",
          amount: "12.34",
          direction: "inflow",
          description: "In",
        })
      }

      expect(yield* listReviewItems(owner)).toHaveLength(2)
      expect(yield* reviewCount(owner)).toBe(3)
    }),
  )
})
