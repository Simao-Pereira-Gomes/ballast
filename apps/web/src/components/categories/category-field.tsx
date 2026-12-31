import type { Category, CategoryId } from "@ballast/core"
import { Check, ChevronDown } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import {
  CollapseAllButton,
  CollapseToggle,
  useCategoryCollapse,
} from "@/components/categories/category-collapse.tsx"
import { SearchField } from "@/components/shell/search-field.tsx"
import { cn } from "@/lib/utils.ts"
import { m } from "@/paraglide/messages.js"
import { categoryName, categoryPath, kindHeading } from "@/ui/category-names.ts"
import { inTreeOrder } from "@/ui/category-tree.ts"
import { filterCategories, fold } from "@/ui/filter-categories.ts"

/**
 * One form field for choosing a Category: a button showing the choice, which
 * opens a list to search. Enter picks the first match.
 *
 * With `noneLabel` choosing no Category is one of the choices.
 */
export function CategoryField({
  id,
  categories,
  value,
  onChange,
  describedBy,
  placeholder,
  noneLabel,
  onClear,
}: Readonly<{
  /** Of the button; `${id}-label` must name the field. */
  id: string
  categories: readonly Category[]
  /** A Category's id, or empty when none is chosen. */
  value: string
  onChange: (categoryId: CategoryId) => void
  describedBy: string | undefined
  /** Shown while nothing is chosen. */
  placeholder?: string
  noneLabel?: string
  onClear?: () => void
}>) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const button = useRef<HTMLButtonElement>(null)

  const chosen = categories.find((category) => category.id === value)
  const matching = filterCategories(categories, query)
  const collapse = useCategoryCollapse(categories, query)
  const groups = (["expense", "revenue"] as const)
    .map((kind) => ({
      kind,
      placed: inTreeOrder(matching).filter(
        ({ category }) => category.kind === kind && !collapse.isHidden(category),
      ),
    }))
    .filter(({ placed }) => placed.length > 0)

  const close = () => {
    setOpen(false)
    setQuery("")
    button.current?.focus()
  }
  // Escape closes the list and leaves the dialog around it open. The dialog
  // listens on the document, so this has to hear the key first.
  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.stopPropagation()
      event.preventDefault()
      setOpen(false)
      setQuery("")
      button.current?.focus()
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => {
      window.removeEventListener("keydown", onKeyDown, true)
    }
  }, [open])
  const choose = (categoryId: CategoryId) => {
    onChange(categoryId)
    close()
  }

  return (
    <div className="space-y-2">
      <button
        ref={button}
        id={id}
        type="button"
        aria-labelledby={`${id}-label ${id}`}
        aria-expanded={open}
        aria-describedby={describedBy}
        onClick={() => {
          if (open) close()
          else setOpen(true)
        }}
        className="flex h-12 w-full items-center justify-between gap-3 rounded-2xl bg-secondary px-4 text-left text-base outline-ring focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <span
          className={cn(
            "truncate",
            chosen === undefined && noneLabel === undefined && "text-muted-foreground",
          )}
        >
          {chosen === undefined ? (noneLabel ?? placeholder) : categoryPath(categories, chosen.id)}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      {open && (
        <div className="rounded-2xl border border-border p-2">
          <SearchField
            label={m.category_filter()}
            value={query}
            onChange={setQuery}
            focusOnMount
            onEnter={() => {
              // The first whose own path matches, not a parent listed only to place one.
              const wanted = fold(query.trim())
              if (wanted === "") return
              const best = groups
                .flatMap(({ placed }) => placed)
                .find(({ category }) =>
                  fold(categoryPath(categories, category.id)).includes(wanted),
                )
              if (best) choose(best.category.id)
            }}
          />
          <CollapseAllButton collapse={collapse} />
          {noneLabel !== undefined && query.trim() === "" && (
            <button
              type="button"
              aria-pressed={value === ""}
              onClick={() => {
                onClear?.()
                close()
              }}
              className={cn(
                "flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-2 text-left outline-ring hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2",
                value === "" && "bg-primary/10",
              )}
            >
              {noneLabel}
              {value === "" && <Check className="size-4" aria-hidden />}
            </button>
          )}
          <fieldset
            aria-label={m.category_list()}
            className="mt-2 max-h-56 space-y-2 overflow-y-auto"
          >
            {groups.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {m.category_no_match()}
              </p>
            )}
            {groups.map(({ kind, placed }) => (
              <div key={kind}>
                <p className="px-2 py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {kindHeading[kind]()}
                </p>
                <ul>
                  {placed.map(({ category, depth }) => (
                    <li
                      key={category.id}
                      className="flex items-center"
                      style={{ paddingLeft: `${depth * 1.5}rem` }}
                    >
                      <CollapseToggle
                        collapse={collapse}
                        id={category.id}
                        name={categoryPath(categories, category.id)}
                      />
                      <button
                        type="button"
                        aria-label={categoryPath(categories, category.id)}
                        aria-pressed={category.id === value}
                        onClick={() => {
                          choose(category.id)
                        }}
                        className={cn(
                          "flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-xl px-2 text-left outline-ring hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2",
                          depth === 0 && "font-semibold",
                          category.id === value && "bg-primary/10",
                        )}
                      >
                        {categoryName(category)}
                        {category.id === value && <Check className="size-4" aria-hidden />}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  )
}
