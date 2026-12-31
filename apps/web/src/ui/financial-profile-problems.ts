import type { FinancialProfileProblem } from "@ballast/core"
import { m } from "@/paraglide/messages.js"

type CodesFor<Field extends FinancialProfileProblem["field"]> = Extract<
  FinancialProfileProblem,
  { field: Field }
>["problem"]

// One table per field, so a new field or code fails to compile until it has a message.
const messages: {
  readonly [Field in FinancialProfileProblem["field"]]: Record<CodesFor<Field>, () => string>
} = {
  birthDate: {
    required: m.problem_birth_date_required,
    invalid: m.problem_date_invalid,
    under_age: m.problem_birth_date_under_age,
  },
  employmentType: { required: m.problem_employment_type_required },
  dependents: { required: m.problem_count_required, invalid: m.problem_count_invalid },
  householdIncomes: { required: m.problem_count_required, invalid: m.problem_count_invalid },
  adjustmentMonths: { invalid: m.problem_adjustment_invalid },
  essential: { required: m.problem_amount_required, invalid: m.problem_amount_invalid },
  total: {
    required: m.problem_amount_required,
    invalid: m.problem_amount_invalid,
    below_essential: m.problem_total_below_essential,
  },
}

/** The message for a Financial Profile problem code from the core, in the interface language. */
export const financialProfileProblemMessage = (problem: FinancialProfileProblem): string => {
  const forField: Partial<Record<string, () => string>> = messages[problem.field]
  const message = forField[problem.problem]
  if (message === undefined) throw new Error(`No message for ${problem.field}.${problem.problem}`)
  return message()
}
