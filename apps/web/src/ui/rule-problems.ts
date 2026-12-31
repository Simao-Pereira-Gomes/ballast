import type { RuleProblem } from "@ballast/core"
import { m } from "@/paraglide/messages.js"

type CodesFor<Field extends RuleProblem["field"]> = Extract<
  RuleProblem,
  { field: Field }
>["problem"]

const pattern: Record<CodesFor<"pattern">, () => string> = {
  required: m.problem_pattern_required,
  too_long: m.problem_pattern_too_long,
}
const category: Record<CodesFor<"category">, () => string> = {
  required: m.problem_rule_category_required,
}

/** The message for a Rule problem code from the core, in the interface language. */
export const ruleProblemMessage = (problem: RuleProblem): string =>
  problem.field === "pattern" ? pattern[problem.problem]() : category[problem.problem]()
