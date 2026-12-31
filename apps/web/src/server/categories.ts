import {
  CategoryId,
  CategoryKind,
  CategoryUnavailable,
  EssentialUnavailable,
  Money,
  OwnerId,
  StarterCategoryKey,
  TransactionNotFound,
  checkParent,
  decodeCategoryName,
  fitsDirection,
  proposeRule,
  replacementChoices,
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
 * Transactions and Categorisation Rules move to `moveTo`, a Category of the
 * same kind. With `null` the Transactions become uncategorised and the Rules
 * are deleted. A Category set by a Rule then counts as never set; one set by
 * hand stays the Owner's decision. The Categories kept for merged manual
 * entries, which undoing an Import restores, move likewise.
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
        UPDATE transaction
        SET category_id = ${target},
            category_source = CASE
              WHEN ${target}::uuid IS NULL AND category_source = 'rule' THEN NULL
              ELSE category_source
            END,
            category_rule_id = CASE WHEN ${target}::uuid IS NOT NULL THEN category_rule_id END,
            updated_at = now()
        WHERE owner_id = ${ownerId} AND category_id = ${category.id}
      `
      yield* target === null
        ? sql`
            DELETE FROM categorisation_rule
            WHERE owner_id = ${ownerId} AND category_id = ${category.id}
          `
        : sql`
            UPDATE categorisation_rule SET category_id = ${target}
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

/** How many Categorisation Rules give each Category; those with none are absent. */
export const countRulesByCategory = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const rows = yield* sql<{ categoryId: CategoryId; rules: number }>`
      SELECT category_id AS "categoryId", COUNT(*)::int AS rules
      FROM categorisation_rule
      WHERE owner_id = ${ownerId}
      GROUP BY category_id
    `
    return new Map(rows.map((row) => [row.categoryId, row.rules]))
  })

export const categorySettingsOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  const categories = yield* listCategories(owner.id)
  const uses = yield* countTransactionsByCategory(owner.id)
  const rules = yield* countRulesByCategory(owner.id)
  return { categories, uses: Object.fromEntries(uses), rules: Object.fromEntries(rules) }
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
