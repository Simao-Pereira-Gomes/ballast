import type { CategoryProblem } from "@ballast/core"
import { m } from "@/paraglide/messages.js"

type CodesFor<Field extends CategoryProblem["field"]> = Extract<
  CategoryProblem,
  { field: Field }
>["problem"]

// One table per field, so a new field or code fails to compile until it has a message.
const name: Record<CodesFor<"name">, () => string> = {
  required: m.problem_name_required,
  too_long: m.problem_name_too_long,
}
const parent: Record<CodesFor<"parent">, () => string> = {
  own_descendant: m.problem_category_own_descendant,
}

/** The message for a Category problem code from the core, in the interface language. */
export const categoryProblemMessage = (problem: CategoryProblem): string =>
  problem.field === "name" ? name[problem.problem]() : parent[problem.problem]()
