import { createFileRoute, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { FinancialProfilePage } from "../components/allocation/financial-profile-page.tsx"
import { getFinancialProfile, saveFinancialProfile } from "../server/functions/financial-profile.ts"

export const Route = createFileRoute("/allocation_/profile")({
  loader: () => getFinancialProfile(),
  // The form's fields keep what they first show, so it must never open on cached data.
  gcTime: 0,
  component: FinancialProfileRoute,
})

function FinancialProfileRoute() {
  const { profile, estimate, needsEstimate } = Route.useLoaderData()
  const router = useRouter()
  const save = useServerFn(saveFinancialProfile)

  return (
    <FinancialProfilePage
      profile={profile}
      estimate={estimate}
      needsEstimate={needsEstimate}
      onSave={async (details) => {
        const result = await save({ data: details })
        // On problems too: the history may since have become too short, asking for the estimate.
        await router.invalidate()
        if (result.ok) await router.navigate({ to: "/allocation" })
        return result
      }}
    />
  )
}
