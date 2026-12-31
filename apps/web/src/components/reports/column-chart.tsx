import { Money, formatMonth, formatShortMonth } from "@ballast/core"
import { useState } from "react"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { chartScale } from "@/ui/chart-scale.ts"
import { formatMoney } from "@/ui/format.ts"

export interface Series {
  readonly label: string
  /** The background class of a column, which may depend on its sign. */
  readonly color: (cents: bigint) => string
}

export interface ChartMonth {
  /** ISO year and month, e.g. "2026-03". */
  readonly month: string
  readonly inProgress: boolean
  /** One amount for each series, in their order. */
  readonly amounts: readonly Money.Money[]
}

/**
 * Columns for each month, oldest first, from a zero line that negative amounts
 * hang below. Pointing at or tabbing to a month reads out its figures, and
 * clicking or tapping it opens it.
 * A long period scrolls sideways, showing the newest months first.
 */
export function ColumnChart({
  series,
  months,
  onOpen,
  opened,
}: Readonly<{
  series: readonly Series[]
  months: readonly ChartMonth[]
  onOpen: (month: string, from: HTMLButtonElement) => void
  /** The month whose breakdown is showing. */
  opened: string | undefined
}>) {
  const [chosen, setChosen] = useState<string>()
  const selected = months.find((month) => month.month === chosen) ?? months.at(-1)
  if (selected === undefined) return null
  const scale = chartScale(months.flatMap((month) => month.amounts.map((amount) => amount.cents)))
  const ticks = scale.ticks.map((cents) => ({
    cents,
    label: formatMoney(Money.eur(cents)),
    bottom: `${scale.at(cents)}%`,
  }))
  const widest = ticks.reduce((a, b) => (b.label.length > a.length ? b.label : a), "")

  return (
    <div className="mt-3">
      <fieldset className="min-w-0 text-sm">
        <legend className="sr-only">{m.reports_selected_month()}</legend>
        <p className="font-semibold first-letter:uppercase">
          {longName(selected.month)}
          {selected.inProgress && (
            <span className="font-normal text-muted-foreground">
              {" · "}
              {m.reports_in_progress()}
            </span>
          )}
        </p>
        <dl className="flex flex-wrap gap-x-5">
          {series.map((one, index) => {
            const amount = selected.amounts[index] ?? Money.eur(0n)
            return (
              <div key={one.label} className="flex items-center gap-1.5">
                <span aria-hidden className={`size-2.5 rounded-sm ${one.color(amount.cents)}`} />
                <dt className="text-muted-foreground">{one.label}</dt>{" "}
                <dd className="font-semibold tabular-nums">{formatMoney(amount)}</dd>
              </div>
            )
          })}
        </dl>
      </fieldset>

      <div className="mt-2 flex gap-2">
        <div aria-hidden className="relative my-2 h-44 shrink-0 text-xs text-muted-foreground">
          {/* Holds the column as wide as its longest label. */}
          <span className="invisible whitespace-nowrap tabular-nums">{widest}</span>
          {ticks.map((tick) => (
            <span
              key={tick.cents}
              className="absolute right-0 translate-y-1/2 whitespace-nowrap tabular-nums"
              style={{ bottom: tick.bottom }}
            >
              {tick.label}
            </span>
          ))}
        </div>
        {/* Remounted for another period, so that it starts at the newest months again. */}
        <div
          key={`${months[0]?.month}-${months.at(-1)?.month}`}
          ref={scrollToEnd}
          className="min-w-0 flex-1 overflow-x-auto py-2"
        >
          <div style={{ minWidth: `${months.length * 2.25}rem` }}>
            <div className="relative h-44">
              {ticks.map((tick) => (
                <div
                  key={tick.cents}
                  aria-hidden
                  className={`absolute inset-x-0 border-t ${tick.cents === 0n ? "border-muted-foreground" : ""}`}
                  style={{ bottom: tick.bottom }}
                />
              ))}
              <div className="absolute inset-0 flex">
                {months.map((month) => (
                  <button
                    key={month.month}
                    type="button"
                    aria-label={describe(month, series)}
                    aria-current={month.month === selected.month}
                    aria-expanded={month.month === opened}
                    onPointerEnter={() => {
                      setChosen(month.month)
                    }}
                    onFocus={() => {
                      setChosen(month.month)
                    }}
                    onClick={(event) => {
                      setChosen(month.month)
                      onOpen(month.month, event.currentTarget)
                    }}
                    className={`relative flex-1 rounded-md outline-ring focus-visible:outline-2 ${month.month === selected.month ? "bg-muted/60" : ""}`}
                  >
                    <span
                      className={`absolute inset-x-1 inset-y-0 mx-auto flex max-w-12 gap-0.5 ${month.inProgress ? "opacity-60" : ""}`}
                    >
                      {series.map((one, index) => {
                        const cents = month.amounts[index]?.cents ?? 0n
                        const { start, size } = scale.bar(cents)
                        return (
                          <span key={one.label} className="relative flex-1">
                            <span
                              className={`absolute inset-x-0 ${cents < 0n ? "rounded-b" : "rounded-t"} ${one.color(cents)}`}
                              style={{ bottom: `${start}%`, height: `${size}%` }}
                            />
                          </span>
                        )
                      })}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div aria-hidden className="mt-3 flex text-center text-xs text-muted-foreground">
              {months.map((month, index) => (
                <span key={month.month} className="flex-1">
                  {formatShortMonth(Temporal.PlainYearMonth.from(month.month), getLocale())}
                  {month.inProgress && "*"}
                  {(index === 0 || month.month.endsWith("-01")) && (
                    <span className="block">{month.month.slice(0, 4)}</span>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
      {months.some((month) => month.inProgress) && (
        <p className="mt-2 text-xs text-muted-foreground">{m.reports_faded_month()}</p>
      )}
    </div>
  )
}

const scrollToEnd = (element: HTMLDivElement | null) => {
  if (element !== null) element.scrollLeft = element.scrollWidth
}

const longName = (month: string) => formatMonth(Temporal.PlainYearMonth.from(month), getLocale())

/** A month's figures in one line, for whoever reaches its column without seeing it. */
const describe = (month: ChartMonth, series: readonly Series[]) =>
  [
    longName(month.month),
    ...(month.inProgress ? [m.reports_in_progress()] : []),
    ...series.map(
      (one, index) => `${one.label} ${formatMoney(month.amounts[index] ?? Money.eur(0n))}`,
    ),
  ].join(", ")
