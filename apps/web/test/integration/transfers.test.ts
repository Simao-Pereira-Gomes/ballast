import type { OwnerId, Transaction } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { createAccount } from "../../src/server/accounts.ts"
import { categorise, listCategories, setEssentialOverride } from "../../src/server/categories.ts"
import { importStatement, listImports, undoImport } from "../../src/server/imports.ts"
import { confirmMatch, listMatchSuggestions } from "../../src/server/matches.ts"
import { createOwner } from "../../src/server/owners.ts"
import { listReviewItems } from "../../src/server/review.ts"
import {
  addManualTransaction,
  editManualTransaction,
  listTransactions,
} from "../../src/server/transactions.ts"
import {
  confirmTransfer,
  getTransferWindowDays,
  linkTransfer,
  listTransferSuggestions,
  listTransfers,
  rejectTransfer,
  setTransferWindowDays,
  unlinkTransfer,
} from "../../src/server/transfers.ts"
import { TestDatabase } from "./database.ts"
import { portuguese, workbookOf } from "./workbooks.ts"

const openAccount = (owner: OwnerId, name: string) =>
  createAccount(owner, { name, role: "operating_cash", currency: "EUR" })

const add = (
  owner: OwnerId,
  accountId: string,
  date: string,
  direction: "inflow" | "outflow",
  amount = "50.00",
) => addManualTransaction(owner, accountId, { date, amount, direction, description: direction })

/** An Owner with money out of one Account and, a day later, into another. */
const twoSides = Effect.gen(function* () {
  const owner = yield* createOwner
  const current = yield* openAccount(owner, "Current")
  const savings = yield* openAccount(owner, "Savings")
  const out = yield* add(owner, current.id, "2026-10-01", "outflow")
  const into = yield* add(owner, savings.id, "2026-10-02", "inflow")
  return { owner, current, savings, out, into }
})

const suggested = (owner: OwnerId) =>
  listTransferSuggestions(owner).pipe(
    Effect.map((suggestions) => suggestions.map((s) => [s.outflow.id, s.inflow.id])),
  )

const linked = (owner: OwnerId) =>
  listTransfers(owner).pipe(
    Effect.map((transfers) => transfers.map((t) => [t.outflowId, t.inflowId])),
  )

const kinds = (owner: OwnerId) =>
  listReviewItems(owner).pipe(Effect.map((items) => items.map((item) => item.kind)))

layer(TestDatabase)("Transfers", (it) => {
  it.effect("are suggested in the Review Queue, in place of two uncategorised lines", () =>
    Effect.gen(function* () {
      const { owner, out, into } = yield* twoSides

      expect(yield* suggested(owner)).toEqual([[out.id, into.id]])
      expect(yield* kinds(owner)).toEqual(["transfer"])
      expect(yield* suggested(yield* createOwner)).toEqual([])
    }),
  )

  it.effect("once confirmed leave the queue, keeping each line's Category", () =>
    Effect.gen(function* () {
      const { owner, out, into, current } = yield* twoSides
      const expense = (yield* listCategories(owner)).find((c) => c.kind === "expense")
      yield* categorise(owner, out.id, expense?.id ?? "")

      yield* confirmTransfer(owner, out.id, into.id)

      expect(yield* linked(owner)).toEqual([[out.id, into.id]])
      expect(yield* kinds(owner)).toEqual([])
      const [line] = yield* listTransactions(owner, current.id)
      expect(line?.categoryId).toBe(expense?.id)
      const again = yield* Effect.flip(confirmTransfer(owner, out.id, into.id))
      expect(again._tag).toBe("TransferNotFound")
    }),
  )

  it.effect("are not suggested again once rejected", () =>
    Effect.gen(function* () {
      const { owner, out, into } = yield* twoSides

      yield* rejectTransfer(owner, out.id, into.id)

      expect(yield* suggested(owner)).toEqual([])
      expect(yield* linked(owner)).toEqual([])
      expect(yield* kinds(owner)).toEqual(["uncategorised", "uncategorised"])
    }),
  )

  it.effect("can be linked by hand at any date gap, and undoing one rejects the pair", () =>
    Effect.gen(function* () {
      const { owner, out, savings } = yield* twoSides
      const late = yield* add(owner, savings.id, "2026-12-20", "inflow")

      yield* linkTransfer(owner, late.id, out.id)
      expect(yield* linked(owner)).toEqual([[out.id, late.id]])

      yield* unlinkTransfer(owner, late.id)
      expect(yield* linked(owner)).toEqual([])
      yield* setTransferWindowDays(owner, 14)
      expect((yield* suggested(owner)).some(([, inflow]) => inflow === late.id)).toBe(false)

      // Linking by hand again overrides the rejection.
      yield* linkTransfer(owner, out.id, late.id)
      expect(yield* linked(owner)).toEqual([[out.id, late.id]])
    }),
  )

  it.effect("can't link lines that don't balance, share an Account or are already linked", () =>
    Effect.gen(function* () {
      const { owner, current, savings, out, into } = yield* twoSides
      const sameAccount = yield* add(owner, current.id, "2026-10-01", "inflow")
      const other = yield* add(owner, savings.id, "2026-10-01", "inflow", "49.99")
      const spare = yield* add(owner, savings.id, "2026-10-01", "inflow")

      for (const id of [sameAccount.id, other.id]) {
        const error = yield* Effect.flip(linkTransfer(owner, out.id, id))
        expect(error._tag).toBe("TransferNotAllowed")
      }
      yield* linkTransfer(owner, out.id, into.id)
      const taken = yield* Effect.flip(linkTransfer(owner, out.id, spare.id))
      expect(taken._tag).toBe("TransferNotAllowed")
      const foreign = yield* Effect.flip(linkTransfer(yield* createOwner, out.id, spare.id))
      expect(foreign._tag).toBe("TransferNotAllowed")
    }),
  )

  it.effect("are broken when editing a leg's amount leaves them unbalanced", () =>
    Effect.gen(function* () {
      const { owner, out, into } = yield* twoSides
      yield* linkTransfer(owner, out.id, into.id)
      const edit = (amount: string, date: string) =>
        editManualTransaction(owner, out.id, {
          date,
          amount,
          direction: "outflow",
          description: "edited",
        })

      yield* edit("50.00", "2026-01-01")
      expect(yield* linked(owner)).toHaveLength(1)

      yield* edit("60.00", "2026-01-01")
      expect(yield* linked(owner)).toEqual([])
    }),
  )

  it.effect("use the Owner's day window at once, without touching confirmed ones", () =>
    Effect.gen(function* () {
      const { owner, out, into, savings } = yield* twoSides
      yield* confirmTransfer(owner, out.id, into.id)
      const current = yield* openAccount(owner, "Third")
      const later = yield* add(owner, current.id, "2026-11-01", "outflow", "7.00")
      const arrives = yield* add(owner, savings.id, "2026-11-06", "inflow", "7.00")

      expect(yield* getTransferWindowDays(owner)).toBe(3)
      expect(yield* suggested(owner)).toEqual([])

      yield* setTransferWindowDays(owner, 5)
      expect(yield* suggested(owner)).toEqual([[later.id, arrives.id]])

      yield* setTransferWindowDays(owner, 1)
      expect(yield* suggested(owner)).toEqual([])
      expect(yield* linked(owner)).toEqual([[out.id, into.id]])
      expect(yield* getTransferWindowDays(yield* createOwner)).toBe(3)

      const invalid = yield* Effect.flip(setTransferWindowDays(owner, 15))
      expect(invalid._tag).toBe("InvalidTransferWindow")
    }),
  )

  /** A manual line, linked or not, on an Account whose Import then brings the bank's version. */
  const withBankLine = Effect.gen(function* () {
    const owner = yield* createOwner
    const account = yield* openAccount(owner, "Santander")
    const savings = yield* openAccount(owner, "Savings")
    yield* importStatement(owner, account.id, {
      name: "export.xls",
      bytes: workbookOf(portuguese),
    })
    const lines = yield* listTransactions(owner, account.id)
    const bank = lines.find((line) => line.amount.cents < 0n)
    if (bank === undefined) throw new Error("the Import brought no money out")
    const amount = (-Number(bank.amount.cents) / 100).toFixed(2)
    const manual = yield* add(owner, account.id, bank.date.toString(), "outflow", amount)
    const into = yield* add(owner, savings.id, bank.date.toString(), "inflow", amount)
    return { owner, account, bank, manual, into }
  })

  const manualLine = (owner: OwnerId, accountId: Transaction["accountId"]) =>
    listTransactions(owner, accountId).pipe(
      Effect.map((lines) => lines.find((line) => line.source === "manual")),
    )

  it.effect("wait for a suggested Match on the same line to be decided", () =>
    Effect.gen(function* () {
      const { owner } = yield* withBankLine

      expect(yield* listMatchSuggestions(owner)).toHaveLength(1)
      expect(yield* suggested(owner)).toEqual([])
    }),
  )

  it.effect("carry across a confirmed Match and back when the Import is undone", () =>
    Effect.gen(function* () {
      const { owner, account, bank, manual, into } = yield* withBankLine
      const expense = (yield* listCategories(owner)).find((c) => c.kind === "expense")
      yield* categorise(owner, manual.id, expense?.id ?? "")
      yield* setEssentialOverride(owner, manual.id, true)
      yield* linkTransfer(owner, manual.id, into.id)

      yield* confirmMatch(owner, manual.id, bank.id)
      expect(yield* linked(owner)).toEqual([[bank.id, into.id]])
      const merged = (yield* listTransactions(owner, account.id)).find(
        (line) => line.id === bank.id,
      )
      expect(merged?.essentialOverride).toBe(true)

      const [imported] = yield* listImports(owner, account.id)
      yield* undoImport(owner, imported?.id ?? "")
      const restored = yield* manualLine(owner, account.id)
      expect(yield* linked(owner)).toEqual([[restored?.id, into.id]])
      expect(restored?.essentialOverride).toBe(true)
    }),
  )

  it.effect("keep a rejected pair rejected across a Match and its undo", () =>
    Effect.gen(function* () {
      const { owner, account, bank, manual, into } = yield* withBankLine
      yield* linkTransfer(owner, manual.id, into.id)
      yield* unlinkTransfer(owner, manual.id)

      yield* confirmMatch(owner, manual.id, bank.id)
      expect(yield* suggested(owner)).toEqual([])

      const [imported] = yield* listImports(owner, account.id)
      yield* undoImport(owner, imported?.id ?? "")
      expect(yield* suggested(owner)).toEqual([])
    }),
  )
})
