import { employmentTypes, maxAdjustmentMonths, maxPeople } from "@ballast/core"
import type {
  BaselineEstimate,
  EmploymentType,
  FinancialProfile,
  FinancialProfileProblem,
} from "@ballast/core"
import { Link } from "@tanstack/react-router"
import { ArrowLeft, ChevronDown } from "lucide-react"
import { useRef, useState } from "react"
import type { ComponentProps, SubmitEvent } from "react"
import { Button } from "@/components/ui/button.tsx"
import { Input } from "@/components/ui/input.tsx"
import { Label } from "@/components/ui/label.tsx"
import { cn } from "@/lib/utils.ts"
import { m } from "@/paraglide/messages.js"
import { financialProfileProblemMessage } from "@/ui/financial-profile-problems.ts"
import { amountForInput } from "@/ui/format.ts"
import { StepperField } from "./stepper-field.tsx"

/** What the form submits, as typed. The core checks it. */
export interface FinancialProfileDetails {
  readonly birthDate: string
  readonly employmentType: string
  readonly dependents: string
  readonly householdIncomes: string
  readonly adjustmentMonths: string
  readonly essential: string
  readonly total: string
}

export type SaveOutcome =
  | { readonly ok: true }
  | {
      readonly ok: false
      readonly reason: "invalid"
      readonly problems: readonly FinancialProfileProblem[]
    }

type Field = FinancialProfileProblem["field"]

const employmentLabel: Record<EmploymentType, () => string> = {
  permanent: m.profile_employment_permanent,
  fixed_term: m.profile_employment_fixed_term,
  public_sector: m.profile_employment_public_sector,
  self_employed: m.profile_employment_self_employed,
  retired: m.profile_employment_retired,
  not_employed: m.profile_employment_not_employed,
}

const fieldClassName = "h-12 rounded-2xl bg-secondary px-4 text-base md:text-base dark:bg-secondary"

const problemId = (field: Field) => `profile-${field}-problem`

function Problem({ problem }: Readonly<{ problem: FinancialProfileProblem | undefined }>) {
  return (
    problem && (
      <p id={problemId(problem.field)} className="text-sm text-destructive">
        {financialProfileProblemMessage(problem)}
      </p>
    )
  )
}

function TextField({
  field,
  label,
  hint,
  problem,
  ...input
}: Readonly<
  {
    field: Field
    label: string
    hint?: string
    problem: FinancialProfileProblem | undefined
  } & ComponentProps<"input">
>) {
  const id = `profile-${field}`
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={field}
        autoComplete="off"
        aria-invalid={problem !== undefined}
        aria-describedby={cn(hint && `${id}-hint`, problem && problemId(field)) || undefined}
        className={fieldClassName}
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      <Problem problem={problem} />
    </div>
  )
}

/** Drops whatever can't be part of an amount as it's typed or pasted, keeping the caret in place. */
const keepAmountCharacters = ({ currentTarget: input }: { currentTarget: HTMLInputElement }) => {
  const kept = input.value.replace(/[^\d.,]/g, "")
  if (kept === input.value) return
  const caret = (input.selectionStart ?? 0) - (input.value.length - kept.length)
  input.value = kept
  input.setSelectionRange(caret, caret)
}

const textField = (fields: FormData, name: Field): string => {
  const value = fields.get(name)
  return typeof value === "string" ? value : ""
}

/** The Owner's Financial Profile and, while history is short, their estimate. */
export function FinancialProfilePage({
  profile,
  estimate,
  needsEstimate,
  onSave,
}: Readonly<{
  profile: FinancialProfile | null
  estimate: BaselineEstimate | null
  needsEstimate: boolean
  onSave: (details: FinancialProfileDetails) => Promise<SaveOutcome>
}>) {
  const [problems, setProblems] = useState<readonly FinancialProfileProblem[]>([])
  const [saving, setSaving] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const problemFor = (field: Field) => problems.find((problem) => problem.field === field)

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setSaving(true)
    try {
      const outcome = await onSave({
        birthDate: textField(fields, "birthDate"),
        employmentType: textField(fields, "employmentType"),
        dependents: textField(fields, "dependents"),
        householdIncomes: textField(fields, "householdIncomes"),
        adjustmentMonths: textField(fields, "adjustmentMonths"),
        essential: textField(fields, "essential"),
        total: textField(fields, "total"),
      })
      if (outcome.ok) return
      setProblems(outcome.problems)
      // Take the Owner to the first thing to fix; problems come in the form's order.
      const first = outcome.problems[0]?.field
      if (first !== undefined) {
        form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-6 pb-40 md:px-10 md:pt-10 md:pb-12">
      <Link
        to="/allocation"
        className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground outline-ring hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {m.profile_back()}
      </Link>
      <h1 className="mt-4 text-title">{m.profile_title()}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{m.profile_description()}</p>

      <form
        ref={form}
        noValidate
        className="mt-8 space-y-5"
        onSubmit={(event) => void handleSubmit(event)}
      >
        <TextField
          field="birthDate"
          label={m.profile_birth_date()}
          problem={problemFor("birthDate")}
          type="date"
          defaultValue={profile?.birthDate.toString() ?? ""}
        />

        <div className="space-y-2">
          <Label htmlFor="profile-employmentType">{m.profile_employment_type()}</Label>
          <div className="relative">
            <select
              id="profile-employmentType"
              name="employmentType"
              defaultValue={profile?.employmentType ?? ""}
              aria-invalid={problemFor("employmentType") !== undefined}
              aria-describedby={problemFor("employmentType") && problemId("employmentType")}
              className={cn(
                fieldClassName,
                "w-full appearance-none border border-input pr-12 outline-ring focus-visible:outline-2 focus-visible:outline-offset-2 aria-invalid:border-destructive",
              )}
            >
              <option value="" disabled>
                {m.profile_employment_choose()}
              </option>
              {employmentTypes.map((choice) => (
                <option key={choice} value={choice}>
                  {employmentLabel[choice]()}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden
              className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground"
            />
          </div>
          <Problem problem={problemFor("employmentType")} />
        </div>

        <StepperField
          name="dependents"
          label={m.profile_dependents()}
          initial={profile?.dependents ?? 0}
          min={0}
          max={maxPeople}
        />
        {/* The count includes the Owner, so one is the likeliest start. */}
        <StepperField
          name="householdIncomes"
          label={m.profile_household_incomes()}
          initial={profile?.householdIncomes ?? 1}
          min={0}
          max={maxPeople}
        />
        <StepperField
          name="adjustmentMonths"
          label={m.profile_adjustment()}
          hint={m.profile_adjustment_hint()}
          initial={profile?.adjustmentMonths ?? 0}
          min={-maxAdjustmentMonths}
          max={maxAdjustmentMonths}
          signed
        />

        {needsEstimate && (
          <fieldset className="space-y-5 border-t border-border pt-5">
            <legend className="text-lg font-semibold">{m.profile_estimate_title()}</legend>
            <p className="text-sm text-muted-foreground">{m.profile_estimate_hint()}</p>
            <TextField
              field="essential"
              label={m.profile_estimate_essential()}
              problem={problemFor("essential")}
              inputMode="decimal"
              onInput={keepAmountCharacters}
              defaultValue={estimate === null ? "" : amountForInput(estimate.essential)}
            />
            <TextField
              field="total"
              label={m.profile_estimate_total()}
              problem={problemFor("total")}
              inputMode="decimal"
              onInput={keepAmountCharacters}
              defaultValue={estimate === null ? "" : amountForInput(estimate.total)}
            />
          </fieldset>
        )}

        <Button
          type="submit"
          disabled={saving}
          className="h-12 w-full rounded-2xl text-base font-semibold"
        >
          {saving ? m.profile_saving() : m.profile_save()}
        </Button>
      </form>
    </main>
  )
}
