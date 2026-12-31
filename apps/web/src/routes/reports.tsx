import { createFileRoute } from "@tanstack/react-router"
import { ReportsPage } from "../components/reports/reports-page.tsx"
import { getMonthlyReport } from "../server/functions/reports.ts"

export const Route = createFileRoute("/reports")({
  loader: () => getMonthlyReport(),
  component: ReportsRoute,
})

function ReportsRoute() {
  return <ReportsPage months={Route.useLoaderData()} />
}
