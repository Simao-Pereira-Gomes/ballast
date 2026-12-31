import { createFileRoute } from "@tanstack/react-router"
import { AllocationPage } from "../components/allocation/allocation-page.tsx"
import { getReserveTarget } from "../server/functions/reserve-target.ts"

export const Route = createFileRoute("/allocation")({
  loader: () => getReserveTarget(),
  component: AllocationRoute,
})

function AllocationRoute() {
  return <AllocationPage state={Route.useLoaderData()} />
}
