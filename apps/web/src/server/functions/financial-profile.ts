import { createServerFn } from "@tanstack/react-start"
import { Schema } from "effect"
import {
  financialProfileOfCurrentOwner,
  saveFinancialProfileForCurrentOwner,
} from "../financial-profile.ts"
import { runAction, runQuery } from "../runtime.ts"

export type { FinancialProfileProblem } from "@ballast/core"

export const getFinancialProfile = createServerFn({ method: "GET" }).handler(() =>
  runQuery(financialProfileOfCurrentOwner),
)

export const saveFinancialProfile = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      // The shape the form submits; the core checks the rules.
      Schema.Struct({
        birthDate: Schema.String,
        employmentType: Schema.String,
        dependents: Schema.String,
        householdIncomes: Schema.String,
        adjustmentMonths: Schema.String,
        essential: Schema.String,
        total: Schema.String,
      }),
    ),
  )
  .handler(({ data }) => runAction(saveFinancialProfileForCurrentOwner(data)))
