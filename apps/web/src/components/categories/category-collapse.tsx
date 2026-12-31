import type { Category, CategoryId } from "@ballast/core"
import { ChevronDown, ChevronRight } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button.tsx"
import { m } from "@/paraglide/messages.js"

/**
 * Which parent Categories are folded in a list. A filtered list starts with
 * every match showing, can be folded too, and leaves the unfiltered folds as
 * they were.
 */
export const useCategoryCollapse = (
  categories: readonly Category[],
  query: string,
  { startCollapsed = false } = {},
) => {
  const parents = new Set(categories.flatMap((c) => (c.parentId === null ? [] : [c.parentId])))
  const [collapsed, setCollapsed] = useState<ReadonlySet<CategoryId>>(
    () => new Set(startCollapsed ? parents : []),
  )
  // Folds made while filtering belong to that search only.
  const [searched, setSearched] = useState<{ query: string; ids: ReadonlySet<CategoryId> }>()
  const filtering = query.trim() !== ""
  const searchedIds = searched?.query === query ? searched.ids : new Set<CategoryId>()
  const collapsedIds = filtering ? searchedIds : collapsed
  const setFolds = (ids: ReadonlySet<CategoryId>) => {
    if (filtering) setSearched({ query, ids })
    else setCollapsed(ids)
  }
  const allCollapsed = [...parents].every((id) => collapsedIds.has(id))

  const parentOf = (id: CategoryId) => categories.find((c) => c.id === id)?.parentId ?? null

  const isHidden = ({ parentId }: Category): boolean => {
    let id = parentId
    while (id !== null) {
      if (collapsedIds.has(id)) return true
      id = parentOf(id)
    }
    return false
  }

  return {
    parents,
    allCollapsed,
    isHidden,
    isExpanded: (id: CategoryId) => !collapsedIds.has(id),
    toggle: (id: CategoryId) => {
      const next = new Set(collapsedIds)
      if (!next.delete(id)) next.add(id)
      setFolds(next)
    },
    toggleAll: () => {
      setFolds(allCollapsed ? new Set() : parents)
    },
    /** Unfolds `parentId` and everything above it. */
    reveal: (parentId: CategoryId | null) => {
      const next = new Set(collapsed)
      let id = parentId
      while (id !== null) {
        next.delete(id)
        id = parentOf(id)
      }
      setCollapsed(next)
    },
  }
}

type Collapse = ReturnType<typeof useCategoryCollapse>

/** The chevron before a row: folds a parent, and keeps other rows aligned. */
export function CollapseToggle({
  collapse,
  id,
  name,
}: Readonly<{ collapse: Collapse; id: CategoryId; name: string }>) {
  if (!collapse.parents.has(id)) return <span aria-hidden className="size-11 shrink-0" />
  const expanded = collapse.isExpanded(id)
  const Chevron = expanded ? ChevronDown : ChevronRight
  return (
    <button
      type="button"
      aria-label={expanded ? m.categories_collapse({ name }) : m.categories_expand({ name })}
      aria-expanded={expanded}
      onClick={() => {
        collapse.toggle(id)
      }}
      className="grid size-11 shrink-0 place-items-center rounded-xl text-muted-foreground outline-ring transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2"
    >
      <Chevron className="size-4" aria-hidden />
    </button>
  )
}

export function CollapseAllButton({ collapse }: Readonly<{ collapse: Collapse }>) {
  if (collapse.parents.size === 0) return null
  return (
    <div className="flex justify-end">
      <Button
        type="button"
        variant="ghost"
        className="h-10 rounded-xl"
        onClick={collapse.toggleAll}
      >
        {collapse.allCollapsed ? m.categories_expand_all() : m.categories_collapse_all()}
      </Button>
    </div>
  )
}
