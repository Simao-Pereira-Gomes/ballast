import type { Category, ExpenseBreakdown, Money } from "@ballast/core"
import { CategoryBars } from "@/components/reports/category-bars.tsx"
import { m } from "@/paraglide/messages.js"
import { formatMoney } from "@/ui/format.ts"

export interface ExpenseReport extends ExpenseBreakdown {
  /** Months are ISO year and month, e.g. "2026-03". */
  readonly currentMonth: string
  readonly from: string
  readonly to: string
  readonly categories: readonly Category[]
}

/** Expenses of a month or range, by Essential and by Category. */
export function ExpenseBreakdownSection({ report }: Readonly<{ report: ExpenseReport }>) {
  const { categories } = report
  const parts = [
    { label: m.category_essential(), amount: report.essential, color: "bg-chart-expenses" },
    {
      label: m.category_not_essential(),
      amount: report.nonEssential,
      color: "bg-chart-non-essential",
    },
    {
      label: m.reports_uncategorised(),
      amount: report.uncategorised,
      color: "bg-chart-uncategorised",
    },
  ]

  return (
    <section aria-labelledby="breakdown" className="mt-3 rounded-3xl bg-card p-5 shadow-sm">
      <h2 id="breakdown" className="text-lg font-semibold">
        {m.reports_breakdown_title()}
      </h2>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Amount label={m.reports_expenses()} value={formatMoney(report.total)} />
        {parts.map((part) => (
          <Amount
            key={part.label}
            label={part.label}
            value={formatMoney(part.amount)}
            swatch={part.color}
          />
        ))}
      </dl>
      <EssentialSplit parts={parts} />

      {report.byCategory.length === 0 ? (
        <p className="mt-5 text-sm text-muted-foreground">{m.reports_no_expenses()}</p>
      ) : (
        <CategoryBars
          labelledBy="breakdown"
          categories={categories}
          totals={report.byCategory}
          color="bg-chart-expenses"
        />
      )}
    </section>
  )
}

/**
 * One bar split into the Essential, non-Essential and unknown shares, keyed by
 * the amounts above it. A share that Refunds turned negative has no segment.
 */
function EssentialSplit({
  parts,
}: Readonly<{
  parts: readonly { label: string; amount: Money.Money; color: string }[]
}>) {
  const shown = parts.filter((part) => part.amount.cents > 0n)
  if (shown.length === 0) return null

  return (
    <div
      aria-hidden
      data-testid="essential-split"
      className="mt-4 flex h-4 gap-0.5 overflow-hidden rounded"
    >
      {shown.map((part) => (
        <span
          key={part.label}
          className={part.color}
          style={{ flexGrow: Number(part.amount.cents), flexBasis: 0 }}
        />
      ))}
    </div>
  )
}

function Amount({
  label,
  value,
  swatch,
}: Readonly<{ label: string; value: string; swatch?: string }>) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {swatch !== undefined && (
          <span aria-hidden className={`mr-1.5 inline-block size-2.5 rounded-sm ${swatch}`} />
        )}
        {label}
      </dt>
      <dd className="mt-1 font-semibold tabular-nums">{value}</dd>
    </div>
  )
}
