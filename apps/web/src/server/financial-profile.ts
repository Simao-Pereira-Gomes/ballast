import { EmploymentType, Money, decodeFinancialProfileForm, hasEnoughHistory } from "@ballast/core"
import type { BaselineEstimate, FinancialProfile, OwnerId } from "@ballast/core"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { CurrentOwner } from "./owners.ts"
import { todayInLisbon } from "./time.ts"

const ProfileRow = Schema.Struct({
  birthDate: Schema.String,
  employmentType: EmploymentType,
  dependents: Schema.Number,
  householdIncomes: Schema.Number,
  adjustmentMonths: Schema.Number,
  essentialCents: Schema.NullOr(Schema.BigIntFromString),
  totalCents: Schema.NullOr(Schema.BigIntFromString),
})

/** Whether the Owner's history is still too short to do without their estimate. */
const needsEstimate = (ownerId: OwnerId, date: Temporal.PlainDate) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const [row] = yield* sql<{ earliest: string | null }>`
      SELECT min(date)::text AS earliest FROM transaction WHERE owner_id = ${ownerId}
    `
    const earliest = row?.earliest ?? null
    return !hasEnoughHistory(earliest === null ? null : Temporal.PlainDate.from(earliest), date)
  })

const storedProfile = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const [row] = yield* Schema.decodeUnknownEffect(Schema.Array(ProfileRow))(
      yield* sql`
        SELECT birth_date::text AS "birthDate", employment_type AS "employmentType", dependents,
               household_incomes AS "householdIncomes", adjustment_months AS "adjustmentMonths",
               essential_estimate_cents::text AS "essentialCents",
               total_estimate_cents::text AS "totalCents"
        FROM financial_profile
        WHERE owner_id = ${ownerId}
      `,
    ).pipe(Effect.orDie)
    if (row === undefined) return { profile: null, estimate: null }
    const { essentialCents, totalCents, birthDate, ...rest } = row
    const profile: FinancialProfile = { ...rest, birthDate: Temporal.PlainDate.from(birthDate) }
    const estimate: BaselineEstimate | null =
      essentialCents === null || totalCents === null
        ? null
        : { essential: Money.eur(essentialCents), total: Money.eur(totalCents) }
    return { profile, estimate }
  })

/**
 * The Owner's Financial Profile and estimate, either of them `null` while not
 * given, and whether an estimate is still asked for on `date`.
 */
export const financialProfile = (ownerId: OwnerId, date: Temporal.PlainDate) =>
  Effect.gen(function* () {
    return {
      ...(yield* storedProfile(ownerId)),
      needsEstimate: yield* needsEstimate(ownerId, date),
    }
  })

/**
 * Saves the Owner's Financial Profile over the last one, with their estimate
 * if one is asked for on `date`; an estimate already saved is otherwise kept.
 * Fails with `InvalidFinancialProfile` when something is wrong.
 */
export const saveFinancialProfile = (ownerId: OwnerId, date: Temporal.PlainDate, input: unknown) =>
  Effect.gen(function* () {
    const { profile, estimate } = yield* Effect.fromResult(
      decodeFinancialProfileForm(input, {
        today: date,
        needsEstimate: yield* needsEstimate(ownerId, date),
      }),
    )
    const essential = estimate?.essential.cents.toString() ?? null
    const total = estimate?.total.cents.toString() ?? null
    const sql = yield* SqlClient
    yield* sql`
      INSERT INTO financial_profile (owner_id, birth_date, employment_type, dependents,
        household_incomes, adjustment_months, essential_estimate_cents, total_estimate_cents)
      VALUES (${ownerId}, ${profile.birthDate.toString()}, ${profile.employmentType},
        ${profile.dependents}, ${profile.householdIncomes}, ${profile.adjustmentMonths},
        ${essential}, ${total})
      ON CONFLICT (owner_id) DO UPDATE SET
        birth_date = EXCLUDED.birth_date,
        employment_type = EXCLUDED.employment_type,
        dependents = EXCLUDED.dependents,
        household_incomes = EXCLUDED.household_incomes,
        adjustment_months = EXCLUDED.adjustment_months,
        essential_estimate_cents = COALESCE(EXCLUDED.essential_estimate_cents,
          financial_profile.essential_estimate_cents),
        total_estimate_cents = COALESCE(EXCLUDED.total_estimate_cents,
          financial_profile.total_estimate_cents),
        updated_at = now()
    `
  })

export const financialProfileOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  return yield* financialProfile(owner.id, todayInLisbon())
})

export const saveFinancialProfileForCurrentOwner = (input: unknown) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* saveFinancialProfile(owner.id, todayInLisbon(), input)
  })
