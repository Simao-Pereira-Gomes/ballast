import { Money } from "@ballast/core"
import type { AccountId, OwnerId } from "@ballast/core"
import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { archiveAccount, createAccount } from "../../src/server/accounts.ts"
import { saveFinancialProfile } from "../../src/server/financial-profile.ts"
import { createOwner } from "../../src/server/owners.ts"
import { allocationStatusOf } from "../../src/server/allocation.ts"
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

layer(TestDatabase)("Allocation Status", (it) => {
  it.effect("asks for the Financial Profile first", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner

      expect(yield* allocationStatusOf(owner, today)).toEqual({ status: "no_profile" })
    }),
  )

  it.effect("rests on the estimate while history is short", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      yield* saveFinancialProfile(owner, today, profile)

      expect(yield* allocationStatusOf(owner, today)).toMatchObject({
        status: "ready",
        allocation: {
          operatingCash: { target: { amount: Money.eur(180_000n), provisional: true } },
          reserve: { target: { months: 6, amount: Money.eur(720_000n), provisional: true } },
        },
      })
    }),
  )

  it.effect("asks for the estimate when it was never needed and now is", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      const current = yield* open(owner, "Current", "operating_cash")
      yield* move(owner, current.id, "2026-09-01", "outflow", "10")
      yield* saveFinancialProfile(owner, today, profile)

      expect(yield* allocationStatusOf(owner, Temporal.PlainDate.from("2026-10-15"))).toEqual({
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
      expect(yield* allocationStatusOf(owner, today)).toMatchObject({
        status: "ready",
        allocation: {
          reserve: {
            target: {
              baseline: {
                source: "history",
                months: 3,
                uncategorised: Money.eur(10_000n),
                instalments: Money.eur(20_000n),
              },
              amount: Money.eur(180_000n),
              provisional: false,
            },
          },
          // Every Expense counts here, the card's lines included.
          operatingCash: { target: { amount: Money.eur(30_000n), provisional: false } },
        },
      })
    }),
  )

  it.effect("leaves out archived Accounts and Investments", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      yield* saveFinancialProfile(owner, today, profile)
      for (const [name, role, amount] of [
        ["Current", "operating_cash", "2000"],
        ["Savings", "reserve", "500"],
        ["Old savings", "reserve", "700"],
        ["Brokerage", "investment", "900"],
      ] as const) {
        const account = yield* open(owner, name, role)
        yield* move(owner, account.id, "2026-12-01", "inflow", amount)
        if (name === "Old savings") yield* archiveAccount(owner, account.id)
      }

      expect(yield* allocationStatusOf(owner, today)).toMatchObject({
        status: "ready",
        allocation: {
          operatingCash: { current: Money.eur(200_000n), accounts: [{ name: "Current" }] },
          reserve: {
            current: Money.eur(70_000n),
            aboveOperatingCash: Money.eur(20_000n),
            accounts: [{ name: "Savings" }],
          },
          surplus: Money.eur(0n),
        },
      })
    }),
  )

  it.effect("puts Reserve money above the Starter Reserve towards active High-Interest Debt", () =>
    Effect.gen(function* () {
      const owner = yield* createOwner
      yield* saveFinancialProfile(owner, today, profile)
      const savings = yield* open(owner, "Savings", "reserve")
      yield* move(owner, savings.id, "2026-12-01", "inflow", "5000")
      for (const [name, interestRate, paidInFull] of [
        ["Loan", "12", undefined],
        ["Card", "20", "on"],
        ["Old loan", "15", undefined],
      ] as const) {
        const debt = yield* createAccount(owner, {
          name,
          role: "liability",
          currency: "EUR",
          interestRate,
          paidInFull,
        })
        yield* move(owner, debt.id, "2026-12-01", "outflow", "2000")
        if (name === "Old loan") yield* archiveAccount(owner, debt.id)
      }

      // A Starter Reserve of one month of 1 200.
      expect(yield* allocationStatusOf(owner, today)).toMatchObject({
        status: "ready",
        allocation: {
          starterReserve: { current: Money.eur(120_000n), gap: Money.eur(0n) },
          highInterestDebt: {
            owed: Money.eur(200_000n),
            payable: Money.eur(200_000n),
            accounts: [{ name: "Loan" }],
          },
          reserve: { current: Money.eur(300_000n) },
        },
      })
    }),
  )
})
