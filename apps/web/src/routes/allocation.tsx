import { createFileRoute } from "@tanstack/react-router"
import { AllocationPage } from "../components/allocation/allocation-page.tsx"
import { getFinancialProfile } from "../server/functions/financial-profile.ts"

export const Route = createFileRoute("/allocation")({
  loader: () => getFinancialProfile(),
  component: AllocationRoute,
})

function AllocationRoute() {
  const { profile } = Route.useLoaderData()
  return <AllocationPage hasProfile={profile !== null} />
}
