import type { Category, RuleDetails, RuleProblem } from "@ballast/core"
import { useState } from "react"
import type { SubmitEvent } from "react"
import { Button } from "@/components/ui/button.tsx"
import { Input } from "@/components/ui/input.tsx"
import { Label } from "@/components/ui/label.tsx"
import { m } from "@/paraglide/messages.js"
import { categoryPath } from "@/ui/category-names.ts"
import { ruleProblemMessage } from "@/ui/rule-problems.ts"
import type { RuleOutcome } from "./rule-dialog.tsx"
import type { RuleFormDetails } from "@/server/functions/rules.ts"

/** What categorising by hand comes back with: whether it saved, and the Rule to offer. */
export type CategoriseOutcome =
  { readonly ok: true; readonly value: RuleDetails | null } | { readonly ok: false }

/**
 * Offers the proposed Rule in a card at the bottom of the screen, which doesn't
 * take over the page: its text can be changed before creating it, or it can be
 * dismissed.
 */
export function RuleOffer({
  proposal,
  categories,
  onAccept,
  onDismiss,
}: Readonly<{
  proposal: RuleDetails | null
  categories: readonly Category[]
  onAccept: (details: RuleFormDetails) => Promise<RuleOutcome>
  onDismiss: () => void
}>) {
  return (
    // Always present, so the offer is announced when it appears.
    <div
      aria-live="polite"
      className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto block max-w-md md:bottom-4"
    >
      {proposal !== null && (
        <OfferCard
          key={`${proposal.categoryId} ${proposal.pattern}`}
          proposal={proposal}
          categories={categories}
          onAccept={onAccept}
          onDismiss={onDismiss}
        />
      )}
    </div>
  )
}

function OfferCard({
  proposal,
  categories,
  onAccept,
  onDismiss,
}: Readonly<{
  proposal: RuleDetails
  categories: readonly Category[]
  onAccept: (details: RuleFormDetails) => Promise<RuleOutcome>
  onDismiss: () => void
}>) {
  const [pattern, setPattern] = useState(proposal.pattern)
  const [problem, setProblem] = useState<RuleProblem>()
  const [gone, setGone] = useState(false)
  const [saving, setSaving] = useState(false)

  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      const outcome = await onAccept({ pattern, categoryId: proposal.categoryId })
      if (outcome.ok) onDismiss()
      else if (outcome.reason === "gone") setGone(true)
      else setProblem(outcome.problems[0])
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      aria-labelledby="rule-offer-title"
      className="space-y-3 rounded-3xl border border-border bg-card p-4 shadow-lg"
    >
      <h2 id="rule-offer-title" className="font-semibold">
        {m.rule_offer_title()}
      </h2>
      <p className="text-sm text-muted-foreground">
        {gone
          ? m.rule_gone()
          : m.rule_offer_body({ category: categoryPath(categories, proposal.categoryId) })}
      </p>
      {!gone && (
        <div className="space-y-2">
          <Label htmlFor="rule-offer-pattern">{m.rule_pattern()}</Label>
          <Input
            id="rule-offer-pattern"
            value={pattern}
            onChange={(event) => {
              setPattern(event.target.value)
            }}
            autoComplete="off"
            aria-invalid={problem !== undefined}
            aria-describedby={problem && "rule-offer-problem"}
            className="h-11 rounded-2xl bg-secondary px-4 text-base md:text-base dark:bg-secondary"
          />
          {problem && (
            <p id="rule-offer-problem" className="text-sm text-destructive">
              {ruleProblemMessage(problem)}
            </p>
          )}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={onDismiss}>
          {m.rule_offer_dismiss()}
        </Button>
        {!gone && (
          <Button type="submit" disabled={saving} className="h-11 rounded-xl px-5 font-semibold">
            {saving ? m.rule_saving() : m.rule_offer_accept()}
          </Button>
        )}
      </div>
    </form>
  )
}
