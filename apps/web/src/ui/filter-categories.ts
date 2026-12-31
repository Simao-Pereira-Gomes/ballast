import type { Category } from "@ballast/core"
import { categoryPath } from "./category-names.ts"

/** Folds case and accents, so "saude" finds "Saúde". */
export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()

/**
 * The Categories whose name, or an ancestor's, contains the query, each with
 * the ancestors it sits under. So a matching parent keeps all its
 * subcategories, and a matching subcategory only its parents. A blank query
 * keeps them all.
 */
export const filterCategories = (
  categories: readonly Category[],
  query: string,
): readonly Category[] => {
  const wanted = fold(query.trim())
  if (wanted === "") return categories
  const byId = new Map(categories.map((category) => [category.id, category]))
  const kept = new Set<Category>()
  for (const category of categories) {
    if (!fold(categoryPath(categories, category.id)).includes(wanted)) continue
    let current: Category | undefined = category
    while (current !== undefined) {
      kept.add(current)
      current = current.parentId === null ? undefined : byId.get(current.parentId)
    }
  }
  return categories.filter((category) => kept.has(category))
}
