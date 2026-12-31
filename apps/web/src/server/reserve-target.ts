import { essentialBaseline, reserveTarget } from "@ballast/core"
import type { OwnerId, ReserveTarget } from "@ballast/core"
import { Effect } from "effect"
import { listAccounts, listArchivedAccounts } from "./accounts.ts"
import { listCategories } from "./categories.ts"
import { financialProfile } from "./financial-profile.ts"
import { CurrentOwner } from "./owners.ts"
import { listAllTransactions } from "./reports.ts"
import { currentRuleSet } from "./rule-sets.ts"
import { todayInLisbon } from "./time.ts"
import { listTransfers } from "./transfers.ts"

/** The Reserve Target, or what the Owner must give before there is one. */
export type ReserveTargetState =
  | { readonly status: "no_profile" }
  | { readonly status: "no_estimate" }
  | { readonly status: "ready"; readonly target: ReserveTarget }

/**
 * The Owner's Reserve Target on `date`, or what they must give first. Archived
 * Accounts' history still counts towards the Essential Baseline.
 */
export const reserveTargetOf = (ownerId: OwnerId, date: Temporal.PlainDate) =>
  Effect.gen(function* () {
    const { profile, estimate } = yield* financialProfile(ownerId, date)
    if (profile === null) return { status: "no_profile" } satisfies ReserveTargetState

    const accounts = [...(yield* listAccounts(ownerId)), ...(yield* listArchivedAccounts(ownerId))]
    const baseline = essentialBaseline({
      transactions: yield* listAllTransactions(ownerId),
      transfers: yield* listTransfers(ownerId),
      categories: yield* listCategories(ownerId),
      instalmentAccounts: new Set(
        accounts.filter((account) => account.repaidInInstalments).map((account) => account.id),
      ),
      estimate: estimate?.essential ?? null,
      today: date,
    })
    if (baseline === null) return { status: "no_estimate" } satisfies ReserveTargetState

    return {
      status: "ready",
      target: reserveTarget(yield* currentRuleSet(ownerId), profile, baseline),
    } satisfies ReserveTargetState
  })

export const reserveTargetOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  return yield* reserveTargetOf(owner.id, todayInLisbon())
})
