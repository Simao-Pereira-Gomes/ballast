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
  proposeRule,
  takesEssentialOverride,
} from "@ballast/core"
import type { Category } from "@ballast/core"
import { Effect, Option, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { CurrentOwner } from "./owners.ts"
import { listRules } from "./rules.ts"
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
 * Gives several Transactions one Category, or clears it with `null`, all or
 * none, and returns the Rule to offer for them, if any. Fails with `TransactionNotFound` when one of them isn't the Owner's,
 * and with `CategoryUnavailable` when the Category isn't theirs or doesn't fit
 * the direction of every one.
 */
export const categoriseMany = (
  ownerId: OwnerId,
  transactionIds: readonly string[],
  categoryId: string | null,
) =>
  Effect.gen(function* () {
    const ids = yield* Effect.forEach([...new Set(transactionIds)], asTransactionId)
    const sql = yield* SqlClient
    const unavailable = new CategoryUnavailable({ categoryId: categoryId ?? "" })
    const chosen = Schema.decodeUnknownOption(Schema.NullOr(CategoryId))(categoryId)
    if (Option.isNone(chosen)) return yield* unavailable
    if (ids.length === 0) return null

    return yield* sql
      .withTransaction(
        Effect.gen(function* () {
          const locked = yield* sql<{ id: string; amountCents: string; description: string }>`
            SELECT id, amount_cents::text AS "amountCents", description FROM transaction
            WHERE owner_id = ${ownerId} AND id IN ${sql.in(ids)}
            ORDER BY id
            FOR UPDATE
          `
          const found = new Set(locked.map((row) => row.id))
          const missing = ids.find((id) => !found.has(id))
          if (missing !== undefined) {
            return yield* new TransactionNotFound({ transactionId: missing })
          }
          if (chosen.value !== null) {
            const category = (yield* listCategories(ownerId)).find((c) => c.id === chosen.value)
            const fitsAll =
              category !== undefined &&
              locked.every((row) =>
                fitsDirection(category.kind, Money.eur(BigInt(row.amountCents))),
              )
            if (!fitsAll) return yield* unavailable
          }
          yield* sql`
            UPDATE transaction
            SET category_id = ${chosen.value}, category_source = 'manual',
                category_rule_id = NULL, updated_at = now()
            WHERE owner_id = ${ownerId} AND id IN ${sql.in(ids)}
          `
          return proposeRule(
            locked.map((row) => ({
              description: row.description,
              amount: Money.eur(BigInt(row.amountCents)),
            })),
            chosen.value,
            yield* listRules(ownerId),
            yield* listCategories(ownerId),
          )
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die))
  })

/** Sets one Transaction's Category, or clears it: `categoriseMany` for a single line. */
export const categorise = (ownerId: OwnerId, transactionId: string, categoryId: string | null) =>
  categoriseMany(ownerId, [transactionId], categoryId)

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
    return yield* categorise(owner.id, transactionId, categoryId)
  })

export const categoriseManyForCurrentOwner = (
  transactionIds: readonly string[],
  categoryId: string | null,
) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    return yield* categoriseMany(owner.id, transactionIds, categoryId)
  })
