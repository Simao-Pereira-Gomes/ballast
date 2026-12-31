import { defaultRuleSet, ruleSetFields, ruleSetValue } from "@ballast/core"
import type { RuleSet } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { allocationStatusOf } from "../../src/server/allocation.ts"
import { saveFinancialProfile } from "../../src/server/financial-profile.ts"
import { createOwner } from "../../src/server/owners.ts"
import { restoreRuleSet, ruleSetVersions, saveRuleSet } from "../../src/server/rule-set-versions.ts"
import { TestDatabase } from "./database.ts"

const today = Temporal.PlainDate.from("2026-12-31")

const form = (from: RuleSet, changes: Record<string, string>) => ({
  ...Object.fromEntries(
    ruleSetFields.map((field) => {
      const value = ruleSetValue(from, field)
      return [field.name, field.kind === "count" ? `${value}` : `${value / 100}`]
    }),
  ),
  ...changes,
})

const eightMonths = form(defaultRuleSet, { "reserveMonths.base": "8" })

const versionsOf = <E, R>(versions: Effect.Effect<readonly { ruleSet: RuleSet }[], E, R>) =>
  Effect.map(versions, (all) =>
    all.map(({ ruleSet }) => [ruleSet.version, ruleSet.reserveMonths.base]),
  )

layer(TestDatabase)("Rule Set versions", (it) => {
  it.effect("keeps earlier versions and advises under the newest", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      yield* saveFinancialProfile(owner, today, {
        birthDate: "1990-05-20",
        employmentType: "permanent",
        dependents: "0",
        householdIncomes: "1",
        adjustmentMonths: "0",
        essential: "1000",
        total: "1500",
      })

      yield* saveRuleSet(owner, 1, eightMonths)

      expect(yield* versionsOf(ruleSetVersions(owner))).toEqual([
        [2, 8],
        [1, 6],
      ])
      expect(yield* allocationStatusOf(owner, today)).toMatchObject({
        ruleSetVersion: 2,
        allocation: { reserve: { target: { months: 8 } } },
      })
    }),
  )

  it.effect("adds nothing when nothing changes", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner

      yield* saveRuleSet(owner, 1, form(defaultRuleSet, {}))

      expect(yield* versionsOf(ruleSetVersions(owner))).toEqual([[1, 6]])
    }),
  )

  it.effect("refuses a save over a version that is no longer current", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      yield* saveRuleSet(owner, 1, eightMonths)

      const error = yield* Effect.flip(
        saveRuleSet(owner, 1, form(defaultRuleSet, { "reserveMonths.base": "9" })),
      )

      expect(error._tag).toBe("StaleRuleSet")
      expect(yield* versionsOf(ruleSetVersions(owner))).toHaveLength(2)
    }),
  )

  it.effect("restores an earlier version as a new one", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      yield* saveRuleSet(owner, 1, eightMonths)

      yield* restoreRuleSet(owner, 2, 1)

      expect(yield* versionsOf(ruleSetVersions(owner))).toEqual([
        [3, 6],
        [2, 8],
        [1, 6],
      ])
    }),
  )
})
