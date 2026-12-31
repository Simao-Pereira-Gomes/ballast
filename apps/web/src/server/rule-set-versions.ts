/**
 * The Owner's Rule Set versions: listing, saving and restoring them. Apart from
 * rule-sets.ts, which creating an Owner depends on.
 */
import { RuleSet, StaleRuleSet, decodeRuleSetForm, nextVersion } from "@ballast/core"
import type { OwnerId } from "@ballast/core"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { CurrentOwner } from "./owners.ts"
import { currentRuleSet } from "./rule-sets.ts"
import { timeZone } from "./time.ts"

export interface RuleSetVersion {
  readonly ruleSet: RuleSet
  /** The day it was saved, in the Owner's time zone. */
  readonly createdOn: Temporal.PlainDate
}

/** Every version the Owner has had, newest first. */
export const ruleSetVersions = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const rows = yield* sql<{ parameters: unknown; createdAt: Date }>`
      SELECT parameters, created_at AS "createdAt" FROM rule_set_version
      WHERE owner_id = ${ownerId}
      ORDER BY version DESC
    `
    return yield* Effect.forEach(rows, ({ parameters, createdAt }) =>
      Schema.decodeUnknownEffect(RuleSet)(parameters).pipe(
        Effect.orDie,
        Effect.map((ruleSet): RuleSetVersion => ({
          ruleSet,
          createdOn: Temporal.Instant.fromEpochMilliseconds(createdAt.getTime())
            .toZonedDateTimeISO(timeZone)
            .toPlainDate(),
        })),
      ),
    )
  })

/**
 * Stores `values` as the version after the one numbered `basedOn`, unless they
 * change nothing. Fails with `StaleRuleSet` when that is no longer the current
 * one. Returns the version the Owner is now advised under.
 */
const addVersion = (ownerId: OwnerId, basedOn: number, values: (current: RuleSet) => RuleSet) =>
  Effect.gen(function* () {
    const current = yield* currentRuleSet(ownerId)
    if (current.version !== basedOn) return yield* new StaleRuleSet()
    const next = nextVersion(current, values(current))
    if (next === null) return current

    const sql = yield* SqlClient
    const parameters = yield* Schema.encodeEffect(RuleSet)(next).pipe(Effect.orDie)
    // Another save may have taken the number since it was read.
    const [added] = yield* sql`
      INSERT INTO rule_set_version (owner_id, version, parameters)
      VALUES (${ownerId}, ${next.version}, ${JSON.stringify(parameters)})
      ON CONFLICT (owner_id, version) DO NOTHING
      RETURNING version
    `
    if (added === undefined) return yield* new StaleRuleSet()
    return next
  })

/** Saves what the Rule Set form submitted over the version `basedOn`. */
export const saveRuleSet = (ownerId: OwnerId, basedOn: number, input: unknown) =>
  Effect.gen(function* () {
    const current = yield* currentRuleSet(ownerId)
    const values = yield* Effect.fromResult(decodeRuleSetForm(input, current))
    return yield* addVersion(ownerId, basedOn, () => values)
  })

/** Makes an earlier version's values current again, as a new version. */
export const restoreRuleSet = (ownerId: OwnerId, basedOn: number, version: number) =>
  Effect.gen(function* () {
    const versions = yield* ruleSetVersions(ownerId)
    const earlier = versions.find(({ ruleSet }) => ruleSet.version === version)
    if (earlier === undefined) return yield* Effect.die(`No Rule Set version ${version}`)
    return yield* addVersion(ownerId, basedOn, () => earlier.ruleSet)
  })

export const ruleSetVersionsOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  return yield* ruleSetVersions(owner.id)
})

export const saveRuleSetForCurrentOwner = (basedOn: number, input: unknown) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    return yield* saveRuleSet(owner.id, basedOn, input)
  })

export const restoreRuleSetForCurrentOwner = (basedOn: number, version: number) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    return yield* restoreRuleSet(owner.id, basedOn, version)
  })
