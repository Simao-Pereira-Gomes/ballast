import { suggestRememberedTransfers } from "@ballast/core"
import type { AccountId, OwnerId, Transaction } from "@ballast/core"
import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { accountsOfCurrentOwner } from "./accounts.ts"
import { listCategories } from "./categories.ts"
import { listMatchSuggestions } from "./matches.ts"
import { CurrentOwner } from "./owners.ts"
import { columns, decodeRows } from "./transactions.ts"
import { listDismissedSuggestions, listRememberedTransfers } from "./transfer-links.ts"
import { linesWaitingOnSuggestion, listTransferSuggestions, listTransfers } from "./transfers.ts"

/** One thing waiting for the Owner. Recurring Items come later. */
export type ReviewItem =
  | {
      readonly kind: "match"
      readonly accountId: string
      readonly manual: Transaction
      readonly imported: Transaction
      readonly daysApart: number
    }
  | {
      readonly kind: "transfer"
      readonly accountId: string
      readonly outflow: Transaction
      readonly inflow: Transaction
      readonly daysApart: number
    }
  | {
      /** A line like one the Owner marked as a Transfer to `counterpartId`. */
      readonly kind: "transfer_to_account"
      readonly accountId: string
      readonly transaction: Transaction
      readonly counterpartId: AccountId
    }
  | {
      readonly kind: "uncategorised"
      readonly accountId: string
      readonly transaction: Transaction
    }

/** The Transactions with no Category of the Owner's own on active Accounts, newest first. */
const listOpenToSuggestion = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    return yield* decodeRows(
      yield* sql`
        SELECT ${sql.literal(columns)}
        FROM transaction
        WHERE owner_id = ${ownerId}
          AND (category_id IS NULL OR category_source = 'rule')
          AND account_id IN (
            SELECT id FROM account WHERE owner_id = ${ownerId} AND archived_at IS NULL
          )
        ORDER BY transaction.date DESC, created_at DESC, id
      `,
    )
  })

/**
 * Everything awaiting the Owner: suggested Matches, suggested Transfers, lines
 * like one marked as a Transfer (whether uncategorised or categorised by a
 * Rule), then uncategorised lines. A line in a suggestion is waiting on that
 * decision, so it isn't listed as uncategorised too; a Transfer's lines need no
 * Category.
 */
export const listReviewItems = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const matchSuggestions = yield* listMatchSuggestions(ownerId)
    const transferSuggestions = yield* listTransferSuggestions(ownerId)
    const matches = matchSuggestions.map((s): ReviewItem => ({
      kind: "match",
      accountId: s.manual.accountId,
      manual: s.manual,
      imported: s.imported,
      daysApart: s.daysApart,
    }))
    const transfers = transferSuggestions.map((s): ReviewItem => ({
      kind: "transfer",
      accountId: s.outflow.accountId,
      outflow: s.outflow,
      inflow: s.inflow,
      daysApart: s.daysApart,
    }))
    const spokenFor = new Set([
      ...linesWaitingOnSuggestion(matchSuggestions, transferSuggestions),
      ...(yield* listTransfers(ownerId)).flatMap((t) => [t.outflowId, t.inflowId]),
    ])
    const free = (yield* listOpenToSuggestion(ownerId)).filter(
      (transaction) => !spokenFor.has(transaction.id),
    )
    const dismissed = yield* listDismissedSuggestions(ownerId)
    const suggested = new Map(
      suggestRememberedTransfers(
        free.filter((transaction) => !dismissed.has(transaction.id)),
        yield* listRememberedTransfers(ownerId),
      ).map((s) => [s.transactionId, s.counterpartId]),
    )
    const remembered = free.flatMap((transaction): ReviewItem[] => {
      const counterpartId = suggested.get(transaction.id)
      return counterpartId === undefined
        ? []
        : [
            {
              kind: "transfer_to_account",
              accountId: transaction.accountId,
              transaction,
              counterpartId,
            },
          ]
    })
    const uncategorised = free
      .filter((transaction) => transaction.categoryId === null && !suggested.has(transaction.id))
      .map((transaction): ReviewItem => ({
        kind: "uncategorised",
        accountId: transaction.accountId,
        transaction,
      }))
    return [...matches, ...transfers, ...remembered, ...uncategorised]
  })

const linesOf = (item: ReviewItem): readonly Transaction[] => {
  if (item.kind === "match") return [item.manual, item.imported]
  if (item.kind === "transfer") return [item.outflow, item.inflow]
  return [item.transaction]
}

/** The Transactions waiting in the Review Queue, each once however many items it is in. */
export const listReviewLines = (ownerId: OwnerId) =>
  listReviewItems(ownerId).pipe(
    Effect.map((items) => [
      ...new Map(items.flatMap(linesOf).map((line) => [line.id, line])).values(),
    ]),
  )

/** How many Transactions wait in the Review Queue. */
export const reviewCount = (ownerId: OwnerId) =>
  listReviewLines(ownerId).pipe(Effect.map((lines) => lines.length))

/** The navigation badge. */
export const reviewCountOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  return yield* reviewCount(owner.id)
})

/**
 * The current Owner's Review Queue, with the Account names to group it by and
 * the Categories to choose from.
 */
export const reviewQueueOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  const items = yield* listReviewItems(owner.id)
  const categories = yield* listCategories(owner.id)
  const { active } = yield* accountsOfCurrentOwner
  return { items, categories, accounts: active.map(({ id, name }) => ({ id, name })) }
})
