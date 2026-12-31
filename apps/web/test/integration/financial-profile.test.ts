import { InvalidFinancialProfile, Money } from "@ballast/core"
import type { OwnerId } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { createAccount } from "../../src/server/accounts.ts"
import { financialProfile, saveFinancialProfile } from "../../src/server/financial-profile.ts"
import { createOwner } from "../../src/server/owners.ts"
import { addManualTransaction } from "../../src/server/transactions.ts"
import { TestDatabase } from "./database.ts"

const today = Temporal.PlainDate.from("2026-12-31")

const details = {
  birthDate: "1990-05-20",
  employmentType: "permanent",
  dependents: "1",
  householdIncomes: "2",
  adjustmentMonths: "2",
}

const estimate = { essential: "1200", total: "1800" }

const spentOn = (owner: OwnerId, date: string) =>
  Effect.gen(function* () {
    const account = yield* createAccount(owner, {
      name: "Current",
      role: "operating_cash",
      currency: "EUR",
    })
    yield* addManualTransaction(owner, account.id, {
      date,
      amount: "10",
      direction: "outflow",
      description: "Coffee",
    })
  })

layer(TestDatabase)("Financial Profile", (it) => {
  it.effect("has no profile at first, and asks for an estimate", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner

      expect(yield* financialProfile(owner, today)).toEqual({
        profile: null,
        estimate: null,
        needsEstimate: true,
      })
    }),
  )

  it.effect("saves the profile and estimate, and overwrites them", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      yield* saveFinancialProfile(owner, today, { ...details, ...estimate })
      yield* saveFinancialProfile(owner, today, {
        ...details,
        ...estimate,
        employmentType: "self_employed",
        total: "2000",
      })

      expect(yield* financialProfile(owner, today)).toEqual({
        profile: {
          birthDate: Temporal.PlainDate.from("1990-05-20"),
          employmentType: "self_employed",
          dependents: 1,
          householdIncomes: 2,
          adjustmentMonths: 2,
        },
        estimate: { essential: Money.eur(120_000n), total: Money.eur(200_000n) },
        needsEstimate: true,
      })
    }),
  )

  it.effect("keeps the estimate once history is long enough to stop asking", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      yield* saveFinancialProfile(owner, today, { ...details, ...estimate })
      yield* spentOn(owner, "2026-09-01")
      yield* saveFinancialProfile(owner, today, { ...details, dependents: "3" })

      expect(yield* financialProfile(owner, today)).toMatchObject({
        profile: { dependents: 3 },
        estimate: { essential: Money.eur(120_000n), total: Money.eur(180_000n) },
        needsEstimate: false,
      })
    }),
  )

  it.effect("saves nothing when something is wrong", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner

      const error = yield* Effect.flip(saveFinancialProfile(owner, today, details))

      expect(error).toBeInstanceOf(InvalidFinancialProfile)
      expect((yield* financialProfile(owner, today)).profile).toBeNull()
    }),
  )

  it.effect("keeps each Owner's profile and history apart", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const other = yield* createOwner
      yield* saveFinancialProfile(owner, today, { ...details, ...estimate })
      yield* spentOn(owner, "2026-01-01")

      expect(yield* financialProfile(other, today)).toEqual({
        profile: null,
        estimate: null,
        needsEstimate: true,
      })
    }),
  )
})
