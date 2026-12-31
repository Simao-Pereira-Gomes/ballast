import { formatMonth } from "@ballast/core"
import type { Category, CategoryTotal, Money } from "@ballast/core"
import { X } from "lucide-react"
import { CategoryBars } from "@/components/reports/category-bars.tsx"
import type { TrendMonth } from "@/components/reports/trend-charts.tsx"
import { Button } from "@/components/ui/button.tsx"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { formatMoney } from "@/ui/format.ts"

/** One month's Expenses and Revenue side by side, each charted by Category. */
export function MonthDetail({
  month,
  categories,
  onClose,
}: Readonly<{ month: TrendMonth; categories: readonly Category[]; onClose: () => void }>) {
  const name = formatMonth(Temporal.PlainYearMonth.from(month.month), getLocale())
  return (
    <section
      ref={bringIntoView}
      aria-label={m.reports_month_breakdown({ month: name })}
      className="mt-5 border-t pt-4 motion-safe:animate-in motion-safe:duration-500 motion-safe:fade-in-0"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold first-letter:uppercase">{name}</h3>
          <p className="text-sm text-muted-foreground">
            {month.inProgress
              ? m.reports_in_progress()
              : `${m.reports_net_savings()} ${formatMoney(month.netSavings)}`}
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={m.close()} onClick={onClose}>
          <X className="size-4" aria-hidden />
        </Button>
      </div>
      <div className="mt-3 grid gap-6 md:grid-cols-2">
        <Side
          id="month-expenses"
          title={m.reports_breakdown_title()}
          total={month.expenses}
          rows={month.expensesByCategory}
          categories={categories}
          color="bg-chart-expenses"
          empty={m.reports_no_expenses_month()}
        />
        <Side
          id="month-revenue"
          title={m.reports_revenue_breakdown_title()}
          total={month.revenue}
          rows={month.revenueByCategory}
          categories={categories}
          color="bg-chart-revenue"
          empty={m.reports_no_revenue_month()}
        />
      </div>
    </section>
  )
}

/** Scrolls only as far as it takes to show what just opened. */
const bringIntoView = (element: HTMLElement | null) => {
  element?.scrollIntoView({ block: "nearest", behavior: "smooth" })
}

function Side({
  id,
  title,
  total,
  rows,
  categories,
  color,
  empty,
}: Readonly<{
  id: string
  title: string
  total: Money.Money
  rows: readonly CategoryTotal[]
  categories: readonly Category[]
  color: string
  empty: string
}>) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <h4 id={id} className="text-sm font-semibold">
          {title}
        </h4>
        <span className="font-semibold tabular-nums">{formatMoney(total)}</span>
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <CategoryBars
          labelledBy={id}
          categories={categories}
          totals={rows}
          color={color}
          foldable
        />
      )}
    </section>
  )
}
