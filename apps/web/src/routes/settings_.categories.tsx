import { createFileRoute, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CategoriesPage } from "../components/categories/categories-page.tsx"
import {
  createCategory,
  deleteCategory,
  editCategory,
  getCategorySettings,
} from "../server/functions/categories.ts"

export const Route = createFileRoute("/settings_/categories")({
  loader: () => getCategorySettings(),
  component: CategoriesRoute,
})

function CategoriesRoute() {
  const { categories, uses, rules } = Route.useLoaderData()
  const router = useRouter()
  const add = useServerFn(createCategory)
  const change = useServerFn(editCategory)
  const remove = useServerFn(deleteCategory)

  const refreshAfter = async <R extends { readonly ok: boolean; readonly reason?: string }>(
    result: R,
  ): Promise<R> => {
    if (result.ok || result.reason === "gone") await router.invalidate()
    return result
  }

  return (
    <CategoriesPage
      categories={categories}
      uses={uses}
      rules={rules}
      onAdd={async (details) => refreshAfter(await add({ data: details }))}
      onChange={async (category, changes) =>
        refreshAfter(await change({ data: { categoryId: category.id, ...changes } }))
      }
      onRemove={async (category, moveTo) =>
        refreshAfter(await remove({ data: { categoryId: category.id, moveTo } }))
      }
    />
  )
}
