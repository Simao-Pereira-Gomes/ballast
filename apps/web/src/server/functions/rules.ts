import { createServerFn } from "@tanstack/react-start"
import { Schema } from "effect"
import {
  previewReapplicationForCurrentOwner,
  reapplyRulesForCurrentOwner,
} from "../reapplication.ts"
import {
  acceptRuleForCurrentOwner,
  createRuleForCurrentOwner,
  deleteRuleForCurrentOwner,
  editRuleForCurrentOwner,
  moveRuleForCurrentOwner,
  rulesPageOfCurrentOwner,
} from "../rules.ts"
import { runAction, runQuery } from "../runtime.ts"

export type { RuleProblem } from "@ballast/core"

/** The shape the Rule form submits; the Rules service checks it. */
const RuleForm = Schema.Struct({ pattern: Schema.String, categoryId: Schema.String })

export type RuleFormDetails = typeof RuleForm.Type

const RuleRef = Schema.Struct({ ruleId: Schema.String })

export const getRulesPage = createServerFn({ method: "GET" }).handler(() =>
  runQuery(rulesPageOfCurrentOwner),
)

export const previewRuleReapplication = createServerFn({ method: "GET" }).handler(() =>
  runQuery(previewReapplicationForCurrentOwner),
)

export const applyRulesToPast = createServerFn({ method: "POST" }).handler(() =>
  runAction(reapplyRulesForCurrentOwner),
)

export const addRule = createServerFn({ method: "POST" })
  .validator(Schema.toStandardSchemaV1(RuleForm))
  .handler(({ data }) => runAction(createRuleForCurrentOwner(data)))

export const acceptProposedRule = createServerFn({ method: "POST" })
  .validator(Schema.toStandardSchemaV1(RuleForm))
  .handler(({ data }) => runAction(acceptRuleForCurrentOwner(data)))

export const changeRule = createServerFn({ method: "POST" })
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ ...RuleRef.fields, ...RuleForm.fields })))
  .handler(({ data: { ruleId, ...details } }) =>
    runAction(editRuleForCurrentOwner(ruleId, details)),
  )

export const moveRule = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({ ...RuleRef.fields, direction: Schema.Literals(["up", "down"]) }),
    ),
  )
  .handler(({ data }) => runAction(moveRuleForCurrentOwner(data.ruleId, data.direction)))

export const removeRule = createServerFn({ method: "POST" })
  .validator(Schema.toStandardSchemaV1(RuleRef))
  .handler(({ data }) => runAction(deleteRuleForCurrentOwner(data.ruleId)))
