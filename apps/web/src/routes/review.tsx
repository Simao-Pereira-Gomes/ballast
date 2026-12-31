import { createFileRoute, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import type { AccountFormDetails } from "../components/accounts/account-dialog.tsx"
import { ReviewPage } from "../components/review/review-page.tsx"
import { openAccount } from "../server/functions/accounts.ts"
import { setCategories } from "../server/functions/categories.ts"
import {
  confirmMatch,
  dismissTransferSuggestion,
  getReviewQueue,
  rejectMatch,
  transferToAccount,
} from "../server/functions/review.ts"
import { acceptProposedRule } from "../server/functions/rules.ts"
import { confirmTransfer, rejectTransfer } from "../server/functions/transfers.ts"

export const Route = createFileRoute("/review")({
  loader: () => getReviewQueue(),
  component: ReviewRoute,
})

function ReviewRoute() {
  const { items, accounts, categories } = Route.useLoaderData()
  const router = useRouter()
  const confirm = useServerFn(confirmMatch)
  const reject = useServerFn(rejectMatch)
  const categorise = useServerFn(setCategories)
  const acceptRule = useServerFn(acceptProposedRule)
  const confirmPair = useServerFn(confirmTransfer)
  const rejectPair = useServerFn(rejectTransfer)

  const toAccount = useServerFn(transferToAccount)
  const dismiss = useServerFn(dismissTransferSuggestion)
  const open = useServerFn(openAccount)

  // A suggestion that has gone (decided in another tab, or its Transactions changed) needs a fresh queue too.
  const decide =
    <Pair,>(action: (options: { data: Pair }) => Promise<{ readonly ok: boolean }>) =>
    async (pair: Pair) => {
      const result = await action({ data: pair })
      await router.invalidate()
      return result.ok ? ({ ok: true } as const) : ({ ok: false, reason: "gone" } as const)
    }

  return (
    <ReviewPage
      items={items}
      accounts={accounts}
      categories={categories}
      onCategorise={async (transactionIds, categoryId) => {
        const result = await categorise({ data: { transactionIds, categoryId } })
        await router.invalidate()
        return result
      }}
      onAcceptRule={async (details) => {
        const result = await acceptRule({ data: details })
        await router.invalidate()
        return result
      }}
      onConfirm={decide(confirm)}
      onReject={decide(reject)}
      onConfirmTransfer={decide(confirmPair)}
      onRejectTransfer={decide(rejectPair)}
      onTransferToAccount={decide(toAccount)}
      onDismissSuggestion={decide(dismiss)}
      onOpenAccount={async (details: AccountFormDetails) => {
        const result = await open({ data: details })
        if (result.ok) await router.invalidate()
        return result
      }}
    />
  )
}
