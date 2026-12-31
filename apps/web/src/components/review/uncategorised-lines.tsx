import { directionOf, normaliseDescription } from "@ballast/core"
import type { Category, CategoryId, Transaction } from "@ballast/core"
import { useState } from "react"
import type { RefObject } from "react"
import { AccountDialog } from "@/components/accounts/account-dialog.tsx"
import type { AccountFormDetails, AccountOutcome } from "@/components/accounts/account-dialog.tsx"
import { CategoryPicker } from "@/components/transactions/category-picker.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Input } from "@/components/ui/input.tsx"
import { cn } from "@/lib/utils.ts"
import { m } from "@/paraglide/messages.js"
import { fold } from "@/ui/filter-categories.ts"
import { formatDay, formatMoney } from "@/ui/format.ts"
import { TransferAccountDialog } from "./transfer-account-dialog.tsx"

/**
 * The uncategorised lines, newest first. Lines are picked one by one, by
 * "similar" (the same normalised description) or all those the filter shows,
 * and take one Category together. Only shown lines are ever acted on. A single
 * line can instead be marked as a Transfer to another Account.
 */
export function UncategorisedLines({
  lines,
  accounts,
  categories,
  onCategorise,
  onSelect,
  onTransferToAccount,
  onOpenAccount,
  focusAfter,
}: Readonly<{
  lines: readonly Transaction[]
  accounts: readonly { id: string; name: string }[]
  categories: readonly Category[]
  onCategorise: (
    transactionIds: readonly string[],
    categoryId: CategoryId | null,
  ) => Promise<{ readonly ok: boolean }>
  /** Called when the Owner picks or unpicks lines. */
  onSelect: () => void
  onTransferToAccount: (transactionId: string, accountId: string) => Promise<unknown>
  onOpenAccount: (
    details: AccountFormDetails,
  ) => Promise<AccountOutcome & { readonly value?: { readonly id: string } }>
  /** Takes focus after the picker closes, as the button that opened it may be gone. */
  focusAfter: RefObject<HTMLElement | null>
}>) {
  const [query, setQuery] = useState("")
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [pickerOpen, setPickerOpen] = useState(false)
  const [subject, setSubject] = useState<Transaction>()
  const [notSaved, setNotSaved] = useState(false)

  const [transferring, setTransferring] = useState<Transaction>()
  const [transferStep, setTransferStep] = useState<"choose" | "open_account">()
  const [counterpartId, setCounterpartId] = useState("")

  const wanted = fold(query.trim())
  const shown = lines.filter((line) => fold(line.description).includes(wanted))
  const selected = shown.filter((line) => picked.has(line.id))

  const similar = Map.groupBy(shown, (line) => normaliseDescription(line.description))

  const select = (chosen: readonly Transaction[], on = true) => {
    const next = new Set(picked)
    for (const line of chosen) {
      if (on) next.add(line.id)
      else next.delete(line.id)
    }
    setPicked(next)
    onSelect()
  }

  const categorise = () => {
    // Money out takes only an Expense Category, so one such line narrows the whole selection.
    setSubject(selected.find((line) => directionOf(line) === "outflow") ?? selected[0])
    setNotSaved(false)
    setPickerOpen(true)
  }

  return (
    <section className="mt-8" aria-labelledby="review-uncategorised">
      <h2 id="review-uncategorised" className="text-lg font-semibold">
        {m.review_uncategorised_title()}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{m.review_uncategorised_intro()}</p>
      <output className="block">
        {notSaved && (
          <p className="mt-3 rounded-2xl bg-secondary px-5 py-3 text-sm text-secondary-foreground">
            {m.review_category_not_saved()}
          </p>
        )}
      </output>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
          }}
          autoComplete="off"
          aria-label={m.review_filter()}
          placeholder={m.review_filter()}
          className="h-11 min-w-48 flex-1 rounded-2xl bg-card text-base md:text-base"
        />
        {shown.length > 0 && (
          <Button
            variant="outline"
            className="h-11 rounded-xl"
            onClick={() => {
              select(shown)
            }}
          >
            {m.review_select_shown()}
          </Button>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{m.review_no_match()}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-3xl bg-card shadow-sm">
          {shown.map((line) => {
            const group = similar.get(normaliseDescription(line.description)) ?? []
            return (
              <li key={line.id} className={cn("px-5 py-3", picked.has(line.id) && "bg-primary/10")}>
                <label className="flex cursor-pointer items-center gap-4">
                  <input
                    type="checkbox"
                    checked={picked.has(line.id)}
                    onChange={(event) => {
                      select([line], event.target.checked)
                    }}
                    aria-label={m.review_select_line({
                      description: line.description,
                      date: formatDay(line.date),
                      amount: formatMoney(line.amount),
                    })}
                    className="size-5 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-semibold break-words">
                      {line.description}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {formatDay(line.date)} ·{" "}
                      {accounts.find((account) => account.id === line.accountId)?.name}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 font-semibold tabular-nums",
                      directionOf(line) === "inflow" && "text-primary",
                    )}
                  >
                    {formatMoney(line.amount)}
                  </span>
                </label>
                <div className="mt-1 ml-9 flex flex-wrap gap-2">
                  {group.length > 1 && (
                    <Button
                      variant="outline"
                      className="h-8 rounded-full px-3 text-xs"
                      onClick={() => {
                        select(group)
                      }}
                    >
                      {m.review_select_similar({ count: group.length })}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    className="h-8 rounded-full px-3 text-xs"
                    onClick={() => {
                      setTransferring(line)
                      setCounterpartId("")
                      setTransferStep("choose")
                    }}
                  >
                    {m.review_to_account()}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {selected.length > 0 && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-lg md:bottom-4">
          <p className="min-w-0 flex-1 px-2 font-semibold">
            {m.review_selected({ count: selected.length })}
          </p>
          <Button
            variant="ghost"
            className="h-11 rounded-xl"
            onClick={() => {
              setPicked(new Set())
            }}
          >
            {m.review_clear_selection()}
          </Button>
          <Button className="h-11 rounded-xl px-5 font-semibold" onClick={categorise}>
            {m.review_categorise()}
          </Button>
        </div>
      )}

      <TransferAccountDialog
        line={transferring}
        accounts={accounts}
        chosen={counterpartId}
        open={transferStep === "choose"}
        onOpenChange={(open) => {
          if (!open) setTransferStep(undefined)
        }}
        onChoose={setCounterpartId}
        onSubmit={(line, accountId) => onTransferToAccount(line.id, accountId)}
        onNewAccount={() => {
          setTransferStep("open_account")
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          // Not when the new-Account dialog is taking over.
          if (transferStep === undefined) focusAfter.current?.focus()
        }}
      />

      <AccountDialog
        open={transferStep === "open_account"}
        mode={{ kind: "open" }}
        // Closing it, saved or not, goes back to choosing.
        onOpenChange={(open) => {
          if (!open) setTransferStep("choose")
        }}
        onSubmit={async (details) => {
          const outcome = await onOpenAccount(details)
          if (outcome.ok && outcome.value) setCounterpartId(outcome.value.id)
          return outcome
        }}
      />

      <CategoryPicker
        open={pickerOpen}
        transaction={subject}
        summary={m.review_categorise_summary({ count: selected.length })}
        categories={categories}
        onOpenChange={setPickerOpen}
        onChoose={async (_, categoryId) => {
          const outcome = await onCategorise(
            selected.map((line) => line.id),
            categoryId,
          )
          setNotSaved(!outcome.ok)
          if (outcome.ok) setPicked(new Set())
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          focusAfter.current?.focus()
        }}
      />
    </section>
  )
}
