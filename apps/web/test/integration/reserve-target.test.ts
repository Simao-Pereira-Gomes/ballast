import { Money } from "@ballast/core"
import type { AccountId, OwnerId } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { createAccount } from "../../src/server/accounts.ts"
import { saveFinancialProfile } from "../../src/server/financial-profile.ts"
import { createOwner } from "../../src/server/owners.ts"
import { reserveTargetOf } from "../../src/server/reserve-target.ts"
import { addManualTransaction } from "../../src/server/transactions.ts"
import { linkTransfer } from "../../src/server/transfers.ts"
import { TestDatabase } from "./database.ts"

const today = Temporal.PlainDate.from("2026-12-31")

const profile = {
  birthDate: "1990-05-20",
  employmentType: "permanent",
  dependents: "0",
  householdIncomes: "1",
  adjustmentMonths: "0",
  essential: "1200",
  total: "1800",
}

const open = (owner: OwnerId, name: string, role: string, repaidInInstalments?: "on") =>
  createAccount(owner, { name, role, currency: "EUR", repaidInInstalments })

const move = (
  owner: OwnerId,
  accountId: AccountId,
  date: string,
  direction: "inflow" | "outflow",
  amount: string,
) => addManualTransaction(owner, accountId, { date, amount, direction, description: "line" })

layer(TestDatabase)("Reserve Target", (it) => {
  it.effect("asks for the Financial Profile first", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner

      expect(yield* reserveTargetOf(owner, today)).toEqual({ status: "no_profile" })
    }),
  )

  it.effect("rests on the estimate while history is short", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      yield* saveFinancialProfile(owner, today, profile)

      expect(yield* reserveTargetOf(owner, today)).toMatchObject({
        status: "ready",
        target: { months: 7, amount: Money.eur(840_000n), provisional: true },
      })
    }),
  )

  it.effect("asks for the estimate when it was never needed and now is", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const current = yield* open(owner, "Current", "operating_cash")
      yield* move(owner, current.id, "2026-09-01", "outflow", "10")
      yield* saveFinancialProfile(owner, today, profile)

      expect(yield* reserveTargetOf(owner, Temporal.PlainDate.from("2026-10-15"))).toEqual({
        status: "no_estimate",
      })
    }),
  )

  it.effect("averages history, loan instalments included and card payments not", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      yield* saveFinancialProfile(owner, today, profile)
      const current = yield* open(owner, "Current", "operating_cash")
      const loan = yield* open(owner, "Mortgage", "liability", "on")
      const card = yield* open(owner, "Card", "liability")
      yield* move(owner, current.id, "2026-09-01", "outflow", "300")
      for (const [destination, amount] of [
        [loan, "600"],
        [card, "150"],
      ] as const) {
        const out = yield* move(owner, current.id, "2026-10-01", "outflow", amount)
        const into = yield* move(owner, destination.id, "2026-10-01", "inflow", amount)
        yield* linkTransfer(owner, out.id, into.id)
      }

      // Over September to November: 300 uncategorised and 600 of instalments.
      expect(yield* reserveTargetOf(owner, today)).toMatchObject({
        status: "ready",
        target: {
          baseline: {
            source: "history",
            months: 3,
            uncategorised: Money.eur(10_000n),
            instalments: Money.eur(20_000n),
          },
          amount: Money.eur(210_000n),
          provisional: false,
        },
      })
    }),
  )
})
