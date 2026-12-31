import { Share, formatMonth } from "@ballast/core"
import type { Money } from "@ballast/core"
import { ChartColumn } from "lucide-react"
import { ExpenseBreakdownSection } from "@/components/reports/expense-breakdown.tsx"
import type { ExpenseReport, PeriodChoice } from "@/components/reports/expense-breakdown.tsx"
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
 * The Expense breakdown of the chosen period, then each month's Revenue,
 * Expenses, Net Savings and savings rate, newest first.
 */
export function ReportsPage({
  months,
  expenses,
  onPeriodChange,
}: Readonly<{
  months: readonly MonthReport[]
  expenses: ExpenseReport
  onPeriodChange: (period: PeriodChoice) => void
}>) {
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
          <ExpenseBreakdownSection
            report={expenses}
            months={months.map((month) => month.month)}
            onPeriodChange={onPeriodChange}
          />
          <ul className="mt-3 space-y-3">
            {months.map((month) => (
              <Month key={month.month} report={month} />
            ))}
          </ul>
        </>
      )}
    </main>
  )
}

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
