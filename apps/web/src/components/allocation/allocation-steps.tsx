import { Money, formatMonth } from "@ballast/core"
import type {
  AccountSummary,
  AllocationStatus,
  EssentialBaseline,
  ReserveTarget,
  TotalBaseline,
} from "@ballast/core"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { accountRoleLabel } from "@/ui/account-role.ts"
import { formatInterestRate } from "@/ui/account-terms.ts"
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

const month = (value: Temporal.PlainYearMonth) => formatMonth(value, getLocale())

const historyPeriod = ({
  months,
  from,
  to,
}: Readonly<{ months: number; from: Temporal.PlainYearMonth; to: Temporal.PlainYearMonth }>) =>
  m.reserve_baseline_history({ months, from: month(from), to: month(to) })

function Total({ baseline }: Readonly<{ baseline: TotalBaseline }>) {
  return (
    <Step title={m.total_baseline_title()}>
      {baseline.source === "history" && (
        <p className="text-muted-foreground">{historyPeriod(baseline)}</p>
      )}
      <dl>
        <Line
          label={
            baseline.source === "estimate"
              ? m.reserve_baseline_estimate()
              : m.total_baseline_average()
          }
          value={formatMoney(baseline.amount)}
        />
      </dl>
    </Step>
  )
}

function Baseline({ baseline }: Readonly<{ baseline: EssentialBaseline }>) {
  return (
    <Step title={m.reserve_baseline_title()}>
      {baseline.source === "estimate" ? (
        <dl>
          <Line label={m.reserve_baseline_estimate()} value={formatMoney(baseline.amount)} />
        </dl>
      ) : (
        <>
          <p className="text-muted-foreground">{historyPeriod(baseline)}</p>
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

function AccountBalances({
  accounts,
  above,
  usedOnDebt,
}: Readonly<{
  accounts: readonly AccountSummary[]
  above?: Money.Money
  usedOnDebt?: Money.Money
}>) {
  return (
    <Step title={m.allocation_money_title()}>
      {accounts.length === 0 && (above === undefined || above.cents === 0n) && (
        <p className="text-muted-foreground">{m.allocation_no_accounts()}</p>
      )}
      <dl>
        {accounts.map((account) => (
          <Line key={account.id} label={account.name} value={formatMoney(account.balance)} />
        ))}
        {above !== undefined && (
          <Line label={m.allocation_above_operating()} value={formatMoney(above)} />
        )}
        {usedOnDebt !== undefined && usedOnDebt.cents > 0n && (
          <Line label={m.allocation_used_on_debt()} value={formatMoney(Money.negate(usedOnDebt))} />
        )}
      </dl>
    </Step>
  )
}

const cardClassName = "rounded-3xl bg-card p-5 text-card-foreground shadow-sm"

function Figure({ label, value }: Readonly<{ label: string; value: Money.Money }>) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-lg font-bold tabular-nums">{formatMoney(value)}</dd>
    </div>
  )
}

function Provisional() {
  return (
    <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
      {m.reserve_provisional()}
    </span>
  )
}

function Details({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-sm font-medium text-primary">
        {m.allocation_how()}
      </summary>
      <div className="mt-3 space-y-4">{children}</div>
    </details>
  )
}

/** One waterfall step: what it is for and where it stands. */
function StepCard({
  id,
  title,
  purpose,
  figures,
  provisional = false,
  children,
}: Readonly<{
  id: string
  title: string
  purpose: string
  figures?: readonly (readonly [label: string, value: Money.Money])[]
  provisional?: boolean
  children?: ReactNode
}>) {
  return (
    <section aria-labelledby={id} className={cardClassName}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        {provisional && <Provisional />}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{purpose}</p>
      {figures && (
        <dl className="mt-4 grid grid-cols-3 gap-3">
          {figures.map(([label, value]) => (
            <Figure key={label} label={label} value={value} />
          ))}
        </dl>
      )}
      {provisional && (
        <p className="mt-3 text-sm text-muted-foreground">{m.reserve_provisional_hint()}</p>
      )}
      {children}
    </section>
  )
}

const targetFigures = (target: Money.Money, current: Money.Money, gap: Money.Money) =>
  [
    [m.allocation_step_target(), target],
    [m.allocation_step_current(), current],
    [m.allocation_step_gap(), gap],
  ] as const

function DebtStep({
  debt,
  threshold,
}: Readonly<{ debt: AllocationStatus["highInterestDebt"]; threshold: string }>) {
  const any = debt.accounts.length > 0
  return (
    <StepCard
      id="step-debt"
      title={m.allocation_debt_title()}
      purpose={
        any
          ? m.allocation_debt_purpose()
          : debt.unrated.length > 0
            ? m.allocation_debt_none_known()
            : m.allocation_debt_none()
      }
      {...(any && {
        figures: [
          [m.allocation_debt_owed(), debt.owed],
          [m.allocation_debt_payable(), debt.payable],
          [m.allocation_debt_remaining(), debt.remaining],
        ] as const,
      })}
    >
      {debt.unrated.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="text-muted-foreground">{m.allocation_debt_unrated()}</p>
          <ul className="mt-1 space-y-1">
            {debt.unrated.map((account) => (
              <li key={account.id}>
                <Link
                  to="/accounts/$accountId"
                  params={{ accountId: account.id }}
                  className="font-medium text-primary underline underline-offset-4"
                >
                  {m.allocation_debt_add_rate({ name: account.name })}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {any && (
        <Details>
          <p className="text-sm text-muted-foreground">
            {m.allocation_debt_threshold({ rate: threshold })}
          </p>
          <dl className="text-sm">
            {debt.accounts.map((account) => (
              <Line
                key={account.id}
                label={
                  account.interestRate
                    ? `${account.name} · ${formatInterestRate(account.interestRate)}`
                    : account.name
                }
                value={formatMoney(Money.negate(account.balance))}
              />
            ))}
          </dl>
        </Details>
      )}
    </StepCard>
  )
}

/** The Allocation Waterfall's steps, in the order money fills them. */
export function AllocationSteps({ allocation }: Readonly<{ allocation: AllocationStatus }>) {
  const { operatingCash, starterReserve, highInterestDebt, reserve, surplus } = allocation
  return (
    <>
      <StepCard
        id="step-operating-cash"
        title={accountRoleLabel("operating_cash")}
        purpose={m.allocation_operating_purpose()}
        figures={targetFigures(
          operatingCash.target.amount,
          operatingCash.current,
          operatingCash.gap,
        )}
        provisional={operatingCash.target.provisional}
      >
        <Details>
          <p className="text-sm text-muted-foreground">
            {m.allocation_operating_months({ months: operatingCash.target.months })}
          </p>
          <Total baseline={operatingCash.target.baseline} />
          <AccountBalances accounts={operatingCash.accounts} />
        </Details>
      </StepCard>
      <StepCard
        id="step-starter"
        title={m.allocation_starter_title()}
        purpose={m.allocation_starter_purpose()}
        figures={targetFigures(starterReserve.target, starterReserve.current, starterReserve.gap)}
        provisional={starterReserve.provisional}
      >
        <Details>
          <p className="text-sm text-muted-foreground">
            {m.allocation_starter_explanation({ months: starterReserve.months })}
          </p>
        </Details>
      </StepCard>
      <DebtStep
        debt={highInterestDebt}
        threshold={formatInterestRate(highInterestDebt.threshold)}
      />
      <StepCard
        id="step-reserve"
        title={accountRoleLabel("reserve")}
        purpose={m.allocation_reserve_purpose()}
        figures={targetFigures(reserve.target.amount, reserve.current, reserve.gap)}
        provisional={reserve.target.provisional}
      >
        <Details>
          <p className="text-sm text-muted-foreground tabular-nums">
            {m.reserve_sum({
              months: reserve.target.months,
              baseline: formatMoney(reserve.target.baseline.amount),
              amount: formatMoney(reserve.target.amount),
            })}
          </p>
          <Months target={reserve.target} />
          <Baseline baseline={reserve.target.baseline} />
          <AccountBalances
            accounts={reserve.accounts}
            above={reserve.aboveOperatingCash}
            usedOnDebt={reserve.usedOnDebt}
          />
        </Details>
      </StepCard>
      <section aria-labelledby="step-surplus" className={cardClassName}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="step-surplus" className="font-semibold">
            {m.allocation_surplus_title()}
          </h2>
          {(operatingCash.target.provisional || reserve.target.provisional) && <Provisional />}
        </div>
        <p className="mt-1 text-3xl font-bold tabular-nums">{formatMoney(surplus)}</p>
        <p className="mt-1 text-sm text-muted-foreground">{m.allocation_surplus_explanation()}</p>
      </section>
    </>
  )
}
