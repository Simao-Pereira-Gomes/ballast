import type { Category, CategoryId } from "@ballast/core"
import { Link } from "@tanstack/react-router"
import { ArrowLeft, ChevronRight, Plus } from "lucide-react"
import { useRef, useState } from "react"
import { SearchField } from "@/components/shell/search-field.tsx"
import { Button } from "@/components/ui/button.tsx"
import { m } from "@/paraglide/messages.js"
import { categoryIcon } from "@/ui/category-icons.ts"
import { categoryName, categoryPath, kindHeading } from "@/ui/category-names.ts"
import { inTreeOrder } from "@/ui/category-tree.ts"
import { filterCategories } from "@/ui/filter-categories.ts"
import { CollapseAllButton, CollapseToggle, useCategoryCollapse } from "./category-collapse.tsx"
import { CategoryDialog } from "./category-dialog.tsx"
import type { CategoryActions, CategoryDialogMode } from "./category-dialog.tsx"

/** The Owner's Category hierarchy, where Categories are added, changed and removed. */
export function CategoriesPage({
  categories,
  uses,
  rules,
  onAdd,
  onChange,
  onRemove,
}: Readonly<
  {
    categories: readonly Category[]
    /** How many Transactions use each Category; unused ones are absent. */
    uses: Readonly<Record<CategoryId, number>>
    /** How many Categorisation Rules give each Category; those with none are absent. */
    rules: Readonly<Record<CategoryId, number>>
  } & CategoryActions
>) {
  const [mode, setMode] = useState<CategoryDialogMode>({ kind: "add" })
  const [open, setOpen] = useState(false)
  const [gone, setGone] = useState(false)
  const opener = useRef<HTMLButtonElement | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const [query, setQuery] = useState("")

  const collapse = useCategoryCollapse(categories, query)
  const shown = inTreeOrder(filterCategories(categories, query)).filter(
    ({ category }) => !collapse.isHidden(category),
  )

  const openDialog = (next: CategoryDialogMode, from: HTMLButtonElement) => {
    opener.current = from
    setMode(next)
    setGone(false)
    setOpen(true)
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-6 pb-40 md:px-10 md:pt-10 md:pb-12">
      <Link
        to="/settings"
        className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground outline-ring hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {m.categories_back()}
      </Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-title">{m.categories_title()}</h1>
        <Button
          ref={addButton}
          type="button"
          className="h-11 rounded-2xl font-semibold"
          onClick={(event) => {
            openDialog({ kind: "add" }, event.currentTarget)
          }}
        >
          <Plus className="size-4" aria-hidden />
          {m.category_new()}
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{m.categories_description()}</p>
      <output className="mt-2 block text-sm text-destructive">{gone && m.category_gone()}</output>

      <div className="mt-4 space-y-2">
        <SearchField
          label={m.category_filter()}
          value={query}
          onChange={setQuery}
          className="bg-card dark:bg-card"
        />
        <CollapseAllButton collapse={collapse} />
      </div>

      {shown.length === 0 && (
        <p className="py-10 text-center text-sm text-muted-foreground">{m.category_no_match()}</p>
      )}
      {(["expense", "revenue"] as const)
        .filter((kind) => shown.some(({ category }) => category.kind === kind))
        .map((kind) => (
          <section
            key={kind}
            aria-labelledby={`categories-${kind}`}
            className="mt-4 rounded-2xl bg-card p-3 text-card-foreground shadow-sm"
          >
            <h2 id={`categories-${kind}`} className="px-2 py-2 text-lg font-semibold">
              {kindHeading[kind]()}
            </h2>
            <ul>
              {shown
                .filter(({ category }) => category.kind === kind)
                .map(({ category, depth }) => {
                  const Icon = categoryIcon(category)
                  const path = categoryPath(categories, category.id)
                  return (
                    <li
                      key={category.id}
                      className="flex items-center"
                      style={{ paddingLeft: `${depth * 1.5}rem` }}
                    >
                      <CollapseToggle collapse={collapse} id={category.id} name={path} />
                      <button
                        type="button"
                        aria-label={m.category_edit({ name: path })}
                        onClick={(event) => {
                          openDialog({ kind: "edit", category }, event.currentTarget)
                        }}
                        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 text-left outline-ring transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2"
                      >
                        {depth === 0 && (
                          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        )}
                        <span className={depth === 0 ? "flex-1 font-semibold" : "flex-1"}>
                          {categoryName(category)}
                        </span>
                        {category.essential === true && (
                          <span className="text-xs text-muted-foreground">
                            {m.category_essential()}
                          </span>
                        )}
                        <ChevronRight
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden
                        />
                      </button>
                    </li>
                  )
                })}
            </ul>
          </section>
        ))}

      <CategoryDialog
        open={open}
        mode={mode}
        categories={categories}
        uses={uses}
        rules={rules}
        onOpenChange={setOpen}
        onAdd={async (details) => {
          const outcome = await onAdd(details)
          // What was just added or moved must not vanish under a collapsed parent.
          if (outcome.ok) collapse.reveal(details.parentId)
          return outcome
        }}
        onChange={async (category, changes) => {
          const outcome = await onChange(category, changes)
          if (outcome.ok) collapse.reveal(changes.parentId)
          return outcome
        }}
        onRemove={onRemove}
        onGone={() => {
          setGone(true)
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          // A removed Category's row is gone, so focus falls back to the add button.
          const target = opener.current?.isConnected ? opener.current : addButton.current
          target?.focus()
        }}
      />
    </main>
  )
}
