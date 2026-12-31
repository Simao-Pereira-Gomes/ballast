import {
  CategoryId,
  CategoryKind,
  CategoryUnavailable,
  Money,
  OwnerId,
  StarterCategoryKey,
  TransactionNotFound,
  checkParent,
  decodeCategoryName,
  fitsDirection,
  replacementChoices,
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

const asCategoryId = (input: string | null) =>
  Schema.decodeUnknownEffect(Schema.NullOr(CategoryId))(input).pipe(
    Effect.mapError(() => new CategoryUnavailable({ categoryId: input ?? "" })),
  )

/**
 * Runs a change to the Owner's hierarchy in one database transaction, one at
 * a time per Owner, so two moves made at once can't form a cycle.
 */
const editingHierarchy = <A, E, R>(
  ownerId: OwnerId,
  edit: (categories: readonly Category[]) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    return yield* sql
      .withTransaction(
        Effect.gen(function* () {
          yield* sql`SELECT id FROM owner WHERE id = ${ownerId} FOR NO KEY UPDATE`
          return yield* edit(yield* listCategories(ownerId))
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die))
  })

const existing = (categories: readonly Category[], input: string) =>
  Effect.gen(function* () {
    const id = yield* asCategoryId(input)
    const category = categories.find((c) => c.id === id)
    return category ?? (yield* new CategoryUnavailable({ categoryId: input }))
  })

export interface NewCategory {
  readonly name: string
  readonly kind: CategoryKind
  readonly parentId: string | null
  /** Ignored for a Revenue Category, which has no Essential flag. */
  readonly essential: boolean
}

/** Adds a Category, shown after the Owner's others, and returns its id. */
export const addCategory = (ownerId: OwnerId, details: NewCategory) =>
  editingHierarchy(ownerId, (categories) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient
      const name = yield* Effect.fromResult(decodeCategoryName(details.name))
      const parentId = yield* Effect.fromResult(
        checkParent(categories, details.kind, null, yield* asCategoryId(details.parentId)),
      )
      const essential = details.kind === "expense" ? details.essential : null
      const [row] = yield* sql<{ id: CategoryId }>`
        INSERT INTO category (owner_id, parent_id, kind, name, essential, position)
        SELECT ${ownerId}, ${parentId}, ${details.kind}, ${name}, ${essential},
               COALESCE(MAX(position), 0) + 1
        FROM category WHERE owner_id = ${ownerId}
        RETURNING id
      `
      return row?.id ?? (yield* Effect.die("INSERT … RETURNING gave no row"))
    }),
  )

export interface CategoryChanges {
  /** `null` keeps the current name, so a starter name still follows the language. */
  readonly name: string | null
  readonly parentId: string | null
  readonly essential: boolean
}

/** Renames a Category, moves it under another parent and sets its Essential default. */
export const changeCategory = (ownerId: OwnerId, categoryId: string, changes: CategoryChanges) =>
  editingHierarchy(ownerId, (categories) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient
      const category = yield* existing(categories, categoryId)
      const name =
        changes.name === null
          ? category.name
          : yield* Effect.fromResult(decodeCategoryName(changes.name))
      const parentId = yield* Effect.fromResult(
        checkParent(categories, category.kind, category.id, yield* asCategoryId(changes.parentId)),
      )
      const essential = category.kind === "expense" ? changes.essential : null
      yield* sql`
        UPDATE category SET name = ${name}, parent_id = ${parentId}, essential = ${essential}
        WHERE owner_id = ${ownerId} AND id = ${category.id}
      `
    }),
  )

/**
 * Removes a Category. Its subcategories move up one level, and its
 * Transactions move to `moveTo`, a Category of the same kind, or become
 * uncategorised with `null`. So do the Categories kept for merged manual
 * entries, which undoing an Import restores.
 */
export const removeCategory = (ownerId: OwnerId, categoryId: string, moveTo: string | null) =>
  editingHierarchy(ownerId, (categories) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient
      const category = yield* existing(categories, categoryId)
      const target = yield* asCategoryId(moveTo)
      if (
        target !== null &&
        !replacementChoices(categories, category.id).some((c) => c.id === target)
      ) {
        yield* new CategoryUnavailable({ categoryId: target })
      }
      yield* sql`
        UPDATE transaction SET category_id = ${target}, updated_at = now()
        WHERE owner_id = ${ownerId} AND category_id = ${category.id}
      `
      yield* sql`
        UPDATE confirmed_match SET manual_category_id = ${target}
        WHERE owner_id = ${ownerId} AND manual_category_id = ${category.id}
      `
      yield* sql`
        UPDATE category SET parent_id = ${category.parentId}
        WHERE owner_id = ${ownerId} AND parent_id = ${category.id}
      `
      yield* sql`DELETE FROM category WHERE owner_id = ${ownerId} AND id = ${category.id}`
    }),
  )

/** How many Transactions use each Category; unused ones are absent. */
export const countTransactionsByCategory = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const rows = yield* sql<{ categoryId: CategoryId; uses: number }>`
      SELECT category_id AS "categoryId", COUNT(*)::int AS uses
      FROM transaction
      WHERE owner_id = ${ownerId} AND category_id IS NOT NULL
      GROUP BY category_id
    `
    return new Map(rows.map((row) => [row.categoryId, row.uses]))
  })

export const categorySettingsOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  const categories = yield* listCategories(owner.id)
  const uses = yield* countTransactionsByCategory(owner.id)
  return { categories, uses: Object.fromEntries(uses) }
})

export const addCategoryForCurrentOwner = (details: NewCategory) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    return yield* addCategory(owner.id, details)
  })

export const changeCategoryForCurrentOwner = (categoryId: string, changes: CategoryChanges) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* changeCategory(owner.id, categoryId, changes)
  })

export const removeCategoryForCurrentOwner = (categoryId: string, moveTo: string | null) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* removeCategory(owner.id, categoryId, moveTo)
  })

export const categoriseForCurrentOwner = (transactionId: string, categoryId: string | null) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* categorise(owner.id, transactionId, categoryId)
  })
