import type { CategorisationRule, Category } from "@ballast/core"
import { Link } from "@tanstack/react-router"
import { ArrowDown, ArrowUp, ChevronLeft, Pencil, Plus } from "lucide-react"
import { useState } from "react"
import { SearchField } from "@/components/shell/search-field.tsx"
import { Button } from "@/components/ui/button.tsx"
import { m } from "@/paraglide/messages.js"
import { categoryPath } from "@/ui/category-names.ts"
import { fold } from "@/ui/filter-categories.ts"
import { ReapplyDialog } from "./reapply-dialog.tsx"
import type { ReapplyCounts } from "./reapply-dialog.tsx"
import { RuleDialog } from "./rule-dialog.tsx"
import type { RuleOutcome } from "./rule-dialog.tsx"
import type { RuleFormDetails } from "@/server/functions/rules.ts"

/** The Owner's Categorisation Rules in priority order, to add, edit, reorder and delete. */
export function RulesPage({
  rules,
  categories,
  onAdd,
  onEdit,
  onMove,
  onDelete,
  onPreviewReapply,
  onReapply,
}: Readonly<{
  rules: readonly CategorisationRule[]
  categories: readonly Category[]
  onAdd: (details: RuleFormDetails) => Promise<RuleOutcome>
  onEdit: (rule: CategorisationRule, details: RuleFormDetails) => Promise<RuleOutcome>
  onMove: (rule: CategorisationRule, direction: "up" | "down") => Promise<unknown>
  onDelete: (rule: CategorisationRule) => Promise<unknown>
  onPreviewReapply: () => Promise<ReapplyCounts>
  onReapply: () => Promise<ReapplyCounts>
}>) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<CategorisationRule>()
  const [gone, setGone] = useState(false)
  const [moving, setMoving] = useState(false)
  const [query, setQuery] = useState("")

  const wanted = fold(query.trim())
  // Priority is a place among all the Rules, so it can't be changed in a filtered list.
  const filtering = wanted !== ""
  const shown = rules.filter(
    (rule) =>
      fold(rule.pattern).includes(wanted) ||
      fold(categoryPath(categories, rule.categoryId)).includes(wanted),
  )

  const openDialog = (rule: CategorisationRule | undefined) => {
    setEditing(rule)
    setGone(false)
    setOpen(true)
  }

  const move = async (rule: CategorisationRule, direction: "up" | "down") => {
    setMoving(true)
    try {
      await onMove(rule, direction)
    } finally {
      setMoving(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-6 pb-40 md:px-10 md:pt-10 md:pb-12">
      <Link
        to="/settings"
        className="-ml-1 inline-flex items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-ring hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {m.settings()}
      </Link>
      <h1 className="mt-3 text-title">{m.rules_title()}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{m.rules_body()}</p>

      <div className="mt-6 flex flex-wrap gap-3">
        <Button
          className="h-12 rounded-2xl px-5"
          onClick={() => {
            openDialog(undefined)
          }}
        >
          <Plus aria-hidden />
          {m.rules_add()}
        </Button>
        <ReapplyDialog onPreview={onPreviewReapply} onApply={onReapply} />
      </div>

      <output className="block">
        {gone && (
          <p className="mt-4 rounded-2xl bg-secondary px-5 py-3 text-sm text-secondary-foreground">
            {m.rule_gone()}
          </p>
        )}
      </output>

      {rules.length > 0 && (
        <div className="mt-4">
          <SearchField
            label={m.rules_filter()}
            value={query}
            onChange={setQuery}
            className="bg-card dark:bg-card"
          />
        </div>
      )}

      {rules.length > 0 && shown.length === 0 && (
        <p className="py-10 text-center text-sm text-muted-foreground">{m.rules_no_match()}</p>
      )}
      {rules.length === 0 ? (
        <p className="mt-10 text-center text-muted-foreground">{m.rules_empty()}</p>
      ) : (
        shown.length > 0 && (
          <ol
            aria-label={m.rules_title()}
            className="mt-4 divide-y divide-border overflow-hidden rounded-3xl bg-card shadow-sm"
          >
            {shown.map((rule, index) => (
              <li key={rule.id} className="flex flex-wrap items-center justify-end gap-2 px-5 py-3">
                {/* A line of its own on phones, where the buttons would leave the text no room. */}
                <div className="min-w-0 basis-full break-words sm:basis-0 sm:grow">
                  <p className="font-semibold">{m.rule_contains({ pattern: rule.pattern })}</p>
                  <p className="text-sm text-muted-foreground">
                    {categoryPath(categories, rule.categoryId)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  className="size-10 rounded-xl"
                  aria-label={m.rule_move_up({ pattern: rule.pattern })}
                  disabled={moving || filtering || index === 0}
                  onClick={() => void move(rule, "up")}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  className="size-10 rounded-xl"
                  aria-label={m.rule_move_down({ pattern: rule.pattern })}
                  disabled={moving || filtering || index === rules.length - 1}
                  onClick={() => void move(rule, "down")}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  className="size-10 rounded-xl"
                  aria-label={m.rule_edit({ pattern: rule.pattern })}
                  onClick={() => {
                    openDialog(rule)
                  }}
                >
                  <Pencil aria-hidden />
                </Button>
              </li>
            ))}
          </ol>
        )
      )}

      <RuleDialog
        open={open}
        rule={editing}
        categories={categories}
        onOpenChange={setOpen}
        onSubmit={(details) => (editing ? onEdit(editing, details) : onAdd(details))}
        onDelete={onDelete}
        onGone={() => {
          setGone(true)
        }}
      />
    </main>
  )
}
