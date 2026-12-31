import type { Category, CategoryTotal, Money } from "@ballast/core"
import { useRef } from "react"
import { ColumnChart } from "@/components/reports/column-chart.tsx"
import { MonthDetail } from "@/components/reports/month-detail.tsx"
import { m } from "@/paraglide/messages.js"

export interface TrendMonth {
  /** ISO year and month, e.g. "2026-03". */
  readonly month: string
  readonly inProgress: boolean
  readonly revenue: Money.Money
  readonly expenses: Money.Money
  readonly netSavings: Money.Money
  readonly revenueByCategory: readonly CategoryTotal[]
  readonly expensesByCategory: readonly CategoryTotal[]
}

/**
 * A chart over the period, either Revenue beside Expenses or Net Savings. A
 * month in it opens its breakdown by Category underneath.
 */
export function TrendChart({
  kind,
  months,
  categories,
  opened,
  onOpenedChange,
}: Readonly<{
  kind: "flows" | "savings"
  months: readonly TrendMonth[]
  categories: readonly Category[]
  /** Kept by the page, so it carries from one chart to the other. */
  opened: string | undefined
  onOpenedChange: (month: string | undefined) => void
}>) {
  const opener = useRef<HTMLButtonElement>(null)
  const detail = months.find((month) => month.month === opened)
  const open = (month: string, from: HTMLButtonElement) => {
    opener.current = from
    onOpenedChange(month === opened ? undefined : month)
  }
  const flows = kind === "flows"

  return (
    <section aria-labelledby={kind} className="mt-3 rounded-3xl bg-card p-5 shadow-sm">
      <h2 id={kind} className="text-lg font-semibold">
        {flows ? m.reports_trend_title() : m.reports_savings_title()}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{m.reports_month_hint()}</p>
      <ColumnChart
        onOpen={open}
        opened={opened}
        series={
          flows
            ? [
                { label: m.reports_revenue(), color: () => "bg-chart-revenue" },
                { label: m.reports_expenses(), color: () => "bg-chart-expenses" },
              ]
            : [
                {
                  label: m.reports_net_savings(),
                  color: (cents) =>
                    cents < 0n ? "bg-chart-net-savings-negative" : "bg-chart-net-savings-positive",
                },
              ]
        }
        months={months.map(({ month, inProgress, revenue, expenses, netSavings }) => ({
          month,
          inProgress,
          amounts: flows ? [revenue, expenses] : [netSavings],
        }))}
      />
      {detail !== undefined && (
        <MonthDetail
          // Remounted for another month, so it fades in again.
          key={detail.month}
          month={detail}
          categories={categories}
          onClose={() => {
            onOpenedChange(undefined)
            opener.current?.focus()
          }}
        />
      )}
    </section>
  )
}
