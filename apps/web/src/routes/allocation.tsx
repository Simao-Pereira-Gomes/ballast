import { createFileRoute } from "@tanstack/react-router"
import { AllocationPage } from "../components/allocation/allocation-page.tsx"
import { getAllocationStatus } from "../server/functions/allocation.ts"

export const Route = createFileRoute("/allocation")({
  loader: () => getAllocationStatus(),
  component: AllocationRoute,
})

function AllocationRoute() {
  return <AllocationPage state={Route.useLoaderData()} />
}
