import { Share, formatMonth } from "@ballast/core"
import type { Money } from "@ballast/core"
import { ChartColumn } from "lucide-react"
import { Tabs } from "radix-ui"
import { useState } from "react"
import { ExpenseBreakdownSection } from "@/components/reports/expense-breakdown.tsx"
import type { ExpenseReport } from "@/components/reports/expense-breakdown.tsx"
import { PeriodPicker } from "@/components/reports/period-picker.tsx"
import type { PeriodChoice } from "@/components/reports/period-picker.tsx"
import { TrendChart } from "@/components/reports/trend-charts.tsx"
import type { TrendMonth } from "@/components/reports/trend-charts.tsx"
import { CompactEmpty } from "@/components/shell/compact-empty.tsx"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { formatMoney } from "@/ui/format.ts"

interface MonthReport {
  /** ISO year and month, e.g. "2026-03". */
  readonly month: string
  readonly inProgress: boolean
  readonly unreviewed: number
  readonly revenue: Money.Money
  readonly expenses: Money.Money
  readonly netSavings: Money.Money
  readonly savingsRate: Share.Share | null
}

/**
 * The chosen period in tabs, so each view fits without a long scroll: Revenue
 * and Expenses, Net Savings, Expenses by Category, and each month's figures
 * and savings rate, newest first.
 */
export function ReportsPage({
  months,
  expenses,
  trend,
  onPeriodChange,
}: Readonly<{
  months: readonly MonthReport[]
  expenses: ExpenseReport
  trend: readonly TrendMonth[]
  onPeriodChange: (period: PeriodChoice) => void
}>) {
  const [opened, setOpened] = useState<string>()
  const views = [
    ["flows", m.reports_tab_flows()],
    ["savings", m.reports_net_savings()],
    ["categories", m.reports_tab_categories()],
    ["months", m.reports_tab_months()],
  ] as const

  const inPeriod = months.filter(
    (month) => month.month >= expenses.from && month.month <= expenses.to,
  )

  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-6 pb-28 md:pt-10">
      <h1 className="text-2xl font-black tracking-tight">{m.reports_title()}</h1>
      {months.length === 0 ? (
        <div className="mt-6">
          <CompactEmpty
            icon={<ChartColumn className="size-5" aria-hidden />}
            title={m.reports_empty_title()}
            body={m.reports_empty_body()}
          />
        </div>
      ) : (
        <>
          <PeriodPicker
            from={expenses.from}
            to={expenses.to}
            choices={choices(months, expenses)}
            onPeriodChange={onPeriodChange}
          />
          <Tabs.Root defaultValue="flows" className="mt-3">
            <Tabs.List
              aria-label={m.reports_views()}
              className="grid grid-cols-2 gap-1 rounded-2xl bg-card p-1 shadow-sm sm:grid-cols-4"
            >
              {views.map(([value, label]) => (
                <Tabs.Trigger
                  key={value}
                  value={value}
                  className="min-h-11 rounded-xl px-2 text-sm font-semibold text-muted-foreground outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2 data-[state=active]:bg-secondary data-[state=active]:text-foreground"
                >
                  {label}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            {(["flows", "savings"] as const).map((kind) => (
              <Tabs.Content key={kind} value={kind}>
                <TrendChart
                  kind={kind}
                  months={trend}
                  categories={expenses.categories}
                  opened={opened}
                  onOpenedChange={setOpened}
                />
              </Tabs.Content>
            ))}
            <Tabs.Content value="categories">
              <ExpenseBreakdownSection report={expenses} />
            </Tabs.Content>
            <Tabs.Content value="months">
              {inPeriod.length === 0 && (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {m.reports_no_months()}
                </p>
              )}
              <ul className="mt-3 space-y-3">
                {inPeriod.map((month) => (
                  <Month key={month.month} report={month} />
                ))}
              </ul>
            </Tabs.Content>
          </Tabs.Root>
        </>
      )}
    </main>
  )
}

/** The months to choose between, newest first: those with Transactions and those chosen. */
const choices = (months: readonly MonthReport[], { currentMonth, from, to }: ExpenseReport) =>
  [...new Set([...months.map((month) => month.month), currentMonth, from, to])]
    .toSorted()
    .toReversed()

function Month({ report }: Readonly<{ report: MonthReport }>) {
  const heading = `month-${report.month}`
  return (
    <li>
      <section aria-labelledby={heading} className="rounded-3xl bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id={heading} className="text-lg font-semibold first-letter:uppercase">
            {formatMonth(Temporal.PlainYearMonth.from(report.month), getLocale())}
          </h2>
          {report.inProgress && (
            <span className="rounded-full bg-secondary px-3 py-0.5 text-xs font-semibold text-secondary-foreground">
              {m.reports_in_progress()}
            </span>
          )}
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Figure label={m.reports_revenue()} value={formatMoney(report.revenue)} />
          <Figure label={m.reports_expenses()} value={formatMoney(report.expenses)} />
          <Figure label={m.reports_net_savings()} value={formatMoney(report.netSavings)} />
          <Figure
            label={m.reports_savings_rate()}
            value={
              report.savingsRate === null ? "—" : Share.format(report.savingsRate, getLocale())
            }
          />
        </dl>
        {report.unreviewed > 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            {m.reports_unreviewed({ count: report.unreviewed })}
          </p>
        )}
      </section>
    </li>
  )
}

function Figure({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="mt-1 font-semibold tabular-nums">{value}</dd>
    </div>
  )
}
