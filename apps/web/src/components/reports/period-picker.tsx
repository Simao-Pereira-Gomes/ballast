import { formatMonth } from "@ballast/core"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

export interface PeriodChoice {
  readonly from: string
  readonly to?: string
}

/** The months, as `YYYY-MM`, the charts and the Expense breakdown cover. */
export function PeriodPicker({
  from,
  to,
  choices,
  onPeriodChange,
}: Readonly<{
  from: string
  to: string
  choices: readonly string[]
  onPeriodChange: (period: PeriodChoice) => void
}>) {
  return (
    <section aria-labelledby="period" className="mt-6 rounded-3xl bg-card p-5 shadow-sm">
      <h2 id="period" className="sr-only">
        {m.reports_period_title()}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <MonthSelect
          id="period-from"
          label={m.reports_from()}
          value={from}
          choices={choices}
          onChoose={(chosen) => {
            onPeriodChange(from === to ? { from: chosen } : { from: chosen, to })
          }}
        />
        <MonthSelect
          id="period-to"
          label={m.reports_to()}
          value={to === from ? "" : to}
          choices={choices}
          blank={m.reports_same_month()}
          onChoose={(chosen) => {
            onPeriodChange(chosen === "" ? { from } : { from, to: chosen })
          }}
        />
      </div>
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
