import { changedFields, decodeRuleSetForm, ruleSetFields } from "@ballast/core"
import type { RuleSet, RuleSetField, RuleSetProblem } from "@ballast/core"
import { Link } from "@tanstack/react-router"
import { ArrowLeft } from "lucide-react"
import { Result } from "effect"
import { useState } from "react"
import type { ReactNode, SubmitEvent } from "react"
import { StepperField } from "@/components/allocation/stepper-field.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Input } from "@/components/ui/input.tsx"
import { Label } from "@/components/ui/label.tsx"
import { cn } from "@/lib/utils.ts"
import { m } from "@/paraglide/messages.js"
import type { RuleSetVersion } from "@/server/rule-set-versions.ts"
import { formatDay } from "@/ui/format.ts"
import {
  eligibilityNote,
  formatValue,
  isStepped,
  keptInput,
  parameterFor,
  ruleSetGroups,
  ruleSetProblemMessage,
  valueForInput,
} from "@/ui/rule-set.ts"

export type RuleSetOutcome =
  | { readonly ok: true; readonly value: RuleSet }
  | {
      readonly ok: false
      readonly reason: "invalid"
      readonly problems: readonly RuleSetProblem[]
    }
  | { readonly ok: false; readonly reason: "gone" }

const cardClassName = "space-y-4 rounded-2xl bg-card p-5 text-card-foreground shadow-sm"

function Group({
  title,
  hint,
  children,
}: Readonly<{ title: string; hint?: string | undefined; children: ReactNode }>) {
  return (
    <fieldset className={cardClassName}>
      <legend className="float-left w-full font-semibold">{title}</legend>
      {hint && <p className="clear-left text-sm text-muted-foreground">{hint}</p>}
      <div className="clear-left space-y-4">{children}</div>
    </fieldset>
  )
}

function Notes({ ruleSet }: Readonly<{ ruleSet: RuleSet }>) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
      {ruleSet.reserveEligibility.notes.map((note) => (
        <li key={note}>{eligibilityNote[note]()}</li>
      ))}
    </ul>
  )
}

function Changed() {
  return <span className="ml-2 text-xs font-semibold text-primary">{m.rule_set_changed()}</span>
}

function FieldControl({
  field,
  value,
  problem,
  changed,
  compact,
  onValueChange,
}: Readonly<{
  field: RuleSetField
  value: string
  problem: RuleSetProblem | undefined
  changed: boolean
  compact: boolean
  onValueChange: (value: string) => void
}>) {
  const { label, hint } = parameterFor(field)
  const id = `rule-${field.name}`
  const message = problem && ruleSetProblemMessage(problem, field)
  if (isStepped(field)) {
    return (
      <div id={id}>
        <StepperField
          name={field.name}
          label={changed ? `${label()} · ${m.rule_set_changed()}` : label()}
          {...(hint && { hint: hint() })}
          initial={Number(value)}
          value={Number(value)}
          onValueChange={(next) => {
            onValueChange(`${next}`)
          }}
          min={field.min}
          max={field.max}
          signed={field.min < 0}
          compact={compact}
          problem={message}
        />
      </div>
    )
  }
  return (
    <div className="space-y-1">
      <div className={cn(compact ? "flex items-center justify-between gap-3" : "space-y-1")}>
        <Label htmlFor={id}>
          {label()}
          {changed && <Changed />}
        </Label>
        <Input
          id={id}
          name={field.name}
          autoComplete="off"
          inputMode={field.kind === "count" ? "numeric" : "decimal"}
          value={value}
          onChange={(event) => {
            onValueChange(keptInput(field, event.target.value))
          }}
          aria-invalid={problem !== undefined}
          aria-describedby={cn(hint && `${id}-hint`, problem && `${id}-problem`) || undefined}
          className={cn(
            "h-11 rounded-2xl bg-secondary px-4 tabular-nums dark:bg-secondary",
            compact && "h-10 w-28 shrink-0 rounded-xl px-3 text-right",
          )}
        />
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint()}
        </p>
      )}
      {message && (
        <p id={`${id}-problem`} className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  )
}

/**
 * The current version, open for changes and checked as they are made, by the
 * rules the server applies. Mounted anew for each version.
 */
function RuleSetForm({
  ruleSet,
  before,
  onSave,
}: Readonly<{
  ruleSet: RuleSet
  before: RuleSet | undefined
  onSave: (values: Record<string, string>) => Promise<RuleSetOutcome>
}>) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(ruleSetFields.map((field) => [field.name, valueForInput(ruleSet, field)])),
  )
  const [outcome, setOutcome] = useState<RuleSetOutcome>()
  const [busy, setBusy] = useState(false)
  const changed = new Set(before ? changedFields(before, ruleSet) : [])
  const problems = Result.match(decodeRuleSetForm(values, ruleSet), {
    onSuccess: (): readonly RuleSetProblem[] => [],
    onFailure: (error) => error.problems,
  })

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const [first] = problems
    if (first) {
      const control = document.getElementById(`rule-${first.field}`)
      const target = control?.matches("input") ? control : control?.querySelector("button:enabled")
      if (target instanceof HTMLElement) target.focus()
      return
    }
    setBusy(true)
    try {
      setOutcome(await onSave(values))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form noValidate className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
      {ruleSetGroups.map((group) => (
        <Group key={group.title()} title={group.title()} hint={group.hint?.()}>
          {group.fields.map((field) => (
            <FieldControl
              key={field.name}
              field={field}
              value={values[field.name] ?? ""}
              problem={problems.find((found) => found.field === field.name)}
              changed={changed.has(field.name)}
              compact={group.compact}
              onValueChange={(value) => {
                setValues((current) => ({ ...current, [field.name]: value }))
                setOutcome(undefined)
              }}
            />
          ))}
          {group.fields.some(({ name }) => name.startsWith("reserveEligibility.")) && (
            <Notes ruleSet={ruleSet} />
          )}
        </Group>
      ))}
      {problems.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {m.rule_set_fix()}
        </p>
      )}
      {outcome?.ok === false && outcome.reason === "gone" && (
        <p role="alert" className="text-sm text-destructive">
          {m.rule_set_stale()}
        </p>
      )}
      {outcome?.ok === true && outcome.value.version === ruleSet.version && (
        <output className="block text-sm text-muted-foreground">{m.rule_set_unchanged()}</output>
      )}
      <Button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-2xl text-base font-semibold"
      >
        {m.rule_set_save()}
      </Button>
    </form>
  )
}

/** An earlier version, as it was, with what it changed marked. */
function EarlierVersion({
  ruleSet,
  before,
  onRestore,
}: Readonly<{
  ruleSet: RuleSet
  before: RuleSet | undefined
  onRestore: () => Promise<RuleSetOutcome>
}>) {
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState(false)

  async function restore() {
    setBusy(true)
    try {
      setStale(!(await onRestore()).ok)
    } finally {
      setBusy(false)
    }
  }

  const changed = new Set(before ? changedFields(before, ruleSet) : [])
  return (
    <div className="space-y-4">
      {ruleSetGroups.map((group) => (
        <Group key={group.title()} title={group.title()} hint={group.hint?.()}>
          <dl className="text-sm">
            {group.fields.map((field) => (
              <div
                key={field.name}
                className={cn(
                  "flex items-baseline justify-between gap-4 rounded-lg px-2 py-1.5",
                  changed.has(field.name) && "bg-primary/10",
                )}
              >
                <dt className="text-muted-foreground">
                  {parameterFor(field).label()}
                  {changed.has(field.name) && <Changed />}
                </dt>
                <dd className="font-medium tabular-nums">{formatValue(ruleSet, field)}</dd>
              </div>
            ))}
          </dl>
          {group.fields.some(({ name }) => name.startsWith("reserveEligibility.")) && (
            <Notes ruleSet={ruleSet} />
          )}
        </Group>
      ))}
      {stale && (
        <p role="alert" className="text-sm text-destructive">
          {m.rule_set_stale()}
        </p>
      )}
      <Button
        type="button"
        disabled={busy}
        className="h-12 w-full rounded-2xl text-base font-semibold"
        onClick={() => void restore()}
      >
        {m.rule_set_use()}
      </Button>
    </div>
  )
}

export function RuleSetPage({
  versions,
  shown,
  onSave,
  onRestore,
}: Readonly<{
  /** Newest, and so current, first. */
  versions: readonly RuleSetVersion[]
  /** The version asked for; the current one when `undefined`. */
  shown: number | undefined
  onSave: (values: Record<string, string>) => Promise<RuleSetOutcome>
  onRestore: (version: number) => Promise<RuleSetOutcome>
}>) {
  const [current] = versions
  if (current === undefined) return null
  const viewing = versions.find(({ ruleSet }) => ruleSet.version === shown) ?? current
  const { version } = viewing.ruleSet
  const before = versions.find(({ ruleSet }) => ruleSet.version === version - 1)?.ruleSet

  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-6 pb-40 md:px-10 md:pt-10 md:pb-12">
      <Link to="/settings" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        {m.settings()}
      </Link>
      <h1 className="text-title mt-2">{m.rule_set_title()}</h1>
      <p className="mt-1 text-muted-foreground">{m.rule_set_version({ version })}</p>

      <div className="mt-8 space-y-4">
        {viewing === current ? (
          <RuleSetForm key={version} ruleSet={current.ruleSet} before={before} onSave={onSave} />
        ) : (
          <EarlierVersion
            key={version}
            ruleSet={viewing.ruleSet}
            before={before}
            onRestore={() => onRestore(version)}
          />
        )}

        <section aria-labelledby="rule-set-history" className={cardClassName}>
          <h2 id="rule-set-history" className="font-semibold">
            {m.rule_set_history()}
          </h2>
          <ul className="space-y-2 text-sm">
            {versions.map(({ ruleSet, createdOn }) => (
              <li key={ruleSet.version}>
                <Link
                  to="/settings/rule-set"
                  search={ruleSet === current.ruleSet ? {} : { version: ruleSet.version }}
                  aria-current={ruleSet.version === version ? "page" : undefined}
                  className="font-medium text-primary underline underline-offset-4"
                >
                  {m.rule_set_version({ version: ruleSet.version })}
                </Link>
                <span className="text-muted-foreground">
                  {" · "}
                  {formatDay(createdOn)}
                  {ruleSet === current.ruleSet && ` · ${m.rule_set_current()}`}
                  {ruleSet.version === 1 && ` · ${m.rule_set_default()}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}
