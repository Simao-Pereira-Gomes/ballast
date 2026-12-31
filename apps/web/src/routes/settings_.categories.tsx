import { createFileRoute } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CategoriesPage } from "../components/categories/categories-page.tsx"
import {
  createCategory,
  deleteCategory,
  editCategory,
  getCategorySettings,
} from "../server/functions/categories.ts"
import { useRefreshAfter } from "../ui/use-refresh-after.ts"

export const Route = createFileRoute("/settings_/categories")({
  loader: () => getCategorySettings(),
  component: CategoriesRoute,
})

function CategoriesRoute() {
  const { categories, uses, rules } = Route.useLoaderData()
  const add = useServerFn(createCategory)
  const change = useServerFn(editCategory)
  const remove = useServerFn(deleteCategory)

  const refreshAfter = useRefreshAfter()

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
