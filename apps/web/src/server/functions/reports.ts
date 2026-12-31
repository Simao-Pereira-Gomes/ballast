import { createServerFn } from "@tanstack/react-start"
import { Schema } from "effect"
import { reportsOfCurrentOwner } from "../reports.ts"
import { runQuery } from "../runtime.ts"

const Period = Schema.Struct({
  from: Schema.optionalKey(Schema.String),
  to: Schema.optionalKey(Schema.String),
})

export const getReports = createServerFn({ method: "GET" })
  .validator(Schema.toStandardSchemaV1(Period))
  .handler(({ data }) => runQuery(reportsOfCurrentOwner(data)))
