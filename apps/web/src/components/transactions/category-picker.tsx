import { fitsDirection, takesEssentialOverride } from "@ballast/core"
import type { Category, CategoryId, CategoryKind, Transaction } from "@ballast/core"
import { Check, Search } from "lucide-react"
import { useState } from "react"
import { SegmentedChoice } from "@/components/settings/segmented-choice.tsx"
import { sheetContentClassName, sheetHandleClassName } from "@/components/shell/sheet.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"
import { Input } from "@/components/ui/input.tsx"
import { cn } from "@/lib/utils.ts"
import { m } from "@/paraglide/messages.js"
import { categoryIcon } from "@/ui/category-icons.ts"
import { categoryName, categoryPath } from "@/ui/category-names.ts"
import { filterCategories } from "@/ui/filter-categories.ts"
import { formatMoney } from "@/ui/format.ts"

const kindHeading: Record<CategoryKind, () => string> = {
  expense: m.category_expenses,
  revenue: m.category_revenue,
}

/** What a Category is being chosen for: one Transaction, or several lines at once. */
type CategorySubject = Pick<Transaction, "amount" | "description" | "categoryId"> &
  Partial<Pick<Transaction, "essentialOverride">>

/**
 * Chooses or clears one Transaction's Category, offering only the kinds its
 * direction fits: Revenue first for money in, then Expense for a Refund.
 */
export function CategoryPicker<T extends CategorySubject>({
  transaction,
  summary,
  categories,
  open,
  onOpenChange,
  onChoose,
  onSetEssential,
  onCloseAutoFocus,
}: Readonly<{
  /** Kept while the dialog closes, so its content doesn't change mid-animation. */
  transaction: T | undefined
  /** Says what is being categorised, in place of the one Transaction's description and amount. */
  summary?: string
  categories: readonly Category[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onChoose: (transaction: T, categoryId: CategoryId | null) => Promise<unknown>
  /**
   * Offers the Essential override for one Transaction. Leaves the picker open
   * when it works, showing the new value.
   */
  onSetEssential?: (transaction: T, essential: boolean | null) => Promise<{ readonly ok: boolean }>
  onCloseAutoFocus: (event: Event) => void
}>) {
  if (transaction === undefined) return null
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        closeLabel={m.close()}
        // On a touch screen, focusing the filter would open the keyboard over the list.
        onOpenAutoFocus={(event) => {
          if (!window.matchMedia("(pointer: coarse)").matches) return
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
        }}
        // A fixed height, so the sheet doesn't jump while filtering; only the list scrolls.
        className={cn(
          sheetContentClassName,
          "flex h-[min(42rem,92dvh)] flex-col gap-4 overflow-hidden",
        )}
      >
        <div aria-hidden className={sheetHandleClassName} />
        <DialogHeader className="text-left">
          <DialogTitle className="text-2xl font-bold">{m.category_picker_title()}</DialogTitle>
          <DialogDescription>
            {summary ?? (
              <>
                {m.category_picker_description({ description: transaction.description })}{" "}
                <span className="tabular-nums">{formatMoney(transaction.amount)}</span>
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while the dialog is open, so each opening starts unfiltered. */}
        <CategoryChoices
          transaction={transaction}
          categories={categories}
          onChoose={async (categoryId) => {
            await onChoose(transaction, categoryId)
            onOpenChange(false)
          }}
          onSetEssential={
            onSetEssential &&
            (async (essential) => {
              const outcome = await onSetEssential(transaction, essential)
              if (!outcome.ok) onOpenChange(false)
            })
          }
        />
      </DialogContent>
    </Dialog>
  )
}

function CategoryChoices({
  transaction,
  categories,
  onChoose,
  onSetEssential,
}: Readonly<{
  transaction: CategorySubject
  categories: readonly Category[]
  onChoose: (categoryId: CategoryId | null) => Promise<void>
  onSetEssential: ((essential: boolean | null) => Promise<void>) | undefined
}>) {
  const [query, setQuery] = useState("")
  const [saving, setSaving] = useState(false)

  const save = async (action: () => Promise<void>) => {
    setSaving(true)
    try {
      await action()
    } finally {
      setSaving(false)
    }
  }
  const choose = (categoryId: CategoryId | null) => save(() => onChoose(categoryId))

  const current = categories.find((category) => category.id === transaction.categoryId)

  const fitting = categories.filter((category) => fitsDirection(category.kind, transaction.amount))
  const shown = filterCategories(fitting, query)
  const kinds = (["revenue", "expense"] as const).filter((kind) =>
    shown.some((category) => category.kind === kind),
  )

  const option = (category: Category) => ({
    type: "button" as const,
    disabled: saving,
    "aria-pressed": category.id === transaction.categoryId,
    "aria-description": category.essential === true ? m.category_essential() : undefined,
    onClick: () => void choose(category.id),
  })

  /** Every Category below `parentId`, however deep, in order. */
  const descendants = (parentId: CategoryId): Category[] =>
    shown
      .filter((category) => category.parentId === parentId)
      .flatMap((category) => [category].concat(descendants(category.id)))

  return (
    <>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
          }}
          autoComplete="off"
          aria-label={m.category_filter()}
          placeholder={m.category_filter()}
          className="h-12 rounded-2xl bg-secondary pl-11 text-base md:text-base dark:bg-secondary"
        />
      </div>

      <fieldset
        aria-label={m.category_list()}
        className="-mx-2 min-h-0 flex-1 space-y-5 overflow-y-auto px-2 py-1"
      >
        {kinds.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">{m.category_no_match()}</p>
        )}
        {kinds.map((kind) => (
          <section key={kind} aria-labelledby={`category-${kind}-heading`}>
            <h3
              id={`category-${kind}-heading`}
              className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
            >
              {kindHeading[kind]()}
            </h3>
            <ul className="space-y-1">
              {shown
                .filter((category) => category.kind === kind && category.parentId === null)
                .map((parent) => {
                  const Icon = categoryIcon(parent)
                  const children = descendants(parent.id)
                  const chosen = parent.id === transaction.categoryId
                  return (
                    <li key={parent.id}>
                      <button
                        {...option(parent)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-2xl px-2 py-1 text-left font-semibold outline-ring transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2",
                          chosen && "bg-primary/10",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-9 shrink-0 place-items-center rounded-full",
                            chosen
                              ? "bg-primary text-primary-foreground"
                              : "bg-secondary text-secondary-foreground",
                          )}
                        >
                          {chosen ? (
                            <Check className="size-4" aria-hidden />
                          ) : (
                            <Icon className="size-4" aria-hidden />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">{categoryName(parent)}</span>
                        {parent.essential === true && <EssentialDot />}
                      </button>
                      {children.length > 0 && (
                        <ul className="mt-1 mb-2 flex flex-wrap gap-2 pl-14">
                          {children.map((child) => (
                            <li key={child.id}>
                              <button
                                {...option(child)}
                                className={cn(
                                  "flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium outline-ring transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                                  child.id === transaction.categoryId
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-secondary text-secondary-foreground hover:bg-primary/15",
                                )}
                              >
                                {child.parentId === parent.id
                                  ? categoryName(child)
                                  : categoryPath(categories, child.id)}
                                {child.essential === true && (
                                  <EssentialDot onAccent={child.id === transaction.categoryId} />
                                )}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  )
                })}
            </ul>
          </section>
        ))}
      </fieldset>

      {onSetEssential && takesEssentialOverride(transaction.amount, current?.kind ?? null) && (
        <div className="border-t border-border pt-3">
          <SegmentedChoice
            legend={m.essential_override_legend()}
            description={essentialDefaultDescription(current?.essential ?? null)}
            choices={[
              { value: "default", label: m.essential_override_default() },
              { value: "essential", label: m.category_essential() },
              { value: "not_essential", label: m.category_not_essential() },
            ]}
            value={essentialChoice(transaction.essentialOverride ?? null)}
            onChoose={(choice) => {
              if (saving) return
              void save(() => onSetEssential(choice === "default" ? null : choice === "essential"))
            }}
          />
        </div>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <EssentialDot />
          {m.category_essential()}
        </p>
        {transaction.categoryId !== null && (
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            className="h-10 rounded-xl text-destructive hover:text-destructive"
            onClick={() => void choose(null)}
          >
            {m.category_clear()}
          </Button>
        )}
      </div>
    </>
  )
}

const essentialChoice = (override: boolean | null) => {
  if (override === null) return "default"
  return override ? "essential" : "not_essential"
}

const essentialDefaultDescription = (essential: boolean | null): string => {
  if (essential === null) return m.essential_override_no_default()
  return essential ? m.essential_override_by_default() : m.essential_override_not_by_default()
}

/** Marks an Essential Expense Category; the footer says what the dot means. */
function EssentialDot({ onAccent = false }: Readonly<{ onAccent?: boolean }>) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full",
        onAccent ? "bg-primary-foreground" : "bg-primary",
      )}
    />
  )
}
