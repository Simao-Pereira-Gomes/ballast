import type { Category, CategoryId } from "@ballast/core"

/** The Categories as they will be once `id` is removed: its subcategories move up. */
export const afterRemoving = (
  categories: readonly Category[],
  id: CategoryId,
): readonly Category[] => {
  const parentId = categories.find((category) => category.id === id)?.parentId ?? null
  return categories
    .filter((category) => category.id !== id)
    .map((category) =>
      category.parentId === id ? Object.assign({}, category, { parentId }) : category,
    )
}
