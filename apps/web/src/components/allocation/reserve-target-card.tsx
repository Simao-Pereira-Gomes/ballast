import { formatMonth } from "@ballast/core"
import type { EssentialBaseline, ReserveTarget } from "@ballast/core"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { employmentLabel } from "@/ui/employment-type.ts"
import { formatMoney } from "@/ui/format.ts"

const signed = (months: number) => (months > 0 ? `+${months}` : `${months}`)

function Line({ label, value }: Readonly<{ label: ReactNode; value: string }>) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  )
}

function Step({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <div className="border-t border-border pt-4">
      <h3 className="font-semibold">{title}</h3>
      <div className="mt-1 text-sm">{children}</div>
    </div>
  )
}

function Months({ target }: Readonly<{ target: ReserveTarget }>) {
  const { employment, dependents, incomes, limit } = target
  return (
    <Step title={m.reserve_months_title()}>
      <dl>
        <Line label={m.reserve_step_base()} value={`${target.baseMonths}`} />
        <Line
          label={m.reserve_step_employment({
            employment: employmentLabel[employment.employmentType](),
          })}
          value={signed(employment.months)}
        />
        <Line
          label={(dependents.atMost ? m.reserve_step_dependents_most : m.reserve_step_dependents)({
            count: dependents.count,
          })}
          value={signed(dependents.months)}
        />
        <Line
          label={m.reserve_step_incomes({ count: incomes.count })}
          value={signed(incomes.months)}
        />
        <Line label={m.reserve_step_adjustment()} value={signed(target.adjustmentMonths)} />
      </dl>
      <p className="mt-2 font-semibold">
        {m.reserve_months_total({ months: target.months })}
        {limit !== null && (
          <span className="ml-2 font-normal text-muted-foreground">
            {limit === "minimum" ? m.reserve_limit_minimum() : m.reserve_limit_maximum()}
          </span>
        )}
      </p>
    </Step>
  )
}

function Baseline({ baseline }: Readonly<{ baseline: EssentialBaseline }>) {
  const month = (value: Temporal.PlainYearMonth) => formatMonth(value, getLocale())
  return (
    <Step title={m.reserve_baseline_title()}>
      {baseline.source === "estimate" ? (
        <dl>
          <Line label={m.reserve_baseline_estimate()} value={formatMoney(baseline.amount)} />
        </dl>
      ) : (
        <>
          <p className="text-muted-foreground">
            {m.reserve_baseline_history({
              months: baseline.months,
              from: month(baseline.from),
              to: month(baseline.to),
            })}
          </p>
          <dl className="mt-1">
            <Line label={m.reserve_baseline_essential()} value={formatMoney(baseline.essential)} />
            <Line
              label={m.reserve_baseline_uncategorised()}
              value={formatMoney(baseline.uncategorised)}
            />
            <Line
              label={m.reserve_baseline_instalments()}
              value={formatMoney(baseline.instalments)}
            />
          </dl>
          {baseline.uncategorised.cents > 0n && (
            <Link to="/review" className="font-medium text-primary underline underline-offset-4">
              {m.reserve_baseline_review()}
            </Link>
          )}
          <p className="mt-2 font-semibold tabular-nums">{formatMoney(baseline.amount)}</p>
        </>
      )}
    </Step>
  )
}

/** The Reserve Target with how it was arrived at, step by step. */
export function ReserveTargetCard({ target }: Readonly<{ target: ReserveTarget }>) {
  return (
    <section
      aria-labelledby="reserve-target-heading"
      className="space-y-4 rounded-3xl bg-card p-5 text-card-foreground shadow-sm"
    >
      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 id="reserve-target-heading" className="text-sm font-medium text-muted-foreground">
            {m.reserve_target_title()}
          </h2>
          {target.provisional && (
            <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              {m.reserve_provisional()}
            </span>
          )}
        </div>
        <p className="mt-1 text-3xl font-bold tabular-nums">{formatMoney(target.amount)}</p>
        <p className="mt-1 text-sm text-muted-foreground tabular-nums">
          {m.reserve_sum({
            months: target.months,
            baseline: formatMoney(target.baseline.amount),
            amount: formatMoney(target.amount),
          })}
        </p>
        {target.provisional && (
          <p className="mt-2 text-sm text-muted-foreground">{m.reserve_provisional_hint()}</p>
        )}
      </div>
      <Months target={target} />
      <Baseline baseline={target.baseline} />
    </section>
  )
}
