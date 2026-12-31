import { Result, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
  AccountId,
  Money,
  OwnerId,
  TransactionId,
  canTransfer,
  decodeTransferWindowDays,
  rememberTransfer,
  defaultTransferWindowDays,
  suggestRememberedTransfers,
  suggestTransfers,
  withoutTransfers,
} from "../src/index.ts"
import type { Transaction, TransactionSource } from "../src/index.ts"

const owner = Schema.decodeSync(OwnerId)("00000000-0000-4000-8000-000000000001")
const account = (n: number) =>
  Schema.decodeSync(AccountId)(`00000000-0000-4000-8000-0000000000a${n}`)
const current = account(1)
const savings = account(2)
const card = account(3)

const id = (n: number) =>
  Schema.decodeSync(TransactionId)(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`)

const line = (
  n: number,
  date: string,
  cents: bigint,
  accountId = current,
  source: TransactionSource = "manual",
): Transaction => ({
  id: id(n),
  ownerId: owner,
  accountId,
  date: Temporal.PlainDate.from(date),
  amount: Money.eur(cents),
  description: "move",
  source,
  importId: null,
  notes: null,
  categoryId: null,
  essentialOverride: null,
  categoryReason: { source: "none" },
})

const pair = (outflow: number, inflow: number, daysApart: number) => ({
  outflowId: id(outflow),
  inflowId: id(inflow),
  daysApart,
})

describe("suggestTransfers", () => {
  const out = line(1, "2026-09-10", -5000n)

  it("pairs money out with money in on another Account, within the day window", () => {
    const at = (date: string, window: number) =>
      suggestTransfers([out, line(2, date, 5000n, savings)], [], window)

    expect(at("2026-09-13", defaultTransferWindowDays)).toEqual([pair(1, 2, 3)])
    expect(at("2026-09-07", defaultTransferWindowDays)).toEqual([pair(1, 2, 3)])
    expect(at("2026-09-14", defaultTransferWindowDays)).toEqual([])
    expect(at("2026-09-12", 1)).toEqual([])
    expect(at("2026-09-24", 14)).toEqual([pair(1, 2, 14)])
  })

  it("needs opposite signs, the same amount and two different Accounts", () => {
    const suggest = (other: Transaction) => suggestTransfers([out, other], [], 3)

    expect(suggest(line(2, "2026-09-10", -5000n, savings))).toEqual([])
    expect(suggest(line(2, "2026-09-10", 5001n, savings))).toEqual([])
    expect(suggest(line(2, "2026-09-10", 5000n, current))).toEqual([])
  })

  it("suggests every candidate when ambiguous, closest dates first", () => {
    const lines = [
      out,
      line(2, "2026-09-12", 5000n, savings),
      line(3, "2026-09-10", 5000n, card),
      line(4, "2026-09-09", -5000n, savings),
    ]

    expect(suggestTransfers(lines, [], 3)).toEqual([pair(1, 3, 0), pair(4, 3, 1), pair(1, 2, 2)])
  })

  it("leaves out rejected pairs, and only those", () => {
    const lines = [out, line(2, "2026-09-10", 5000n, savings), line(3, "2026-09-11", 5000n, card)]

    expect(suggestTransfers(lines, [{ outflowId: id(1), inflowId: id(2) }], 3)).toEqual([
      pair(1, 3, 1),
    ])
  })

  it("leaves out Transactions already in a Transfer", () => {
    const lines = [out, line(2, "2026-09-10", 5000n, savings), line(3, "2026-09-10", 5000n, card)]

    expect(suggestTransfers(lines, [], 3, [{ outflowId: id(1), inflowId: id(2) }])).toEqual([])
  })

  it("pairs a card bill payment from the bank with a card line entered by hand", () => {
    const payment = line(1, "2026-09-25", -43210n, current, "import")
    const settled = line(2, "2026-09-26", 43210n, card, "manual")

    expect(suggestTransfers([payment, settled], [], 3)).toEqual([pair(1, 2, 1)])
  })
})

describe("canTransfer", () => {
  const out = line(1, "2026-01-01", -5000n)

  it("allows equal and opposite amounts on two Accounts, however far apart", () => {
    const into = line(2, "2026-12-01", 5000n, savings)

    expect(canTransfer(out, into)).toBe(true)
    expect(canTransfer(into, out)).toBe(true)
    expect(canTransfer(out, line(2, "2026-01-01", 5000n, current))).toBe(false)
    expect(canTransfer(out, line(2, "2026-01-01", -5000n, savings))).toBe(false)
    expect(canTransfer(out, line(2, "2026-01-01", 4999n, savings))).toBe(false)
  })
})

describe("withoutTransfers", () => {
  it("drops both legs of each Transfer, so totals never see them", () => {
    const lines = [
      line(1, "2026-09-10", -5000n),
      line(2, "2026-09-10", 5000n, savings),
      line(3, "2026-09-10", -100n),
    ]

    expect(
      withoutTransfers(lines, [{ outflowId: id(1), inflowId: id(2) }]).map((t) => t.id),
    ).toEqual([id(3)])
  })
})

describe("decodeTransferWindowDays", () => {
  it("accepts 1 to 14 whole days", () => {
    for (const days of [1, 3, 14]) {
      expect(Result.getOrThrow(decodeTransferWindowDays(days))).toBe(days)
    }
    for (const days of [0, 15, 2.5, "3"]) {
      expect(Result.isFailure(decodeTransferWindowDays(days))).toBe(true)
    }
  })
})

describe("suggestRememberedTransfers", () => {
  const described = (n: number, description: string, cents = -5000n, accountId = current) => ({
    ...line(n, "2026-10-01", cents, accountId),
    description,
  })
  const marked = described(1, "Trf. MB WAY para Corretora 0042")
  const memory = rememberTransfer(marked, savings)

  const suggestedFor = (other: Transaction) =>
    suggestRememberedTransfers([other], [memory]).map((s) => [s.transactionId, s.counterpartId])

  it("suggests the same Account for a line that differs only in trailing reference numbers", () => {
    expect(suggestedFor(described(2, "trf. mb way para  CORRETORA 9981-22", -700n))).toEqual([
      [id(2), savings],
    ])
  })

  it("keeps the bank's opening words, so another kind of line to the same name is not one", () => {
    expect(suggestedFor(described(2, "Compra Corretora 0042"))).toEqual([])
    expect(suggestedFor(described(2, "Corretora"))).toEqual([])
  })

  it("is only for lines of the same Account and the same direction", () => {
    expect(suggestedFor(described(2, marked.description, -5000n, card))).toEqual([])
    expect(suggestedFor(described(2, marked.description, 5000n))).toEqual([])
  })

  it("takes the latest answer when a description was marked more than once", () => {
    const later = rememberTransfer(marked, card)

    expect(suggestRememberedTransfers([described(2, marked.description)], [later, memory])).toEqual(
      [{ transactionId: id(2), counterpartId: card }],
    )
  })
})
