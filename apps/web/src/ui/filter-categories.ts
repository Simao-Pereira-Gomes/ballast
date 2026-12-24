import type { Category } from "@ballast/core"
import { categoryName } from "./category-names.ts"

/** Folds case and accents, so "saude" finds "Saúde". */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()

/**
 * The Categories whose own name contains the query, each with the ancestors it
 * sits under. A blank query keeps them all.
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
    if (!fold(categoryName(category)).includes(wanted)) continue
    let current: Category | undefined = category
    while (current !== undefined) {
      kept.add(current)
      current = current.parentId === null ? undefined : byId.get(current.parentId)
    }
  }
  return categories.filter((category) => kept.has(category))
}
