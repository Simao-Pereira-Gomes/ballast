import type { OwnerId } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { archiveAccount, createAccount } from "../../src/server/accounts.ts"
import { categorise, listCategories } from "../../src/server/categories.ts"
import { importStatement, listImports, undoImport } from "../../src/server/imports.ts"
import { confirmMatch, listMatchSuggestions } from "../../src/server/matches.ts"
import { createOwner } from "../../src/server/owners.ts"
import { listReviewItems } from "../../src/server/review.ts"
import { addManualTransaction, listTransactions } from "../../src/server/transactions.ts"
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

      expect((yield* queue(owner)).map(([kind]) => kind)).toEqual([
        "uncategorised",
        "uncategorised",
      ])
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
})
