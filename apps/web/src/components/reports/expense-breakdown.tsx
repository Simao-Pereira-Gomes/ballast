import type { Category, ExpenseBreakdown, Money } from "@ballast/core"
import { m } from "@/paraglide/messages.js"
import { categoryName } from "@/ui/category-names.ts"
import { inTreeOrder } from "@/ui/category-tree.ts"
import { barScale } from "@/ui/chart-scale.ts"
import type { BarScale } from "@/ui/chart-scale.ts"
import { formatMoney } from "@/ui/format.ts"

export interface ExpenseReport extends ExpenseBreakdown {
  /** Months are ISO year and month, e.g. "2026-03". */
  readonly currentMonth: string
  readonly from: string
  readonly to: string
  readonly categories: readonly Category[]
}

interface Row {
  readonly key: string
  readonly name: string
  readonly depth: number
  readonly total: Money.Money
}

/** Expenses of a month or range, by Essential and by Category. */
export function ExpenseBreakdownSection({ report }: Readonly<{ report: ExpenseReport }>) {
  const { categories } = report
  const totals = new Map(report.byCategory.map((row) => [row.categoryId, row.total]))
  const rows = inTreeOrder(categories).flatMap<Row>(({ category, depth }) => {
    const total = totals.get(category.id)
    return total === undefined
      ? []
      : [{ key: category.id, name: categoryName(category), depth, total }]
  })
  const uncategorised = totals.get(null)
  if (uncategorised !== undefined) {
    rows.push({
      key: "uncategorised",
      name: m.reports_uncategorised(),
      depth: 0,
      total: uncategorised,
    })
  }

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
  const scale = barScale(rows.map((row) => row.total.cents))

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

      {rows.length === 0 ? (
        <p className="mt-5 text-sm text-muted-foreground">{m.reports_no_expenses()}</p>
      ) : (
        <ul aria-labelledby="breakdown" className="mt-5 divide-y">
          {rows.map((row) => (
            <li key={row.key} className="py-2">
              <div
                className="flex items-baseline justify-between gap-3"
                style={{ paddingInlineStart: `${row.depth}rem` }}
              >
                <span className={row.depth === 0 ? "min-w-0 font-semibold" : "min-w-0"}>
                  {row.name}
                </span>
                <span className="tabular-nums">{formatMoney(row.total)}</span>
              </div>
              <CategoryBar scale={scale} cents={row.total.cents} />
            </li>
          ))}
        </ul>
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

/** A Category's total on the scale all rows share; Refunds can take it left of zero. */
function CategoryBar({ scale, cents }: Readonly<{ scale: BarScale; cents: bigint }>) {
  const { start, size } = scale.bar(cents)
  return (
    <div aria-hidden className="relative mt-1 h-2">
      <span
        className={`absolute inset-y-0 bg-chart-expenses ${cents < 0n ? "rounded-l" : "rounded-r"}`}
        style={{ left: `${start}%`, width: `${size}%` }}
      />
      {scale.zero > 0 && (
        <span
          className="absolute -inset-y-0.5 w-px bg-muted-foreground"
          style={{ left: `${scale.zero}%` }}
        />
      )}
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
