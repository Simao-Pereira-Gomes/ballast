import type { CategorisationRule, Category, CategoryKind, RuleProblem } from "@ballast/core"
import { useState } from "react"
import type { SubmitEvent } from "react"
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
import { Label } from "@/components/ui/label.tsx"
import { m } from "@/paraglide/messages.js"
import { categoryPath } from "@/ui/category-names.ts"
import { ruleProblemMessage } from "@/ui/rule-problems.ts"

/** What the Rule form submits, as typed. The core checks it. */
export interface RuleFormDetails {
  readonly pattern: string
  readonly categoryId: string
}

export type RuleOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "invalid"; readonly problems: readonly RuleProblem[] }
  | { readonly ok: false; readonly reason: "gone" }

const kindHeading: Record<CategoryKind, () => string> = {
  expense: m.category_expenses,
  revenue: m.category_revenue,
}

const fieldClassName =
  "h-12 w-full rounded-2xl bg-secondary px-4 text-base md:text-base dark:bg-secondary"

/**
 * Adding a Rule, or editing `rule`: a bottom sheet on phones, a centred dialog
 * on larger screens. Editing also offers a two-step delete.
 */
export function RuleDialog({
  open,
  rule,
  categories,
  onOpenChange,
  onSubmit,
  onDelete,
  onGone,
}: Readonly<{
  open: boolean
  /** Undefined when adding. Kept while the dialog closes. */
  rule: CategorisationRule | undefined
  categories: readonly Category[]
  onOpenChange: (open: boolean) => void
  onSubmit: (details: RuleFormDetails) => Promise<RuleOutcome>
  onDelete: (rule: CategorisationRule) => Promise<unknown>
  onGone: () => void
}>) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={m.close()} className={sheetContentClassName}>
        <div aria-hidden className={sheetHandleClassName} />
        <DialogHeader className="text-left">
          <DialogTitle className="text-2xl font-bold">
            {rule === undefined ? m.rules_add_title() : m.rules_edit_title()}
          </DialogTitle>
          <DialogDescription>{m.rules_form_description()}</DialogDescription>
        </DialogHeader>
        <RuleForm
          key={rule?.id ?? "add"}
          rule={rule}
          categories={categories}
          onSubmit={onSubmit}
          onDelete={onDelete}
          onDone={(gone) => {
            if (gone) onGone()
            onOpenChange(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

/** Mounted only while the dialog is open, so each opening starts from its Rule. */
function RuleForm({
  rule,
  categories,
  onSubmit,
  onDelete,
  onDone,
}: Readonly<{
  rule: CategorisationRule | undefined
  categories: readonly Category[]
  onSubmit: (details: RuleFormDetails) => Promise<RuleOutcome>
  onDelete: (rule: CategorisationRule) => Promise<unknown>
  onDone: (gone: boolean) => void
}>) {
  const [pattern, setPattern] = useState(rule?.pattern ?? "")
  const [categoryId, setCategoryId] = useState<string>(rule?.categoryId ?? "")
  const [problems, setProblems] = useState<readonly RuleProblem[]>([])
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      const outcome = await onSubmit({ pattern, categoryId })
      if (outcome.ok) onDone(false)
      else if (outcome.reason === "gone") onDone(true)
      else setProblems(outcome.problems)
    } finally {
      setSaving(false)
    }
  }

  const remove = async (removed: CategorisationRule) => {
    setSaving(true)
    try {
      await onDelete(removed)
      onDone(false)
    } finally {
      setSaving(false)
    }
  }

  const problemOf = (field: RuleProblem["field"]) => problems.find((p) => p.field === field)
  const patternProblem = problemOf("pattern")
  const categoryProblem = problemOf("category")

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="rule-pattern">{m.rule_pattern()}</Label>
        <Input
          id="rule-pattern"
          value={pattern}
          onChange={(event) => {
            setPattern(event.target.value)
          }}
          autoComplete="off"
          aria-invalid={patternProblem !== undefined}
          aria-describedby={patternProblem && "rule-pattern-problem"}
          className={fieldClassName}
        />
        {patternProblem && (
          <p id="rule-pattern-problem" className="text-sm text-destructive">
            {ruleProblemMessage(patternProblem)}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="rule-category">{m.rule_category()}</Label>
        <select
          id="rule-category"
          value={categoryId}
          onChange={(event) => {
            setCategoryId(event.target.value)
          }}
          aria-invalid={categoryProblem !== undefined}
          aria-describedby={categoryProblem && "rule-category-problem"}
          className={fieldClassName}
        >
          <option value="">{m.rule_choose_category()}</option>
          {(["expense", "revenue"] as const).map((kind) => (
            <optgroup key={kind} label={kindHeading[kind]()}>
              {categories
                .filter((category) => category.kind === kind)
                .map((category) => (
                  <option key={category.id} value={category.id}>
                    {categoryPath(categories, category.id)}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        {categoryProblem && (
          <p id="rule-category-problem" className="text-sm text-destructive">
            {ruleProblemMessage(categoryProblem)}
          </p>
        )}
      </div>
      <Button type="submit" disabled={saving} className="h-12 w-full rounded-2xl text-base">
        {saving ? m.rule_saving() : m.rule_save()}
      </Button>
      {rule !== undefined && (
        <div className="space-y-2 text-center">
          {confirming && <p className="text-sm text-muted-foreground">{m.rule_delete_note()}</p>}
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            className="h-10 rounded-xl text-destructive hover:text-destructive"
            onClick={() => {
              if (confirming) void remove(rule)
              else setConfirming(true)
            }}
          >
            {confirming ? m.rule_delete_confirm() : m.rule_delete()}
          </Button>
        </div>
      )}
    </form>
  )
}
