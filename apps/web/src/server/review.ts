import type { OwnerId, Transaction } from "@ballast/core"
import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { accountsOfCurrentOwner } from "./accounts.ts"
import { listCategories } from "./categories.ts"
import { listMatchSuggestions } from "./matches.ts"
import { CurrentOwner } from "./owners.ts"
import { columns, decodeRows } from "./transactions.ts"

/** One thing waiting for the Owner. Slice 2 adds more kinds (Transfer pairs, Recurring Items). */
export type ReviewItem =
  | {
      readonly kind: "match"
      readonly accountId: string
      readonly manual: Transaction
      readonly imported: Transaction
      readonly daysApart: number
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
 * Everything awaiting the Owner: suggested Matches, then uncategorised lines.
 * A line in a suggested Match is waiting on that decision, so it isn't listed
 * as uncategorised too.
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
    const matched = new Set(
      matches.flatMap((item) => (item.kind === "match" ? [item.manual.id, item.imported.id] : [])),
    )
    const uncategorised = (yield* listUncategorised(ownerId))
      .filter((transaction) => !matched.has(transaction.id))
      .map((transaction): ReviewItem => ({
        kind: "uncategorised",
        accountId: transaction.accountId,
        transaction,
      }))
    return [...matches, ...uncategorised]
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
