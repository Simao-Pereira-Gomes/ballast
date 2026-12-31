import type { Category, CategoryId } from "@ballast/core"

/** A Category and how deep it sits, the top level being 0. */
export interface PlacedCategory {
  readonly category: Category
  readonly depth: number
}

/** The Categories with each one followed by its subcategories. */
export const inTreeOrder = (
  categories: readonly Category[],
  parentId: CategoryId | null = null,
  depth = 0,
): readonly PlacedCategory[] =>
  categories
    .filter((category) => category.parentId === parentId)
    .flatMap((category) =>
      [{ category, depth }].concat(inTreeOrder(categories, category.id, depth + 1)),
    )
