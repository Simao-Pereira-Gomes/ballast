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
import { listTransferSuggestions, listTransfers } from "./transfers.ts"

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

/** The Transactions with no Category on the Owner's active Accounts, newest first. */
const listUncategorised = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    return yield* decodeRows(
      yield* sql`
        SELECT ${sql.literal(columns)}
        FROM transaction
        WHERE owner_id = ${ownerId}
          AND category_id IS NULL
          AND account_id IN (
            SELECT id FROM account WHERE owner_id = ${ownerId} AND archived_at IS NULL
          )
        ORDER BY transaction.date DESC, created_at DESC, id
      `,
    )
  })

/**
 * Everything awaiting the Owner: suggested Matches, suggested Transfers, lines
 * like one marked as a Transfer, then uncategorised lines. A line in a suggestion is waiting on that decision, so
 * it isn't listed as uncategorised too; a Transfer's lines need no Category.
 */
export const listReviewItems = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const matches = (yield* listMatchSuggestions(ownerId)).map((s): ReviewItem => ({
      kind: "match",
      accountId: s.manual.accountId,
      manual: s.manual,
      imported: s.imported,
      daysApart: s.daysApart,
    }))
    const transfers = (yield* listTransferSuggestions(ownerId)).map((s): ReviewItem => ({
      kind: "transfer",
      accountId: s.outflow.accountId,
      outflow: s.outflow,
      inflow: s.inflow,
      daysApart: s.daysApart,
    }))
    const spokenFor = new Set([
      ...matches.flatMap((item) =>
        item.kind === "match" ? [item.manual.id, item.imported.id] : [],
      ),
      ...transfers.flatMap((item) =>
        item.kind === "transfer" ? [item.outflow.id, item.inflow.id] : [],
      ),
      ...(yield* listTransfers(ownerId)).flatMap((t) => [t.outflowId, t.inflowId]),
    ])
    const free = (yield* listUncategorised(ownerId)).filter(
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
      .filter((transaction) => !suggested.has(transaction.id))
      .map((transaction): ReviewItem => ({
        kind: "uncategorised",
        accountId: transaction.accountId,
        transaction,
      }))
    return [...matches, ...transfers, ...remembered, ...uncategorised]
  })

/** How many items wait in the Review Queue, for the navigation badge. */
export const reviewCountOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  return (yield* listReviewItems(owner.id)).length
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
