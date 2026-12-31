import { directionOf } from "@ballast/core"
import { Inbox } from "lucide-react"
import type { Category, CategoryId, RuleDetails } from "@ballast/core"
import { useRef, useState } from "react"
import type { AccountFormDetails, AccountOutcome } from "@/components/accounts/account-dialog.tsx"
import { RuleOffer } from "@/components/rules/rule-offer.tsx"
import type { CategoriseOutcome } from "@/components/rules/rule-offer.tsx"
import type { RuleOutcome } from "@/components/rules/rule-dialog.tsx"
import type { RuleFormDetails } from "@/server/functions/rules.ts"
import { CompactEmpty } from "@/components/shell/compact-empty.tsx"
import { Button } from "@/components/ui/button.tsx"
import { m } from "@/paraglide/messages.js"
import type { ReviewItem } from "@/server/functions/review.ts"
import { formatDay, formatMoney } from "@/ui/format.ts"
import { UncategorisedLines } from "./uncategorised-lines.tsx"

/** What deciding a suggestion can come back with: it worked, or it was no longer there. */
export type DecisionOutcome =
  { readonly ok: true } | { readonly ok: false; readonly reason: "gone" }

interface Pair {
  readonly manualId: string
  readonly importedId: string
}

interface TransferLegs {
  readonly outflowId: string
  readonly inflowId: string
}

/**
 * The Review Queue: everything awaiting the Owner, one section per kind of
 * item. Suggested Matches are grouped by Account, each showing the Owner's
 * entry beside the bank's line with Confirm and Reject; suggested Transfers,
 * each with its two sides, lines like one marked as a Transfer, and
 * uncategorised lines follow.
 */
export function ReviewPage({
  items,
  accounts,
  categories,
  onCategorise,
  onAcceptRule,
  onConfirm,
  onReject,
  onConfirmTransfer,
  onRejectTransfer,
  onTransferToAccount,
  onDismissSuggestion,
  onOpenAccount,
}: Readonly<{
  items: readonly ReviewItem[]
  accounts: readonly { id: string; name: string }[]
  categories: readonly Category[]
  onCategorise: (
    transactionIds: readonly string[],
    categoryId: CategoryId | null,
  ) => Promise<CategoriseOutcome>
  onAcceptRule: (details: RuleFormDetails) => Promise<RuleOutcome>
  onConfirm: (pair: Pair) => Promise<DecisionOutcome>
  onReject: (pair: Pair) => Promise<DecisionOutcome>
  onConfirmTransfer: (legs: TransferLegs) => Promise<DecisionOutcome>
  onRejectTransfer: (legs: TransferLegs) => Promise<DecisionOutcome>
  onTransferToAccount: (choice: {
    transactionId: string
    accountId: string
  }) => Promise<DecisionOutcome>
  onDismissSuggestion: (line: { transactionId: string }) => Promise<DecisionOutcome>
  onOpenAccount: (
    details: AccountFormDetails,
  ) => Promise<AccountOutcome & { readonly value?: { readonly id: string } }>
}>) {
  const [busy, setBusy] = useState<string | undefined>()
  const [gone, setGone] = useState(false)
  const [ruleOffer, setRuleOffer] = useState<RuleDetails | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  async function decide(key: string, action: () => Promise<DecisionOutcome>) {
    setBusy(key)
    setGone(false)
    try {
      const outcome = await action()
      if (!outcome.ok) setGone(true)
    } finally {
      setBusy(undefined)
    }
  }

  const matches = items.filter((item) => item.kind === "match")
  const transfers = items.filter((item) => item.kind === "transfer")
  const known = items.filter((item) => item.kind === "transfer_to_account")
  const accountName = (id: string) => accounts.find((account) => account.id === id)?.name ?? ""
  const uncategorised = items.filter((item) => item.kind === "uncategorised")
  const groups = accounts
    .map((account) => ({ account, items: matches.filter((item) => item.accountId === account.id) }))
    .filter((group) => group.items.length > 0)

  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-6 pb-28 md:pt-10">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-black tracking-tight outline-none">
        {m.review_title()}
      </h1>
      {gone && (
        <p
          role="alert"
          className="mt-4 rounded-2xl bg-secondary px-5 py-3 text-sm text-secondary-foreground"
        >
          {m.review_match_gone()}
        </p>
      )}
      {items.length === 0 ? (
        <div className="mt-6">
          <CompactEmpty
            icon={<Inbox className="size-5" aria-hidden />}
            title={m.review_empty_title()}
            body={m.review_empty_body()}
          />
        </div>
      ) : (
        <>
          {groups.length > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">{m.review_matches_intro()}</p>
          )}
          {groups.map(({ account, items: groupItems }) => (
            <section key={account.id} className="mt-8" aria-labelledby={`review-${account.id}`}>
              <h2 id={`review-${account.id}`} className="text-lg font-semibold">
                {account.name}
              </h2>
              <ul className="mt-3 space-y-3">
                {groupItems.map((item) => {
                  const key = `${item.manual.id}:${item.imported.id}`
                  return (
                    <li key={key} className="rounded-3xl bg-card p-5 shadow-sm">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Side
                          label={m.review_match_manual()}
                          description={item.manual.description}
                          date={formatDay(item.manual.date)}
                          amount={formatMoney(item.manual.amount)}
                        />
                        <Side
                          label={m.review_match_bank()}
                          description={item.imported.description}
                          date={formatDay(item.imported.date)}
                          amount={formatMoney(item.imported.amount)}
                        />
                      </div>
                      <p className="mt-3 text-sm text-muted-foreground">
                        {daysApart(item.daysApart)} {m.review_match_keeps()}
                      </p>
                      <div className="mt-4 flex flex-wrap gap-3">
                        <Button
                          disabled={busy !== undefined}
                          onClick={() =>
                            void decide(key, () =>
                              onConfirm({
                                manualId: item.manual.id,
                                importedId: item.imported.id,
                              }),
                            )
                          }
                        >
                          {m.review_match_confirm()}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busy !== undefined}
                          onClick={() =>
                            void decide(key, () =>
                              onReject({
                                manualId: item.manual.id,
                                importedId: item.imported.id,
                              }),
                            )
                          }
                        >
                          {m.review_match_reject()}
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {transfers.length > 0 && (
            <section className="mt-8" aria-labelledby="review-transfers">
              <h2 id="review-transfers" className="text-lg font-semibold">
                {m.review_transfers_title()}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{m.review_transfers_intro()}</p>
              <ul className="mt-3 space-y-3">
                {transfers.map((item) => {
                  const key = `${item.outflow.id}:${item.inflow.id}`
                  const legs = { outflowId: item.outflow.id, inflowId: item.inflow.id }
                  return (
                    <li key={key} className="rounded-3xl bg-card p-5 shadow-sm">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Side
                          label={m.transfer_from({ account: accountName(item.outflow.accountId) })}
                          description={item.outflow.description}
                          date={formatDay(item.outflow.date)}
                          amount={formatMoney(item.outflow.amount)}
                        />
                        <Side
                          label={m.transfer_to({ account: accountName(item.inflow.accountId) })}
                          description={item.inflow.description}
                          date={formatDay(item.inflow.date)}
                          amount={formatMoney(item.inflow.amount)}
                        />
                      </div>
                      <p className="mt-3 text-sm text-muted-foreground">
                        {daysApart(item.daysApart)}
                      </p>
                      <div className="mt-4 flex flex-wrap gap-3">
                        <Button
                          disabled={busy !== undefined}
                          onClick={() => void decide(key, () => onConfirmTransfer(legs))}
                        >
                          {m.review_transfer_confirm()}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busy !== undefined}
                          onClick={() => void decide(key, () => onRejectTransfer(legs))}
                        >
                          {m.review_transfer_reject()}
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
          {known.length > 0 && (
            <section className="mt-8" aria-labelledby="review-known-transfers">
              <h2 id="review-known-transfers" className="text-lg font-semibold">
                {m.review_known_transfers_title()}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {m.review_known_transfers_intro()}
              </p>
              <ul className="mt-3 space-y-3">
                {known.map(({ transaction, counterpartId }) => {
                  const label =
                    directionOf(transaction) === "outflow" ? m.transfer_to : m.transfer_from
                  return (
                    <li key={transaction.id} className="rounded-3xl bg-card p-5 shadow-sm">
                      <Side
                        label={label({ account: accountName(counterpartId) })}
                        description={transaction.description}
                        date={`${formatDay(transaction.date)} · ${accountName(transaction.accountId)}`}
                        amount={formatMoney(transaction.amount)}
                      />
                      <div className="mt-4 flex flex-wrap gap-3">
                        <Button
                          disabled={busy !== undefined}
                          onClick={() =>
                            void decide(transaction.id, () =>
                              onTransferToAccount({
                                transactionId: transaction.id,
                                accountId: counterpartId,
                              }),
                            )
                          }
                        >
                          {m.review_transfer_confirm()}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busy !== undefined}
                          onClick={() =>
                            void decide(transaction.id, () =>
                              onDismissSuggestion({ transactionId: transaction.id }),
                            )
                          }
                        >
                          {m.review_transfer_reject()}
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
          {uncategorised.length > 0 && (
            <UncategorisedLines
              lines={uncategorised.map((item) => item.transaction)}
              accounts={accounts}
              categories={categories}
              onTransferToAccount={(transactionId, accountId) =>
                decide(transactionId, () => onTransferToAccount({ transactionId, accountId }))
              }
              onOpenAccount={onOpenAccount}
              onCategorise={async (transactionIds, categoryId) => {
                const outcome = await onCategorise(transactionIds, categoryId)
                setRuleOffer(outcome.ok ? outcome.value : null)
                return outcome
              }}
              // The offer would cover the selection bar, so picking more lines dismisses it.
              onSelect={() => {
                setRuleOffer(null)
              }}
              focusAfter={heading}
            />
          )}
        </>
      )}
      <RuleOffer
        proposal={ruleOffer}
        categories={categories}
        onAccept={onAcceptRule}
        onDismiss={() => {
          setRuleOffer(null)
          heading.current?.focus()
        }}
      />
    </main>
  )
}

function daysApart(days: number): string {
  if (days === 0) return m.review_match_same_day()
  if (days === 1) return m.review_match_one_day()
  return m.review_match_days({ days })
}

function Side({
  label,
  description,
  date,
  amount,
}: Readonly<{ label: string; description: string; date: string; amount: string }>) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 line-clamp-2 font-semibold break-words">{description}</p>
      <p className="text-sm text-muted-foreground">
        {date} · <span className="whitespace-nowrap">{amount}</span>
      </p>
    </div>
  )
}
