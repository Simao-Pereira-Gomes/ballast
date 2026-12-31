import { defaultRuleSet } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { expect } from "vitest"
import { createOwner } from "../../src/server/owners.ts"
import { currentRuleSet, ensureDefaultRuleSet } from "../../src/server/rule-sets.ts"
import { TestDatabase } from "./database.ts"

layer(TestDatabase)("Rule Set", (it) => {
  it.effect("gives a new Owner version 1", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner

      expect(yield* currentRuleSet(owner)).toEqual(defaultRuleSet)
    }),
  )

  it.effect("keeps one copy for each Owner, however often it is ensured", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const other = yield* createOwner
      yield* ensureDefaultRuleSet(owner)

      const sql = yield* SqlClient
      const rows = yield* sql`
        SELECT owner_id AS "ownerId", version FROM rule_set_version
        WHERE owner_id IN ${sql.in([owner, other])}
      `
      expect(rows).toHaveLength(2)
    }),
  )

  it.effect("advises each Owner under their own newest version", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const other = yield* createOwner
      const sql = yield* SqlClient
      yield* sql`
        INSERT INTO rule_set_version (owner_id, version, parameters)
        SELECT owner_id, 2,
               jsonb_set(jsonb_set(parameters, '{version}', '2'), '{operatingCashMonths}', '2')
        FROM rule_set_version
        WHERE owner_id = ${owner}
      `

      expect(yield* currentRuleSet(owner)).toMatchObject({ version: 2, operatingCashMonths: 2 })
      expect(yield* currentRuleSet(other)).toEqual(defaultRuleSet)
    }),
  )

  it.effect("never lets a stored version be changed or removed", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const sql = yield* SqlClient

      yield* Effect.flip(sql`UPDATE rule_set_version SET version = 2 WHERE owner_id = ${owner}`)
      yield* Effect.flip(sql`DELETE FROM rule_set_version WHERE owner_id = ${owner}`)

      expect(yield* currentRuleSet(owner)).toEqual(defaultRuleSet)
    }),
  )
})
