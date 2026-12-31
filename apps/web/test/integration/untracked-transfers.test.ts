import type { OwnerId } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { archiveAccount, createAccount } from "../../src/server/accounts.ts"
import { categorise, listCategories } from "../../src/server/categories.ts"
import { importStatement, listImports, undoImport } from "../../src/server/imports.ts"
import { confirmMatch, listMatchSuggestions } from "../../src/server/matches.ts"
import { createRule } from "../../src/server/rules.ts"
import { createOwner } from "../../src/server/owners.ts"
import { listReviewItems } from "../../src/server/review.ts"
import {
  addManualTransaction,
  deleteTransaction,
  editManualTransaction,
  listTransactions,
} from "../../src/server/transactions.ts"
import { listTransfers, unlinkTransfer } from "../../src/server/transfers.ts"
import {
  dismissTransferSuggestion,
  transferToAccount,
} from "../../src/server/untracked-transfers.ts"
import { TestDatabase } from "./database.ts"
import { portuguese, workbookOf } from "./workbooks.ts"

const openAccount = (owner: OwnerId, name: string) =>
  createAccount(owner, { name, role: "operating_cash", currency: "EUR" })

const spend = (
  owner: OwnerId,
  accountId: string,
  description: string,
  date = "2026-09-01",
  amount = "50.00",
) => addManualTransaction(owner, accountId, { date, amount, direction: "outflow", description })

const setup = Effect.gen(function* () {
  const owner = yield* createOwner
  const current = yield* openAccount(owner, "Current")
  const broker = yield* openAccount(owner, "Broker")
  return { owner, current, broker }
})

/** Each waiting item's kind, line and, when one is suggested, Account. */
const queue = (owner: OwnerId) =>
  listReviewItems(owner).pipe(
    Effect.map((items) =>
      items.map((item) =>
        item.kind === "transfer_to_account"
          ? [item.kind, item.transaction.id, item.counterpartId]
          : item.kind === "uncategorised"
            ? [item.kind, item.transaction.id]
            : [item.kind],
      ),
    ),
  )

layer(TestDatabase)("Transfers to an untracked Account", (it) => {
  it.effect("adds the opposite line on the other Account and links the two", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const out = yield* spend(owner, current.id, "Trf. Corretora 0042")
      expect(yield* queue(owner)).toEqual([["uncategorised", out.id]])

      yield* transferToAccount(owner, out.id, broker.id)

      const [added] = yield* listTransactions(owner, broker.id)
      expect(added).toMatchObject({
        source: "manual",
        description: "Trf. Corretora 0042",
        amount: { cents: 5000n },
      })
      expect(added?.date.toString()).toBe("2026-09-01")
      expect(yield* listTransfers(owner)).toEqual([{ outflowId: out.id, inflowId: added?.id }])
      expect(yield* queue(owner)).toEqual([])
    }),
  )

  it.effect("refuses a line that isn't free, and an Account that can't take it", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const out = yield* spend(owner, current.id, "Out")
      const categorised = yield* spend(owner, current.id, "Food", "2026-09-02", "1.00")
      const [category] = yield* listCategories(owner)
      yield* categorise(owner, categorised.id, category?.id ?? "")
      const closed = yield* openAccount(owner, "Closed")
      yield* archiveAccount(owner, closed.id)
      const stranger = yield* createOwner
      const theirs = yield* openAccount(stranger, "Theirs")

      const refused = (ownerId: OwnerId, line: string, accountId: string) =>
        Effect.flip(transferToAccount(ownerId, line, accountId)).pipe(
          Effect.map((error) => error._tag),
        )
      expect(yield* refused(owner, out.id, current.id)).toBe("TransferNotAllowed")
      expect(yield* refused(owner, out.id, closed.id)).toBe("TransferNotAllowed")
      expect(yield* refused(owner, out.id, theirs.id)).toBe("AccountNotFound")
      expect(yield* refused(stranger, out.id, theirs.id)).toBe("TransferNotAllowed")
      expect(yield* refused(owner, categorised.id, broker.id)).toBe("TransferNotAllowed")

      yield* transferToAccount(owner, out.id, broker.id)
      expect(yield* refused(owner, out.id, broker.id)).toBe("TransferNotAllowed")
      expect(yield* listTransactions(owner, broker.id)).toHaveLength(1)
    }),
  )

  it.effect("then suggests the same Account for lines like it, never the first one", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const first = yield* spend(owner, current.id, "Trf. Corretora 0042")
      const second = yield* spend(owner, current.id, "Trf. Corretora 0043", "2026-10-01")
      expect(yield* queue(owner)).toEqual([
        ["uncategorised", second.id],
        ["uncategorised", first.id],
      ])

      yield* transferToAccount(owner, first.id, broker.id)
      expect(yield* queue(owner)).toEqual([["transfer_to_account", second.id, broker.id]])
      expect(yield* queue(yield* createOwner)).toEqual([])

      yield* transferToAccount(owner, second.id, broker.id)
      expect(yield* listTransfers(owner)).toHaveLength(2)
      expect(yield* queue(owner)).toEqual([])
    }),
  )

  it.effect("leaves a dismissed line uncategorised, still suggesting the next one", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const first = yield* spend(owner, current.id, "Corretora")
      yield* transferToAccount(owner, first.id, broker.id)
      const second = yield* spend(owner, current.id, "Corretora", "2026-10-01")

      yield* dismissTransferSuggestion(owner, second.id)
      expect(yield* queue(owner)).toEqual([["uncategorised", second.id]])

      const third = yield* spend(owner, current.id, "Corretora", "2026-11-01")
      expect(yield* queue(owner)).toEqual([
        ["transfer_to_account", third.id, broker.id],
        ["uncategorised", second.id],
      ])
    }),
  )

  it.effect("is forgotten when the Owner undoes such a Transfer", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const first = yield* spend(owner, current.id, "Corretora")
      yield* transferToAccount(owner, first.id, broker.id)

      yield* unlinkTransfer(owner, first.id)

      expect(yield* queue(owner)).toEqual([["uncategorised", first.id]])
      expect(yield* listTransactions(owner, broker.id)).toEqual([])
    }),
  )

  it.effect("keeps the Transfer when the other Account's Import matches the added line", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      // The fixture's "Depósito de Cheque" brings 120.00 into the other Account.
      const out = yield* spend(owner, current.id, "Trf. Corretora", "2026-09-18", "120.00")
      yield* transferToAccount(owner, out.id, broker.id)

      yield* importStatement(owner, broker.id, { name: "a.xls", bytes: workbookOf(portuguese) })
      const [match] = yield* listMatchSuggestions(owner)
      expect(match?.imported.description).toContain("Depósito")
      yield* confirmMatch(owner, match?.manual.id ?? "", match?.imported.id ?? "")

      expect(yield* listTransfers(owner)).toEqual([
        { outflowId: out.id, inflowId: match?.imported.id },
      ])
    }),
  )

  it.effect("stays dismissed through a Match and undoing its Import", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      // The fixture's "Renda Casa Exemplo" takes 650.00 out.
      const rent = "Renda Casa Exemplo"
      const first = yield* spend(owner, current.id, rent, "2026-08-04", "650.00")
      yield* transferToAccount(owner, first.id, broker.id)
      const typed = yield* spend(owner, current.id, rent, "2026-09-04", "650.00")
      yield* dismissTransferSuggestion(owner, typed.id)
      const suggestedFor = queue(owner).pipe(
        Effect.map((items) => items.filter(([kind]) => kind === "transfer_to_account")),
      )

      yield* importStatement(owner, current.id, { name: "a.xls", bytes: workbookOf(portuguese) })
      const [match] = yield* listMatchSuggestions(owner)
      yield* confirmMatch(owner, match?.manual.id ?? "", match?.imported.id ?? "")
      expect(yield* suggestedFor).toEqual([])

      const [record] = yield* listImports(owner, current.id)
      yield* undoImport(owner, record?.id ?? "")
      expect(yield* suggestedFor).toEqual([])
    }),
  )

  it.effect("removes the added line with its partner", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const out = yield* spend(owner, current.id, "Corretora")
      yield* transferToAccount(owner, out.id, broker.id)

      yield* deleteTransaction(owner, out.id)

      expect(yield* listTransactions(owner, broker.id)).toEqual([])
    }),
  )

  it.effect("removes the added line when an Import with its partner is undone", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      yield* importStatement(owner, current.id, { name: "a.xls", bytes: workbookOf(portuguese) })
      const rent = (yield* listTransactions(owner, current.id)).find((t) =>
        t.description.startsWith("Renda"),
      )
      yield* transferToAccount(owner, rent?.id ?? "", broker.id)

      const [record] = yield* listImports(owner, current.id)
      yield* undoImport(owner, record?.id ?? "")

      expect(yield* listTransactions(owner, broker.id)).toEqual([])
    }),
  )

  it.effect("removes the added line when an edit breaks the Transfer, not otherwise", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const out = yield* spend(owner, current.id, "Corretora")
      yield* transferToAccount(owner, out.id, broker.id)
      const details = { direction: "outflow", description: "Corretora", amount: "50.00" }

      yield* editManualTransaction(owner, out.id, { ...details, date: "2026-09-05" })
      expect(yield* listTransactions(owner, broker.id)).toHaveLength(1)

      yield* editManualTransaction(owner, out.id, {
        ...details,
        date: "2026-09-05",
        amount: "51.00",
      })
      expect(yield* listTransactions(owner, broker.id)).toEqual([])
    }),
  )

  it.effect("keeps a bank line Matched with the added one, but not the entry put back alone", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const out = yield* spend(owner, current.id, "Trf. Corretora", "2026-09-18", "120.00")
      yield* transferToAccount(owner, out.id, broker.id)
      const bytes = workbookOf(portuguese)
      const added = (yield* listTransactions(owner, broker.id))[0]?.id
      const matchAdded = Effect.gen(function* () {
        yield* importStatement(owner, broker.id, { name: "a.xls", bytes })
        const match = (yield* listMatchSuggestions(owner)).find((s) => s.manual.source === "manual")
        yield* confirmMatch(owner, match?.manual.id ?? "", match?.imported.id ?? "")
        return match?.imported.id ?? ""
      })
      expect(added).toBeDefined()
      const bank = yield* matchAdded

      yield* unlinkTransfer(owner, bank)
      expect((yield* listTransactions(owner, broker.id)).map((t) => t.id)).toContain(bank)

      const [record] = yield* listImports(owner, broker.id)
      yield* undoImport(owner, record?.id ?? "")
      expect(yield* listTransactions(owner, broker.id)).toEqual([])
    }),
  )

  it.effect(
    "puts the added entry back, still tied to its Transfer, when the Import is undone",
    () =>
      Effect.gen(function* () {
        const { owner, current, broker } = yield* setup
        const out = yield* spend(owner, current.id, "Trf. Corretora", "2026-09-18", "120.00")
        yield* transferToAccount(owner, out.id, broker.id)
        yield* importStatement(owner, broker.id, { name: "a.xls", bytes: workbookOf(portuguese) })
        const [match] = yield* listMatchSuggestions(owner)
        yield* confirmMatch(owner, match?.manual.id ?? "", match?.imported.id ?? "")

        const [record] = yield* listImports(owner, broker.id)
        yield* undoImport(owner, record?.id ?? "")
        expect(yield* listTransactions(owner, broker.id)).toHaveLength(1)

        yield* deleteTransaction(owner, out.id)
        expect(yield* listTransactions(owner, broker.id)).toEqual([])
      }),
  )

  it.effect("links an opposite line the other Account already has, adding no copy", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const out = yield* spend(owner, current.id, "Corretora")
      const into = yield* addManualTransaction(owner, broker.id, {
        date: "2026-09-03",
        amount: "50.00",
        direction: "inflow",
        description: "Deposit",
      })

      yield* transferToAccount(owner, out.id, broker.id)

      expect(yield* listTransactions(owner, broker.id)).toHaveLength(1)
      expect(yield* listTransfers(owner)).toEqual([{ outflowId: out.id, inflowId: into.id }])
      // It was the Owner's own entry, so undoing the Transfer leaves it.
      yield* unlinkTransfer(owner, out.id)
      expect(yield* listTransactions(owner, broker.id)).toHaveLength(1)
    }),
  )

  it.effect("adds a copy when the opposite line is outside the day window", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const out = yield* spend(owner, current.id, "Corretora")
      yield* addManualTransaction(owner, broker.id, {
        date: "2026-09-05",
        amount: "50.00",
        direction: "inflow",
        description: "Deposit",
      })

      yield* transferToAccount(owner, out.id, broker.id)

      expect(yield* listTransactions(owner, broker.id)).toHaveLength(2)
    }),
  )

  it.effect("also suggests lines a Rule categorised, never ones categorised by hand", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const first = yield* spend(owner, current.id, "Renda Casa Exemplo", "2026-08-04", "650.00")
      yield* transferToAccount(owner, first.id, broker.id)
      const [category] = yield* listCategories(owner)
      yield* createRule(owner, { pattern: "renda", categoryId: category?.id ?? "" })
      yield* importStatement(owner, current.id, { name: "a.xls", bytes: workbookOf(portuguese) })
      const ruled = (yield* listTransactions(owner, current.id)).find(
        (t) => t.source === "import" && t.description.startsWith("Renda"),
      )
      expect(ruled?.categoryId).toBe(category?.id)
      const suggested = queue(owner).pipe(
        Effect.map((items) => items.filter(([kind]) => kind === "transfer_to_account")),
      )
      expect(yield* suggested).toEqual([["transfer_to_account", ruled?.id, broker.id]])

      yield* categorise(owner, ruled?.id ?? "", category?.id ?? "")
      expect(yield* suggested).toEqual([])

      const second = (yield* listTransactions(owner, current.id)).find((t) => t.id === ruled?.id)
      expect(second?.categoryReason).toEqual({ source: "manual" })
    }),
  )

  it.effect("confirms the suggestion for a line a Rule categorised", () =>
    Effect.gen(function* () {
      const { owner, current, broker } = yield* setup
      const first = yield* spend(owner, current.id, "Renda Casa Exemplo", "2026-08-04", "650.00")
      yield* transferToAccount(owner, first.id, broker.id)
      const [category] = yield* listCategories(owner)
      yield* createRule(owner, { pattern: "renda", categoryId: category?.id ?? "" })
      yield* importStatement(owner, current.id, { name: "a.xls", bytes: workbookOf(portuguese) })
      const [item] = (yield* queue(owner)).filter(([kind]) => kind === "transfer_to_account")

      yield* transferToAccount(owner, item?.[1] ?? "", broker.id)

      expect(yield* listTransfers(owner)).toHaveLength(2)
    }),
  )
})
