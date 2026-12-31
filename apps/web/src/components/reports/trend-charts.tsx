import type { Money } from "@ballast/core"
import { ColumnChart } from "@/components/reports/column-chart.tsx"
import { m } from "@/paraglide/messages.js"

export interface TrendMonth {
  /** ISO year and month, e.g. "2026-03". */
  readonly month: string
  readonly inProgress: boolean
  readonly revenue: Money.Money
  readonly expenses: Money.Money
  readonly netSavings: Money.Money
}

/** Revenue beside Expenses, then Net Savings, month by month over the period. */
export function TrendCharts({ months }: Readonly<{ months: readonly TrendMonth[] }>) {
  return (
    <>
      <section aria-labelledby="trend" className="mt-3 rounded-3xl bg-card p-5 shadow-sm">
        <h2 id="trend" className="text-lg font-semibold">
          {m.reports_trend_title()}
        </h2>
        <ColumnChart
          series={[
            { label: m.reports_revenue(), color: () => "bg-chart-revenue" },
            { label: m.reports_expenses(), color: () => "bg-chart-expenses" },
          ]}
          months={months.map(({ month, inProgress, revenue, expenses }) => ({
            month,
            inProgress,
            amounts: [revenue, expenses],
          }))}
        />
      </section>
      <section aria-labelledby="savings" className="mt-3 rounded-3xl bg-card p-5 shadow-sm">
        <h2 id="savings" className="text-lg font-semibold">
          {m.reports_savings_title()}
        </h2>
        <ColumnChart
          series={[
            {
              label: m.reports_net_savings(),
              color: (cents) =>
                cents < 0n ? "bg-chart-net-savings-negative" : "bg-chart-net-savings-positive",
            },
          ]}
          months={months.map(({ month, inProgress, netSavings }) => ({
            month,
            inProgress,
            amounts: [netSavings],
          }))}
        />
      </section>
    </>
  )
}
