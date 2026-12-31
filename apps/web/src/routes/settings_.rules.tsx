import { createFileRoute } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { RulesPage } from "../components/rules/rules-page.tsx"
import {
  addRule,
  applyRulesToPast,
  changeRule,
  getRulesPage,
  moveRule,
  previewRuleReapplication,
  removeRule,
} from "../server/functions/rules.ts"
import { useRefreshAfter } from "../ui/use-refresh-after.ts"

export const Route = createFileRoute("/settings_/rules")({
  loader: () => getRulesPage(),
  component: RulesRoute,
})

function RulesRoute() {
  const { rules, categories } = Route.useLoaderData()
  const add = useServerFn(addRule)
  const change = useServerFn(changeRule)
  const move = useServerFn(moveRule)
  const remove = useServerFn(removeRule)
  const preview = useServerFn(previewRuleReapplication)
  const reapply = useServerFn(applyRulesToPast)

  const refreshAfter = useRefreshAfter()

  return (
    <RulesPage
      rules={rules}
      categories={categories}
      onAdd={async (details) => refreshAfter(await add({ data: details }))}
      onEdit={async (rule, details) =>
        refreshAfter(await change({ data: { ruleId: rule.id, ...details } }))
      }
      onMove={async (rule, direction) =>
        refreshAfter(await move({ data: { ruleId: rule.id, direction } }))
      }
      onDelete={async (rule) => refreshAfter(await remove({ data: { ruleId: rule.id } }))}
      onPreviewReapply={() => preview()}
      onReapply={async () => {
        const applied = await refreshAfter(await reapply())
        return applied.value
      }}
    />
  )
}
