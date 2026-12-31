import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { ReportsPage } from "../components/reports/reports-page.tsx"
import { getReports } from "../server/functions/reports.ts"

interface Search {
  readonly from?: string
  readonly to?: string
}

/** An ISO year and month; anything else in the address is ignored. */
const isMonth = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(value)

export const Route = createFileRoute("/reports")({
  validateSearch: ({ from, to }: Record<string, unknown>): Search => ({
    ...(isMonth(from) && { from }),
    ...(isMonth(to) && { to }),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getReports({ data: deps }),
  component: ReportsRoute,
})

function ReportsRoute() {
  const { months, expenses, trend } = Route.useLoaderData()
  const navigate = useNavigate({ from: Route.fullPath })
  return (
    <ReportsPage
      months={months}
      expenses={expenses}
      trend={trend}
      onPeriodChange={(period) => void navigate({ search: period, resetScroll: false })}
    />
  )
}
