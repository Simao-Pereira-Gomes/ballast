import { createServerFn } from "@tanstack/react-start"
import { Schema } from "effect"
import {
  restoreRuleSetForCurrentOwner,
  ruleSetVersionsOfCurrentOwner,
  saveRuleSetForCurrentOwner,
} from "../rule-set-versions.ts"
import { runAction, runQuery } from "../runtime.ts"

export type { RuleSetProblem } from "@ballast/core"

export const getRuleSetVersions = createServerFn({ method: "GET" }).handler(() =>
  runQuery(ruleSetVersionsOfCurrentOwner),
)

export const saveRuleSet = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      // The shape the form submits; the core checks the rules.
      Schema.Struct({
        basedOn: Schema.Int,
        values: Schema.Record(Schema.String, Schema.String),
      }),
    ),
  )
  .handler(({ data }) => runAction(saveRuleSetForCurrentOwner(data.basedOn, data.values)))

export const restoreRuleSet = createServerFn({ method: "POST" })
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ basedOn: Schema.Int, version: Schema.Int })))
  .handler(({ data }) => runAction(restoreRuleSetForCurrentOwner(data.basedOn, data.version)))
