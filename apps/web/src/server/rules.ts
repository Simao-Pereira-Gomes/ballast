import {
  CategoryId,
  CategoryUnavailable,
  OwnerId,
  RuleId,
  RuleNotFound,
  decodeRuleDetails,
} from "@ballast/core"
import type { CategorisationRule } from "@ballast/core"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { listCategories } from "./categories.ts"
import { CurrentOwner } from "./owners.ts"

const RuleRow = Schema.Struct({
  id: RuleId,
  ownerId: OwnerId,
  pattern: Schema.String,
  categoryId: CategoryId,
})

const ruleColumns = `id, owner_id AS "ownerId", pattern, category_id AS "categoryId"`

const decodeRules = (rows: unknown) =>
  Schema.decodeUnknownEffect(Schema.Array(RuleRow))(rows).pipe(Effect.orDie)

/** The Owner's Categorisation Rules, in priority order. */
export const listRules = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const rules: readonly CategorisationRule[] = yield* decodeRules(
      yield* sql`
        SELECT ${sql.literal(ruleColumns)} FROM categorisation_rule
        WHERE owner_id = ${ownerId}
        ORDER BY position, created_at, id
      `,
    )
    return rules
  })

const asRuleId = (ruleId: string) =>
  Effect.fromOption(Schema.decodeUnknownOption(RuleId)(ruleId)).pipe(
    Effect.mapError(() => new RuleNotFound({ ruleId })),
  )

/** The checked details, with a Category that is the Owner's own. */
const checkedDetails = (ownerId: OwnerId, input: unknown) =>
  Effect.gen(function* () {
    const details = yield* Effect.fromResult(decodeRuleDetails(input))
    const categories = yield* listCategories(ownerId)
    if (!categories.some((category) => category.id === details.categoryId)) {
      return yield* new CategoryUnavailable({ categoryId: details.categoryId })
    }
    return details
  })

const insertRule = (ownerId: OwnerId, input: unknown, priority: "first" | "last") =>
  Effect.gen(function* () {
    const { pattern, categoryId } = yield* checkedDetails(ownerId, input)
    const sql = yield* SqlClient
    const position =
      priority === "first"
        ? sql`coalesce(min(position), 1) - 1`
        : sql`coalesce(max(position), 0) + 1`
    const [rule] = yield* decodeRules(
      yield* sql`
        INSERT INTO categorisation_rule (owner_id, pattern, category_id, position)
        SELECT ${ownerId}, ${pattern}, ${categoryId}, ${position}
        FROM categorisation_rule WHERE owner_id = ${ownerId}
        RETURNING ${sql.literal(ruleColumns)}
      `,
    )
    if (rule === undefined) return yield* Effect.die("INSERT … RETURNING gave no row")
    return rule
  })

/** Adds a Rule below the Owner's others, so it has the lowest priority. */
export const createRule = (ownerId: OwnerId, input: unknown) => insertRule(ownerId, input, "last")

/**
 * Creates the Rule the Owner accepted after a categorisation by hand, above
 * their others. It doesn't change past lines.
 */
export const acceptRule = (ownerId: OwnerId, input: unknown) => insertRule(ownerId, input, "first")

/**
 * Changes what a Rule looks for or the Category it gives. Transactions it has
 * already categorised keep theirs.
 */
export const editRule = (ownerId: OwnerId, ruleId: string, input: unknown) =>
  Effect.gen(function* () {
    const id = yield* asRuleId(ruleId)
    const { pattern, categoryId } = yield* checkedDetails(ownerId, input)
    const sql = yield* SqlClient
    const changed = yield* sql`
      UPDATE categorisation_rule SET pattern = ${pattern}, category_id = ${categoryId}
      WHERE owner_id = ${ownerId} AND id = ${id}
      RETURNING id
    `
    if (changed.length === 0) yield* new RuleNotFound({ ruleId })
  })

/** Swaps a Rule with its neighbour in priority; at either end nothing moves. */
export const moveRule = (ownerId: OwnerId, ruleId: string, direction: "up" | "down") =>
  Effect.gen(function* () {
    const id = yield* asRuleId(ruleId)
    const sql = yield* SqlClient
    yield* sql
      .withTransaction(
        Effect.gen(function* () {
          yield* sql`SELECT id FROM categorisation_rule WHERE owner_id = ${ownerId} FOR UPDATE`
          const order = (yield* listRules(ownerId)).map((rule) => rule.id)
          const from = order.indexOf(id)
          if (from === -1) yield* new RuleNotFound({ ruleId })
          const to = direction === "up" ? from - 1 : from + 1
          // At either end there is no neighbour, and the order stays as it is.
          if (to >= 0 && to < order.length) {
            order.splice(from, 1)
            order.splice(to, 0, id)
          }
          for (const [index, moved] of order.entries()) {
            yield* sql`
              UPDATE categorisation_rule SET position = ${index + 1}
              WHERE owner_id = ${ownerId} AND id = ${moved}
            `
          }
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die))
  })

/** Deletes a Rule. Transactions it categorised keep their Category. */
export const deleteRule = (ownerId: OwnerId, ruleId: string) =>
  Effect.gen(function* () {
    const id = yield* asRuleId(ruleId)
    const sql = yield* SqlClient
    const deleted = yield* sql`
      DELETE FROM categorisation_rule WHERE owner_id = ${ownerId} AND id = ${id} RETURNING id
    `
    if (deleted.length === 0) yield* new RuleNotFound({ ruleId })
  })

/** The current Owner's Rules, with the Categories they can give. */
export const rulesPageOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  const rules = yield* listRules(owner.id)
  const categories = yield* listCategories(owner.id)
  return { rules, categories }
})

export const createRuleForCurrentOwner = (input: unknown) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* createRule(owner.id, input)
  })

export const acceptRuleForCurrentOwner = (input: unknown) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* acceptRule(owner.id, input)
  })

export const editRuleForCurrentOwner = (ruleId: string, input: unknown) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* editRule(owner.id, ruleId, input)
  })

export const moveRuleForCurrentOwner = (ruleId: string, direction: "up" | "down") =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* moveRule(owner.id, ruleId, direction)
  })

export const deleteRuleForCurrentOwner = (ruleId: string) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* deleteRule(owner.id, ruleId)
  })
