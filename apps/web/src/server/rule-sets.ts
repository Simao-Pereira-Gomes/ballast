import { RuleSet, defaultRuleSet } from "@ballast/core"
import type { OwnerId } from "@ballast/core"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/** Gives the Owner version 1, the default Rule Set, unless they already have it. */
export const ensureDefaultRuleSet = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const parameters = yield* Schema.encodeEffect(RuleSet)(defaultRuleSet).pipe(Effect.orDie)
    yield* sql`
      INSERT INTO rule_set_version (owner_id, version, parameters)
      VALUES (${ownerId}, ${parameters.version}, ${JSON.stringify(parameters)})
      ON CONFLICT (owner_id, version) DO NOTHING
    `
  })

/** The Rule Set the Owner is advised under: their newest version. */
export const currentRuleSet = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const [row] = yield* sql<{ parameters: unknown }>`
      SELECT parameters FROM rule_set_version
      WHERE owner_id = ${ownerId}
      ORDER BY version DESC
      LIMIT 1
    `
    if (row === undefined) return yield* Effect.die("The Owner has no Rule Set")
    return yield* Schema.decodeUnknownEffect(RuleSet)(row.parameters).pipe(Effect.orDie)
  })
