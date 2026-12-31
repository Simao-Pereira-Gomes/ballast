import { parentChoices } from "@ballast/core"
import type { Category, CategoryId, CategoryKind, CategoryProblem } from "@ballast/core"
import { Switch } from "radix-ui"
import { useState } from "react"
import type { SubmitEvent } from "react"
import { CategoryField } from "./category-field.tsx"
import { sheetContentClassName, sheetHandleClassName } from "@/components/shell/sheet.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"
import { Input } from "@/components/ui/input.tsx"
import { Label } from "@/components/ui/label.tsx"
import { m } from "@/paraglide/messages.js"
import { afterRemoving } from "@/ui/after-removing.ts"
import { categoryName } from "@/ui/category-names.ts"
import { categoryProblemMessage } from "@/ui/category-problems.ts"

/** A Category can vanish while its dialog is open, e.g. removed in another tab. */
type Gone = { readonly ok: false; readonly reason: "gone" }

type SaveOutcome =
  | { readonly ok: true }
  | {
      readonly ok: false
      readonly reason: "invalid"
      readonly problems: readonly CategoryProblem[]
    }
  | Gone

export interface CategoryActions {
  readonly onAdd: (details: {
    name: string
    kind: CategoryKind
    parentId: CategoryId | null
    essential: boolean
  }) => Promise<SaveOutcome>
  readonly onChange: (
    category: Category,
    changes: { name: string | null; parentId: CategoryId | null; essential: boolean },
  ) => Promise<SaveOutcome>
  readonly onRemove: (
    category: Category,
    moveTo: CategoryId | null,
  ) => Promise<{ readonly ok: true } | Gone>
}

export type CategoryDialogMode =
  { readonly kind: "add" } | { readonly kind: "edit"; readonly category: Category }

const fieldClassName = "h-12 rounded-2xl bg-secondary px-4 text-base md:text-base dark:bg-secondary"

const selectClassName = `w-full border-0 outline-ring focus-visible:outline-2 ${fieldClassName}`

/** Adding a Category, or renaming, moving and removing one. */
export function CategoryDialog({
  open,
  mode,
  onOpenChange,
  onCloseAutoFocus,
  ...form
}: Readonly<
  {
    open: boolean
    /** Kept while the dialog closes, so its content doesn't change mid-animation. */
    mode: CategoryDialogMode
    categories: readonly Category[]
    uses: Readonly<Record<CategoryId, number>>
    rules: Readonly<Record<CategoryId, number>>
    onOpenChange: (open: boolean) => void
    onGone: () => void
    onCloseAutoFocus: (event: Event) => void
  } & CategoryActions
>) {
  const editing = mode.kind === "edit"
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        closeLabel={m.close()}
        className={sheetContentClassName}
      >
        <div aria-hidden className={sheetHandleClassName} />
        <DialogHeader className="text-left">
          <DialogTitle className="text-2xl font-bold">
            {editing ? m.category_edit_title() : m.category_new()}
          </DialogTitle>
          <DialogDescription>
            {editing ? m.category_edit_description() : m.category_new_description()}
          </DialogDescription>
        </DialogHeader>
        <CategoryForm
          key={editing ? mode.category.id : "add"}
          mode={mode}
          {...form}
          onDone={() => {
            onOpenChange(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

/** Mounted only while the dialog is open, so each opening starts from its Category. */
function CategoryForm({
  mode,
  categories,
  uses,
  rules,
  onAdd,
  onChange,
  onRemove,
  onGone,
  onDone,
}: Readonly<
  {
    mode: CategoryDialogMode
    categories: readonly Category[]
    uses: Readonly<Record<CategoryId, number>>
    rules: Readonly<Record<CategoryId, number>>
    onGone: () => void
    onDone: () => void
  } & CategoryActions
>) {
  const existing = mode.kind === "edit" ? mode.category : undefined
  const shownName = existing === undefined ? "" : categoryName(existing)
  const [name, setName] = useState(shownName)
  const [kind, setKind] = useState<CategoryKind>(existing?.kind ?? "expense")
  const [parentId, setParentId] = useState<CategoryId | null>(existing?.parentId ?? null)
  const [essential, setEssential] = useState(existing?.essential ?? false)
  const [problems, setProblems] = useState<readonly CategoryProblem[]>([])
  const [busy, setBusy] = useState<"saving" | "removing" | undefined>()
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const [moveTo, setMoveTo] = useState<CategoryId | null>(null)

  const problemText = (field: CategoryProblem["field"]) => {
    const problem = problems.find((p) => p.field === field)
    return (
      problem && (
        <p id={`category-${field}-problem`} className="text-sm text-destructive">
          {categoryProblemMessage(problem)}
        </p>
      )
    )
  }
  const describedBy = (field: CategoryProblem["field"]) =>
    problems.some((p) => p.field === field) ? `category-${field}-problem` : undefined

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy("saving")
    try {
      const outcome = await (existing === undefined
        ? onAdd({ name, kind, parentId, essential })
        : onChange(existing, {
            // An untouched starter name keeps following the interface language.
            name: name === shownName ? null : name,
            parentId,
            essential,
          }))
      if (!outcome.ok && outcome.reason === "invalid") {
        setProblems(outcome.problems)
        return
      }
      if (!outcome.ok) onGone()
      onDone()
    } finally {
      setBusy(undefined)
    }
  }

  async function handleRemove(category: Category) {
    setBusy("removing")
    try {
      const outcome = await onRemove(category, moveTo)
      if (!outcome.ok) onGone()
      onDone()
    } finally {
      setBusy(undefined)
    }
  }

  const used = existing === undefined ? 0 : (uses[existing.id] ?? 0)
  const ruled = existing === undefined ? 0 : (rules[existing.id] ?? 0)

  return (
    <form noValidate className="space-y-5" onSubmit={(event) => void handleSubmit(event)}>
      <div className="space-y-2">
        <Label htmlFor="category-name">{m.category_name_label()}</Label>
        <Input
          id="category-name"
          autoComplete="off"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
          }}
          aria-invalid={describedBy("name") !== undefined}
          aria-describedby={describedBy("name")}
          className={fieldClassName}
        />
        {problemText("name")}
      </div>

      {existing === undefined && (
        <div className="space-y-2">
          <Label htmlFor="category-kind">{m.category_kind()}</Label>
          <select
            id="category-kind"
            value={kind}
            onChange={(event) => {
              setKind(event.target.value === "revenue" ? "revenue" : "expense")
              setParentId(null)
            }}
            className={selectClassName}
          >
            <option value="expense">{m.category_expenses()}</option>
            <option value="revenue">{m.category_revenue()}</option>
          </select>
        </div>
      )}

      <div className="space-y-2">
        <Label id="category-parent-label" htmlFor="category-parent">
          {m.category_parent()}
        </Label>
        <CategoryField
          // Remounted with the other kind's choices.
          key={kind}
          id="category-parent"
          categories={parentChoices(categories, kind, existing?.id ?? null)}
          value={parentId ?? ""}
          onChange={setParentId}
          noneLabel={m.category_top_level()}
          onClear={() => {
            setParentId(null)
          }}
          describedBy={describedBy("parent")}
        />
        {problemText("parent")}
      </div>

      {kind === "expense" && (
        <div className="flex items-center gap-4 rounded-2xl bg-secondary p-4">
          <div className="min-w-0 flex-1">
            <Label htmlFor="category-essential" className="font-medium">
              {m.category_essential()}
            </Label>
            <p id="category-essential-hint" className="mt-1 text-xs text-muted-foreground">
              {m.category_essential_hint()}
            </p>
          </div>
          <Switch.Root
            id="category-essential"
            checked={essential}
            onCheckedChange={setEssential}
            aria-describedby="category-essential-hint"
            className="h-7 w-12 shrink-0 rounded-full bg-input p-0.5 outline-ring transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 data-[state=checked]:bg-primary"
          >
            <Switch.Thumb className="block size-6 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-5" />
          </Switch.Root>
        </div>
      )}

      <div className="flex gap-3">
        <DialogClose asChild>
          <Button type="button" variant="secondary" className="h-12 flex-1 rounded-2xl text-base">
            {m.cancel()}
          </Button>
        </DialogClose>
        <Button
          type="submit"
          disabled={busy !== undefined}
          className="h-12 flex-1 rounded-2xl text-base font-semibold"
        >
          {busy === "saving" ? m.category_saving() : m.category_save()}
        </Button>
      </div>

      {existing && (
        <div className="space-y-3 border-t border-border pt-4">
          {confirmingRemove ? (
            <>
              {categories.some((c) => c.parentId === existing.id) && (
                <p className="text-sm text-muted-foreground">{m.category_children_move_up()}</p>
              )}
              {(used > 0 || ruled > 0) && (
                <div className="space-y-2">
                  <Label id="category-move-to-label" htmlFor="category-move-to">
                    {used > 0 ? m.category_move_uses({ count: used }) : m.category_move_rules()}
                  </Label>
                  <CategoryField
                    id="category-move-to"
                    categories={afterRemoving(categories, existing.id).filter(
                      (category) => category.kind === existing.kind,
                    )}
                    value={moveTo ?? ""}
                    onChange={setMoveTo}
                    noneLabel={used > 0 ? m.category_leave_uncategorised() : m.category_move_none()}
                    onClear={() => {
                      setMoveTo(null)
                    }}
                    describedBy={undefined}
                  />
                  {ruled > 0 && (
                    <p className="text-sm text-muted-foreground">
                      {moveTo === null
                        ? m.category_rules_deleted({ count: ruled })
                        : m.category_rules_move({ count: ruled })}
                    </p>
                  )}
                </div>
              )}
              <Button
                type="button"
                variant="destructive"
                disabled={busy !== undefined}
                className="h-12 w-full rounded-2xl text-base font-semibold"
                onClick={() => void handleRemove(existing)}
              >
                {busy === "removing" ? m.category_removing() : m.category_confirm_remove()}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="ghost"
              className="h-12 w-full rounded-2xl text-base text-destructive hover:text-destructive"
              onClick={() => {
                setConfirmingRemove(true)
              }}
            >
              {m.category_remove()}
            </Button>
          )}
        </div>
      )}
    </form>
  )
}
