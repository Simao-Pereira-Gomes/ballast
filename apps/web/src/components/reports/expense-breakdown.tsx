import { formatMonth } from "@ballast/core"
import type { Category, ExpenseBreakdown, Money } from "@ballast/core"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { categoryName } from "@/ui/category-names.ts"
import { inTreeOrder } from "@/ui/category-tree.ts"
import { formatMoney } from "@/ui/format.ts"

export interface ExpenseReport extends ExpenseBreakdown {
  /** Months are ISO year and month, e.g. "2026-03". */
  readonly currentMonth: string
  readonly from: string
  readonly to: string
  readonly categories: readonly Category[]
}

export interface PeriodChoice {
  readonly from: string
  readonly to?: string
}

interface Row {
  readonly key: string
  readonly name: string
  readonly depth: number
  readonly total: Money.Money
}

/** Expenses of a month or range, by Essential and by Category. */
export function ExpenseBreakdownSection({
  report,
  months,
  onPeriodChange,
}: Readonly<{
  report: ExpenseReport
  /** The months with Transactions. */
  months: readonly string[]
  onPeriodChange: (period: PeriodChoice) => void
}>) {
  const { from, to, categories } = report
  const choices = [...new Set([...months, report.currentMonth, from, to])].toSorted().toReversed()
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

  return (
    <section aria-labelledby="breakdown" className="mt-6 rounded-3xl bg-card p-5 shadow-sm">
      <h2 id="breakdown" className="text-lg font-semibold">
        {m.reports_breakdown_title()}
      </h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <MonthSelect
          id="breakdown-from"
          label={m.reports_from()}
          value={from}
          choices={choices}
          onChoose={(chosen) => {
            onPeriodChange(from === to ? { from: chosen } : { from: chosen, to })
          }}
        />
        <MonthSelect
          id="breakdown-to"
          label={m.reports_to()}
          value={to === from ? "" : to}
          choices={choices}
          blank={m.reports_same_month()}
          onChoose={(chosen) => {
            onPeriodChange(chosen === "" ? { from } : { from, to: chosen })
          }}
        />
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Amount label={m.reports_expenses()} value={formatMoney(report.total)} />
        <Amount label={m.category_essential()} value={formatMoney(report.essential)} />
        <Amount label={m.category_not_essential()} value={formatMoney(report.nonEssential)} />
        <Amount label={m.reports_uncategorised()} value={formatMoney(report.uncategorised)} />
      </dl>

      {rows.length === 0 ? (
        <p className="mt-5 text-sm text-muted-foreground">{m.reports_no_expenses()}</p>
      ) : (
        <ul aria-labelledby="breakdown" className="mt-5 divide-y">
          {rows.map((row) => (
            <li
              key={row.key}
              className="flex items-baseline justify-between gap-3 py-2"
              style={{ paddingInlineStart: `${row.depth}rem` }}
            >
              <span className={row.depth === 0 ? "min-w-0 font-semibold" : "min-w-0"}>
                {row.name}
              </span>
              <span className="tabular-nums">{formatMoney(row.total)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function MonthSelect({
  id,
  label,
  value,
  choices,
  blank,
  onChoose,
}: Readonly<{
  id: string
  label: string
  value: string
  choices: readonly string[]
  /** The wording of a first, empty choice, if there is one. */
  blank?: string
  onChoose: (month: string) => void
}>) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          onChoose(event.target.value)
        }}
        className="mt-1 h-11 w-full rounded-2xl bg-secondary px-4 text-base outline-ring focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {blank !== undefined && <option value="">{blank}</option>}
        {choices.map((month) => (
          <option key={month} value={month}>
            {formatMonth(Temporal.PlainYearMonth.from(month), getLocale())}
          </option>
        ))}
      </select>
    </div>
  )
}

function Amount({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="mt-1 font-semibold tabular-nums">{value}</dd>
    </div>
  )
}
