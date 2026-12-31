import { reclassify } from "@ballast/core"
import type { OwnerId, Reclassification } from "@ballast/core"
import { Array as Arr, Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { listCategories } from "./categories.ts"
import { CurrentOwner } from "./owners.ts"
import { listRules } from "./rules.ts"
import { columns, decodeRows, storedRuleId, storedSource } from "./transactions.ts"

/** How many past Transactions re-applying the Rules changes, and how many of those lose their Category. */
export interface Reapplication {
  readonly changed: number
  readonly cleared: number
}

const countOf = (changes: readonly Reclassification[]): Reapplication => ({
  changed: changes.length,
  cleared: changes.filter((change) => change.categoryId === null).length,
})

/**
 * What re-applying the Owner's Rules would change right now, on every Account,
 * archived ones included. With `lock`, the rows stay as read until the
 * surrounding database transaction ends.
 */
const planFor = (ownerId: OwnerId, { lock }: { readonly lock: boolean }) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const transactions = yield* decodeRows(
      yield* sql`
        SELECT ${sql.literal(columns)}
        FROM transaction
        WHERE owner_id = ${ownerId} AND source = 'import'
          AND category_source IS DISTINCT FROM 'manual'
        ORDER BY id
        ${sql.literal(lock ? "FOR UPDATE" : "")}
      `,
    )
    return reclassify(transactions, yield* listRules(ownerId), yield* listCategories(ownerId))
  })

/** How many Transactions `reapplyRules` would change, without changing them. */
export const previewReapplication = (ownerId: OwnerId) =>
  planFor(ownerId, { lock: false }).pipe(Effect.map(countOf))

/**
 * Re-applies the Owner's Rules to past imported Transactions, leaving those
 * categorised or cleared by hand. The changes are worked out again here, so
 * they follow the Rules and Transactions as they are now.
 */
export const reapplyRules = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    return yield* sql
      .withTransaction(
        Effect.gen(function* () {
          // Locked, so no Rule is deleted between classifying and updating.
          yield* sql`SELECT id FROM categorisation_rule WHERE owner_id = ${ownerId} FOR SHARE`
          const changes = yield* planFor(ownerId, { lock: true })
          // One update for all the lines that end up the same way.
          const groups = Arr.groupBy(changes, (change) =>
            JSON.stringify([change.categoryId, change.categoryReason]),
          )
          for (const group of Object.values(groups)) {
            const [{ categoryId, categoryReason }] = group
            yield* sql`
              UPDATE transaction
              SET category_id = ${categoryId},
                  category_source = ${storedSource(categoryReason)},
                  category_rule_id = ${storedRuleId(categoryReason)},
                  updated_at = now()
              WHERE owner_id = ${ownerId}
                AND id IN ${sql.in(group.map((change) => change.transactionId))}
            `
          }
          return countOf(changes)
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die))
  })

export const previewReapplicationForCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  return yield* previewReapplication(owner.id)
})

export const reapplyRulesForCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  return yield* reapplyRules(owner.id)
})
