import {
  allocationStatus,
  essentialBaseline,
  operatingCashTarget,
  reserveTarget,
  totalBaseline,
} from "@ballast/core"
import type { AllocationStatus, OwnerId } from "@ballast/core"
import { Effect } from "effect"
import { listAccounts, listArchivedAccounts } from "./accounts.ts"
import { listCategories } from "./categories.ts"
import { financialProfile } from "./financial-profile.ts"
import { CurrentOwner } from "./owners.ts"
import { listAllTransactions } from "./reports.ts"
import { currentRuleSet } from "./rule-sets.ts"
import { todayInLisbon } from "./time.ts"
import { listTransfers } from "./transfers.ts"

/** The Allocation Status, or what the Owner must give before there is one. */
export type AllocationState =
  | { readonly status: "no_profile" }
  | { readonly status: "no_estimate" }
  | {
      readonly status: "ready"
      readonly allocation: AllocationStatus
      /** The Rule Set version the advice was worked out under. */
      readonly ruleSetVersion: number
    }

/**
 * The Owner's Allocation Status on `date`, worked out afresh each time.
 * Archived Accounts hold no money here, though their history still counts
 * towards both baselines.
 */
export const allocationStatusOf = (ownerId: OwnerId, date: Temporal.PlainDate) =>
  Effect.gen(function* () {
    const { profile, estimate } = yield* financialProfile(ownerId, date)
    if (profile === null) return { status: "no_profile" } satisfies AllocationState

    const active = yield* listAccounts(ownerId)
    const history = {
      transactions: yield* listAllTransactions(ownerId),
      transfers: yield* listTransfers(ownerId),
      categories: yield* listCategories(ownerId),
      instalmentAccounts: new Set(
        [...active, ...(yield* listArchivedAccounts(ownerId))]
          .filter((account) => account.repaidInInstalments)
          .map((account) => account.id),
      ),
      today: date,
    }
    const essential = essentialBaseline({ ...history, estimate: estimate?.essential ?? null })
    const total = totalBaseline({ ...history, estimate: estimate?.total ?? null })
    if (essential === null || total === null) {
      return { status: "no_estimate" } satisfies AllocationState
    }

    const ruleSet = yield* currentRuleSet(ownerId)
    return {
      status: "ready",
      ruleSetVersion: ruleSet.version,
      allocation: allocationStatus({
        ruleSet,
        accounts: active,
        operatingCash: operatingCashTarget(ruleSet, total),
        reserve: reserveTarget(ruleSet, profile, essential),
      }),
    } satisfies AllocationState
  })

export const allocationStatusOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  return yield* allocationStatusOf(owner.id, todayInLisbon())
})
