import { createFileRoute, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { RuleSetPage } from "../components/rule-set/rule-set-page.tsx"
import { getRuleSetVersions, restoreRuleSet, saveRuleSet } from "../server/functions/rule-set.ts"

export const Route = createFileRoute("/settings_/rule-set")({
  validateSearch: (search: Record<string, unknown>): { version?: number } =>
    typeof search["version"] === "number" ? { version: search["version"] } : {},
  loader: () => getRuleSetVersions(),
  // The form's fields keep what they first show, so it must never open on cached data.
  gcTime: 0,
  component: RuleSetRoute,
})

function RuleSetRoute() {
  const versions = Route.useLoaderData()
  const { version } = Route.useSearch()
  const router = useRouter()
  const save = useServerFn(saveRuleSet)
  const restore = useServerFn(restoreRuleSet)
  const basedOn = versions[0]?.ruleSet.version ?? 0

  return (
    <RuleSetPage
      versions={versions}
      shown={version}
      onSave={async (values) => {
        const result = await save({ data: { basedOn, values } })
        // A stale form stays as typed, so nothing is lost before the Owner reloads.
        if (result.ok) await router.invalidate()
        return result
      }}
      onRestore={async (earlier) => {
        const result = await restore({ data: { basedOn, version: earlier } })
        // Refused: stay on the earlier version, so the Owner sees why.
        if (result.ok) {
          await router.invalidate()
          await router.navigate({ to: "/settings/rule-set", search: {} })
        }
        return result
      }}
    />
  )
}
