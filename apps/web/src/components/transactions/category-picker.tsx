import { fitsDirection } from "@ballast/core"
import type { Category, CategoryId, CategoryKind, Transaction } from "@ballast/core"
import { Check } from "lucide-react"
import { useState } from "react"
import { sheetContentClassName, sheetHandleClassName } from "@/components/shell/sheet.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"
import { cn } from "@/lib/utils.ts"
import { m } from "@/paraglide/messages.js"
import { categoryName } from "@/ui/category-names.ts"

const kindHeading: Record<CategoryKind, () => string> = {
  expense: m.category_expenses,
  revenue: m.category_revenue,
}

/** The Categories under `parentId`, each followed by its own subcategories. */
const inOrder = (
  categories: readonly Category[],
  parentId: CategoryId | null,
  depth: number,
): { category: Category; depth: number }[] =>
  categories
    .filter((category) => category.parentId === parentId)
    .flatMap((category) =>
      [{ category, depth }].concat(inOrder(categories, category.id, depth + 1)),
    )

/**
 * Chooses or clears one Transaction's Category, offering only the kinds its
 * direction fits: Revenue first for money in, then Expense for a Refund.
 */
export function CategoryPicker({
  transaction,
  categories,
  open,
  onOpenChange,
  onChoose,
  onCloseAutoFocus,
}: Readonly<{
  /** Kept while the dialog closes, so its content doesn't change mid-animation. */
  transaction: Transaction | undefined
  categories: readonly Category[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onChoose: (transaction: Transaction, categoryId: CategoryId | null) => Promise<unknown>
  onCloseAutoFocus: (event: Event) => void
}>) {
  const [saving, setSaving] = useState(false)
  if (transaction === undefined) return null

  const choose = async (categoryId: CategoryId | null) => {
    setSaving(true)
    try {
      await onChoose(transaction, categoryId)
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  const kinds = (["revenue", "expense"] as const).filter((kind) =>
    fitsDirection(kind, transaction.amount),
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        closeLabel={m.close()}
        className={sheetContentClassName}
      >
        <div aria-hidden className={sheetHandleClassName} />
        <DialogHeader className="text-left">
          <DialogTitle className="text-2xl font-bold">{m.category_picker_title()}</DialogTitle>
          <DialogDescription>
            {m.category_picker_description({ description: transaction.description })}
          </DialogDescription>
        </DialogHeader>
        {transaction.categoryId !== null && (
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            className="h-12 w-full rounded-2xl text-base text-destructive hover:text-destructive"
            onClick={() => void choose(null)}
          >
            {m.category_clear()}
          </Button>
        )}
        {kinds.map((kind) => (
          <section key={kind} aria-labelledby={`category-${kind}-heading`}>
            <h3
              id={`category-${kind}-heading`}
              className="mb-2 text-sm font-medium text-muted-foreground"
            >
              {kindHeading[kind]()}
            </h3>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-secondary">
              {inOrder(
                categories.filter((category) => category.kind === kind),
                null,
                0,
              ).map(({ category, depth }) => (
                <li key={category.id}>
                  <button
                    type="button"
                    disabled={saving}
                    aria-pressed={category.id === transaction.categoryId}
                    onClick={() => void choose(category.id)}
                    style={{ paddingInlineStart: `${1 + depth * 1.5}rem` }}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 py-3 pr-4 text-left outline-ring hover:bg-primary/10 focus-visible:outline-2 focus-visible:-outline-offset-2",
                      depth === 0 && "font-semibold",
                    )}
                  >
                    {categoryName(category)}
                    {category.id === transaction.categoryId && (
                      <Check className="size-4 shrink-0 text-primary" aria-hidden />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  )
}
