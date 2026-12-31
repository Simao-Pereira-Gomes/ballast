import { Data, Result, Schema } from "effect"
import type { AccountId } from "./account.ts"
import { descriptionWithoutReferences } from "./description.ts"
import * as Money from "./money.ts"
import { directionOf } from "./transaction.ts"
import type { Direction, Transaction, TransactionId } from "./transaction.ts"

/** The Pairing Engine's day window for Transfers, until the Owner chooses another. */
export const defaultTransferWindowDays = 3
export const minTransferWindowDays = 1
export const maxTransferWindowDays = 14

const TransferWindowDays = Schema.Int.check(
  Schema.isBetween({ minimum: minTransferWindowDays, maximum: maxTransferWindowDays }),
)

/** The day window asked for isn't a whole number of days in the allowed range. */
export class InvalidTransferWindow extends Data.TaggedError("InvalidTransferWindow") {}

export const decodeTransferWindowDays = (
  input: unknown,
): Result.Result<number, InvalidTransferWindow> =>
  Result.mapError(
    Schema.decodeUnknownResult(TransferWindowDays)(input),
    () => new InvalidTransferWindow(),
  )

/** The two Transactions of a Transfer: money leaving one Account and arriving on another. */
export interface TransferPair {
  readonly outflowId: TransactionId
  readonly inflowId: TransactionId
}

/** A suggested Transfer: two Transactions that may be the same money moving. */
export interface TransferSuggestion extends TransferPair {
  readonly daysApart: number
}

/**
 * Whether two Transactions can be a Transfer: equal amounts of opposite sign
 * on two different Accounts. Their dates don't matter.
 */
export const canTransfer = (a: Transaction, b: Transaction): boolean =>
  a.accountId !== b.accountId &&
  a.amount.cents !== 0n &&
  Money.equals(a.amount, Money.negate(b.amount))

const legsOf = (transfers: readonly TransferPair[]): ReadonlySet<TransactionId> =>
  new Set(transfers.flatMap((transfer) => [transfer.outflowId, transfer.inflowId]))

/** The Transactions that aren't part of any Transfer: the ones that count as Revenue or Expense. */
export const withoutTransfers = (
  transactions: readonly Transaction[],
  transfers: readonly TransferPair[],
): Transaction[] => {
  const legs = legsOf(transfers)
  return transactions.filter((transaction) => !legs.has(transaction.id))
}

/**
 * Suggests Transfers among an Owner's Transactions: pairs that can be a
 * Transfer and are at most `windowDays` apart, leaving out pairs the Owner
 * has rejected and Transactions already in a Transfer.
 *
 * When a Transaction has several candidates, every pair is suggested, closest
 * dates first, then the older money out, then the older money in.
 */
export const suggestTransfers = (
  transactions: readonly Transaction[],
  rejected: readonly TransferPair[],
  windowDays: number,
  transfers: readonly TransferPair[] = [],
): TransferSuggestion[] => {
  const free = withoutTransfers(transactions, transfers)
  const rejectedKeys = new Set(rejected.map((pair) => `${pair.outflowId} ${pair.inflowId}`))
  // Grouped by size, so each money out is only compared with money in of the same amount.
  const inflows = Map.groupBy(
    free.filter((t) => t.amount.cents > 0n),
    (t) => t.amount.cents,
  )

  return free
    .filter((t) => t.amount.cents < 0n)
    .flatMap((out) =>
      (inflows.get(-out.amount.cents) ?? []).flatMap((into) => {
        if (!canTransfer(out, into) || rejectedKeys.has(`${out.id} ${into.id}`)) return []
        const daysApart = Math.abs(out.date.until(into.date, { largestUnit: "days" }).days)
        return daysApart <= windowDays ? [{ out, into, daysApart }] : []
      }),
    )
    .toSorted(
      (a, b) =>
        a.daysApart - b.daysApart ||
        Temporal.PlainDate.compare(a.out.date, b.out.date) ||
        Temporal.PlainDate.compare(a.into.date, b.into.date) ||
        a.out.id.localeCompare(b.out.id) ||
        a.into.id.localeCompare(b.into.id),
    )
    .map(({ out, into, daysApart }) => ({ outflowId: out.id, inflowId: into.id, daysApart }))
}

/**
 * What the Owner said about one line: lines like it, on the same Account, are
 * Transfers with another Account. Nothing is read into the bank's wording.
 */
export interface RememberedTransfer {
  readonly accountId: AccountId
  readonly direction: Direction
  /** The description, without its trailing reference numbers. */
  readonly description: string
  readonly counterpartId: AccountId
}

/** What to remember of a line the Owner marked as a Transfer to the `counterpartId` Account. */
export const rememberTransfer = (
  line: Transaction,
  counterpartId: AccountId,
): RememberedTransfer => ({
  accountId: line.accountId,
  direction: directionOf(line),
  description: descriptionWithoutReferences(line.description),
  counterpartId,
})

/**
 * The lines that look like one the Owner marked, each with the Account to
 * suggest. `remembered` is newest first: the latest answer wins.
 */
export const suggestRememberedTransfers = (
  lines: readonly Transaction[],
  remembered: readonly RememberedTransfer[],
): { readonly transactionId: TransactionId; readonly counterpartId: AccountId }[] =>
  lines.flatMap((line) => {
    const description = descriptionWithoutReferences(line.description)
    const found = remembered.find(
      (memory) =>
        memory.accountId === line.accountId &&
        memory.direction === directionOf(line) &&
        memory.description === description,
    )
    return found === undefined
      ? []
      : [{ transactionId: line.id, counterpartId: found.counterpartId }]
  })

/** The pair isn't a Transfer (suggested or confirmed, as asked) of this Owner's: unknown, already decided, or not theirs. */
export class TransferNotFound extends Data.TaggedError("TransferNotFound") {}

/** The two Transactions can't be linked: not equal and opposite on two Accounts, or one is already in a Transfer. */
export class TransferNotAllowed extends Data.TaggedError("TransferNotAllowed") {}
