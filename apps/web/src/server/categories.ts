import {
  CategoryId,
  CategoryKind,
  CategoryUnavailable,
  EssentialUnavailable,
  Money,
  OwnerId,
  StarterCategoryKey,
  TransactionNotFound,
  fitsDirection,
  takesEssentialOverride,
} from "@ballast/core"
import type { Category } from "@ballast/core"
import { Effect, Option, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { CurrentOwner } from "./owners.ts"
import { asTransactionId } from "./transactions.ts"

const CategoryRow = Schema.Struct({
  id: CategoryId,
  ownerId: OwnerId,
  parentId: Schema.NullOr(CategoryId),
  kind: CategoryKind,
  starterKey: Schema.NullOr(StarterCategoryKey),
  name: Schema.NullOr(Schema.String),
  essential: Schema.NullOr(Schema.Boolean),
})

/** The Owner's Categories, in the order they are shown. */
export const listCategories = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const rows = yield* sql`
      SELECT id, owner_id AS "ownerId", parent_id AS "parentId", kind,
             starter_key AS "starterKey", name, essential
      FROM category
      WHERE owner_id = ${ownerId}
      ORDER BY position, id
    `
    const categories: readonly Category[] = yield* Schema.decodeUnknownEffect(
      Schema.Array(CategoryRow),
    )(rows).pipe(Effect.orDie)
    return categories
  })

/**
 * Sets one Transaction's Category, or clears it with `null`. Fails with
 * `TransactionNotFound` when the Transaction isn't the Owner's, and with
 * `CategoryUnavailable` when the Category isn't theirs or doesn't fit the
 * Transaction's direction.
 */
export const categorise = (ownerId: OwnerId, transactionId: string, categoryId: string | null) =>
  Effect.gen(function* () {
    const id = yield* asTransactionId(transactionId)
    const sql = yield* SqlClient
    const unavailable = new CategoryUnavailable({ categoryId: categoryId ?? "" })
    const chosen = Schema.decodeUnknownOption(Schema.NullOr(CategoryId))(categoryId)
    if (Option.isNone(chosen)) return yield* unavailable

    return yield* sql
      .withTransaction(
        Effect.gen(function* () {
          const [transaction] = yield* sql<{ amountCents: string }>`
            SELECT amount_cents::text AS "amountCents" FROM transaction
            WHERE owner_id = ${ownerId} AND id = ${id}
            FOR UPDATE
          `
          if (transaction === undefined) return yield* new TransactionNotFound({ transactionId })
          if (chosen.value !== null) {
            const category = (yield* listCategories(ownerId)).find((c) => c.id === chosen.value)
            const amount = Money.eur(BigInt(transaction.amountCents))
            if (category === undefined || !fitsDirection(category.kind, amount)) {
              return yield* unavailable
            }
          }
          return yield* sql`
            UPDATE transaction SET category_id = ${chosen.value}, updated_at = now()
            WHERE owner_id = ${ownerId} AND id = ${id}
          `
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die), Effect.asVoid)
  })

/**
 * Marks one Transaction Essential or not, or with `null` goes back to its
 * Category's default. Fails with `TransactionNotFound` when the Transaction
 * isn't the Owner's, and with `EssentialUnavailable` when marking one that
 * isn't money out or a Refund.
 */
export const setEssentialOverride = (
  ownerId: OwnerId,
  transactionId: string,
  essential: boolean | null,
) =>
  Effect.gen(function* () {
    const id = yield* asTransactionId(transactionId)
    const sql = yield* SqlClient
    return yield* sql
      .withTransaction(
        Effect.gen(function* () {
          // Lock first and read the Category afterwards, as in `editManualTransaction`.
          const [transaction] = yield* sql<{ amountCents: string }>`
            SELECT amount_cents::text AS "amountCents" FROM transaction
            WHERE owner_id = ${ownerId} AND id = ${id}
            FOR UPDATE
          `
          if (transaction === undefined) return yield* new TransactionNotFound({ transactionId })
          if (essential !== null) {
            const [category] = yield* sql<{ kind: string }>`
              SELECT c.kind FROM transaction t
              JOIN category c ON c.owner_id = t.owner_id AND c.id = t.category_id
              WHERE t.owner_id = ${ownerId} AND t.id = ${id}
            `
            const kind =
              category === undefined ? null : Schema.decodeUnknownSync(CategoryKind)(category.kind)
            if (!takesEssentialOverride(Money.eur(BigInt(transaction.amountCents)), kind)) {
              return yield* new EssentialUnavailable({ transactionId })
            }
          }
          return yield* sql`
            UPDATE transaction SET essential_override = ${essential}, updated_at = now()
            WHERE owner_id = ${ownerId} AND id = ${id}
          `
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die), Effect.asVoid)
  })

export const setEssentialOverrideForCurrentOwner = (
  transactionId: string,
  essential: boolean | null,
) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* setEssentialOverride(owner.id, transactionId, essential)
  })

export const categoriseForCurrentOwner = (transactionId: string, categoryId: string | null) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* categorise(owner.id, transactionId, categoryId)
  })
